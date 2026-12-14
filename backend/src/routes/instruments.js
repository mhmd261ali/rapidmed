const { randomUUID } = require('node:crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');

const { pool } = require('../db');
const { requireAuth, requireRole } = require('../auth');
const { asyncHandler, fail, money, text, wholeNumber } = require('../http');
const { sendCsv } = require('../csv');
const { uploadsDir } = require('../paths');

const IMAGES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadsDir),
    filename: (_req, file, callback) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
      callback(null, `${randomUUID()}-${safe || 'instrument'}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!IMAGES.has(file.mimetype)) {
      callback(fail(400, 'Use a PNG, JPEG, WebP, or GIF image.'));
      return;
    }
    callback(null, true);
  },
});

const router = express.Router();
router.use(requireAuth);

const instrumentSelect = `
  SELECT
    i.id,
    COALESCE(NULLIF(btrim(i.category), ''), i.therapy_type) AS category,
    COALESCE(NULLIF(btrim(i.category), ''), i.therapy_type) AS "therapyType",
    i.name,
    COALESCE(i.summary, i.used_for, '') AS summary,
    COALESCE(i.description, '') AS description,
    COALESCE(i.quantity, 0) AS quantity,
    i.used_for AS "usedFor",
    i.price::float8 AS price,
    i.paid_price::float8 AS "paidPrice",
    i.priced_at AS "pricedAt",
    i.paid_at AS "paidAt",
    i.file_name AS "fileName",
    i.stored_name AS "storedName",
    i.mime_type AS "mimeType",
    u.name AS "addedByName",
    i.created_at AS "createdAt"
  FROM instruments i
  LEFT JOIN users u ON u.id = i.added_by
`;

function publicInstrument(row) {
  const { storedName, ...instrument } = row;
  return { ...instrument, hasImage: Boolean(storedName) };
}

// Every stock increase is an expense: quantity added x the price paid for each one,
// counted in the month it was added (see outcome/dashboard reports).
async function recordStockAddition(client, instrumentId, quantity, paidPrice) {
  if (!quantity || quantity <= 0) return;
  await client.query(
    'INSERT INTO instrument_stock_additions (instrument_id, quantity, paid_price) VALUES ($1, $2, $3)',
    [instrumentId, quantity, paidPrice],
  );
}

async function recordedCategories() {
  const { rows } = await pool.query(`
    SELECT DISTINCT COALESCE(NULLIF(btrim(category), ''), therapy_type) AS category
    FROM instruments
    WHERE COALESCE(NULLIF(btrim(category), ''), therapy_type) IS NOT NULL
    ORDER BY 1
  `);
  return rows.map((row) => row.category);
}

function discardUpload(file) {
  if (!file) return;
  const full = path.resolve(uploadsDir, path.basename(file.filename));
  if (full.startsWith(path.resolve(uploadsDir)) && fs.existsSync(full)) fs.unlinkSync(full);
}

function unlinkStored(storedName) {
  if (!storedName) return;
  const full = path.resolve(uploadsDir, path.basename(storedName));
  if (full.startsWith(path.resolve(uploadsDir)) && fs.existsSync(full)) fs.unlinkSync(full);
}

async function readInstrument(body) {
  const name = text(body.name, 160, 'Title');
  const summary = text(body.summary, 240, 'Small description') || '';
  const description = text(body.description, 4000, 'Description') || '';
  const category = await canonicalCategory(body.category);
  const price = money(body.price, 'Price');
  const paidPrice = money(body.paidPrice, 'Price paid');
  const quantity = wholeNumber(body.quantity, 'Quantity');
  if (!name) throw fail(400, 'Name the equipment.');
  if (price == null) throw fail(400, 'Enter the price.');
  if (paidPrice == null) throw fail(400, 'Enter the price paid.');
  if (paidPrice >= price) throw fail(400, 'The price paid has to be less than the selling price.');
  if (quantity == null) throw fail(400, 'Enter the quantity.');
  return { name, summary, description, category, price, paidPrice, quantity };
}

async function canonicalCategory(value) {
  const entered = text(value, 80, 'Category');
  if (!entered || entered.length < 2) throw fail(400, 'Enter a category.');
  const categories = await recordedCategories();
  return categories.find((item) => item.toLowerCase() === entered.toLowerCase()) || entered;
}

router.get(
  '/export',
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`
      ${instrumentSelect}
      ORDER BY category, i.name
    `);
    sendCsv(
      res,
      'equipments.csv',
      ['id', 'name', 'summary', 'description', 'category', 'price', 'paidPrice', 'quantity', 'hasImage', 'createdAt'],
      rows.map((row) => {
        const item = publicInstrument(row);
        return {
          id: item.id,
          name: item.name,
          summary: item.summary || '',
          description: item.description || '',
          category: item.category || '',
          price: item.price,
          paidPrice: item.paidPrice,
          quantity: item.quantity,
          hasImage: item.hasImage ? 'yes' : 'no',
          createdAt: item.createdAt ? new Date(item.createdAt).toISOString() : '',
        };
      }),
    );
  }),
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(`
      ${instrumentSelect}
      ORDER BY category, i.name
    `);
    res.json({ instruments: rows.map(publicInstrument), categories: await recordedCategories() });
  }),
);

router.post(
  '/',
  (req, res, next) => {
    upload.single('image')(req, res, (error) => {
      if (!error) return next();
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Images must be 8 MB or smaller.' });
      }
      if (error.status) return res.status(error.status).json({ error: error.message });
      return next(error);
    });
  },
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      const input = await readInstrument(req.body);
      await client.query('BEGIN');
      const { rows } = await client.query(
        `
        INSERT INTO instruments (
          therapy_type, category, name, used_for, summary, description, quantity, price, paid_price, priced_at, paid_at,
          file_name, stored_name, mime_type, added_by
        )
        VALUES ($1, $1, $2, $3, $3, $4, $5, $6::numeric, $7::numeric, now(), CASE WHEN $7::numeric > 0 THEN now() ELSE NULL END, $8, $9, $10, $11)
        RETURNING id
        `,
        [
          input.category,
          input.name,
          input.summary,
          input.description,
          input.quantity,
          input.price,
          input.paidPrice,
          req.file?.originalname || null,
          req.file?.filename || null,
          req.file?.mimetype || null,
          req.user.id,
        ],
      );
      await recordStockAddition(client, rows[0].id, input.quantity, input.paidPrice);
      await client.query('COMMIT');
      const created = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [rows[0].id]);
      res.status(201).json({ instrument: publicInstrument(created.rows[0]) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      discardUpload(req.file);
      throw error;
    } finally {
      client.release();
    }
  }),
);

router.get(
  '/:id/image',
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT stored_name, mime_type FROM instruments WHERE id = $1',
      [req.params.id],
    );
    const row = rows[0];
    if (!row || !row.stored_name) throw fail(404, 'That instrument has no photo.');
    const full = path.resolve(uploadsDir, path.basename(row.stored_name));
    if (!full.startsWith(path.resolve(uploadsDir))) throw fail(400, 'Cannot open that file.');
    if (!fs.existsSync(full)) throw fail(404, 'The photo is missing from the server.');
    res.type(row.mime_type || 'image/jpeg');
    res.sendFile(full);
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an equipment.');
    const { rows } = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [id]);
    if (!rows[0]) throw fail(404, 'Instrument not found.');
    res.json({ instrument: publicInstrument(rows[0]) });
  }),
);

router.patch(
  '/:id',
  requireRole('admin'),
  (req, res, next) => {
    upload.single('image')(req, res, (error) => {
      if (!error) return next();
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Images must be 8 MB or smaller.' });
      }
      if (error.status) return res.status(error.status).json({ error: error.message });
      return next(error);
    });
  },
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an equipment.');
    try {
      const input = await readInstrument(req.body);
      const current = await pool.query('SELECT stored_name, quantity FROM instruments WHERE id = $1', [id]);
      if (!current.rows[0]) throw fail(404, 'Instrument not found.');
      const { rows } = await pool.query(
        `
        UPDATE instruments
        SET
          therapy_type = $1,
          category = $1,
          name = $2,
          used_for = $3,
          summary = $3,
          description = $4,
          quantity = $5,
          price = $6,
          paid_price = $7,
          priced_at = CASE WHEN price IS DISTINCT FROM $6 THEN now() ELSE priced_at END,
          paid_at = CASE WHEN paid_price IS DISTINCT FROM $7 THEN now() ELSE paid_at END,
          file_name = COALESCE($8, file_name),
          stored_name = COALESCE($9, stored_name),
          mime_type = COALESCE($10, mime_type)
        WHERE id = $11
        RETURNING id
        `,
        [
          input.category,
          input.name,
          input.summary,
          input.description,
          input.quantity,
          input.price,
          input.paidPrice,
          req.file?.originalname || null,
          req.file?.filename || null,
          req.file?.mimetype || null,
          id,
        ],
      );
      // Raising the quantity here is a stock purchase too: record the increase as an expense.
      const increase = input.quantity - (Number(current.rows[0].quantity) || 0);
      if (increase > 0) await recordStockAddition(pool, id, increase, input.paidPrice);
      if (req.file && current.rows[0].stored_name) unlinkStored(current.rows[0].stored_name);
      const updated = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [rows[0].id]);
      res.json({ instrument: publicInstrument(updated.rows[0]) });
    } catch (error) {
      discardUpload(req.file);
      throw error;
    }
  }),
);

router.post(
  '/:id/add-quantity',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an equipment.');
    const quantity = wholeNumber(req.body?.quantity, 'Quantity');
    if (quantity == null || quantity < 1) throw fail(400, 'Enter a quantity of at least 1.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        'SELECT id, paid_price::float8 AS "paidPrice" FROM instruments WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!current.rows[0]) throw fail(404, 'Instrument not found.');
      await client.query('UPDATE instruments SET quantity = quantity + $2 WHERE id = $1', [id, quantity]);
      await recordStockAddition(client, id, quantity, Number(current.rows[0].paidPrice) || 0);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const updated = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [id]);
    res.json({ instrument: publicInstrument(updated.rows[0]) });
  }),
);

router.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      'DELETE FROM instruments WHERE id = $1 RETURNING stored_name',
      [req.params.id],
    );
    if (!rows[0]) throw fail(404, 'Instrument not found.');
    if (rows[0].stored_name) {
      const full = path.resolve(uploadsDir, path.basename(rows[0].stored_name));
      if (full.startsWith(path.resolve(uploadsDir)) && fs.existsSync(full)) fs.unlinkSync(full);
    }
    res.json({ ok: true });
  }),
);

module.exports = router;
