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
    COALESCE(NULLIF(btrim(i.subcategory), ''), '') AS subcategory,
    COALESCE(i.sizes, '') AS sizes,
    COALESCE(i.new_arrival, true) AS "newArrival",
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

async function ensureInstruments() {
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS subcategory TEXT');
  await pool.query("ALTER TABLE instruments ADD COLUMN IF NOT EXISTS sizes TEXT NOT NULL DEFAULT ''");
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS new_arrival BOOLEAN NOT NULL DEFAULT true');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS instrument_images (
      id SERIAL PRIMARY KEY,
      instrument_id INTEGER NOT NULL REFERENCES instruments (id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query(
    'CREATE INDEX IF NOT EXISTS instrument_images_instrument_idx ON instrument_images (instrument_id, sort_order, id)',
  );
  await pool.query('CREATE INDEX IF NOT EXISTS instruments_subcategory_idx ON instruments (subcategory, name)');
  await pool.query(`
    INSERT INTO instrument_images (instrument_id, file_name, stored_name, mime_type, sort_order)
    SELECT i.id, COALESCE(i.file_name, 'photo'), i.stored_name, i.mime_type, 0
    FROM instruments i
    WHERE i.stored_name IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM instrument_images img WHERE img.instrument_id = i.id
      )
  `);
}

function publicInstrument(row, images = []) {
  const { storedName, ...instrument } = row;
  const list = images.map((image) => ({
    id: image.id,
    fileName: image.fileName,
    mimeType: image.mimeType,
  }));
  return {
    ...instrument,
    subcategory: instrument.subcategory || '',
    sizes: instrument.sizes || '',
    newArrival: Boolean(instrument.newArrival),
    images: list,
    hasImage: list.length > 0 || Boolean(storedName),
  };
}

function readFlag(value, fallback = true) {
  if (value == null || value === '') return fallback;
  const raw = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(raw)) return true;
  if (['0', 'false', 'no', 'off'].includes(raw)) return false;
  return fallback;
}

async function imagesForInstruments(db, instrumentIds) {
  const grouped = new Map(instrumentIds.map((id) => [id, []]));
  if (!instrumentIds.length) return grouped;
  const { rows } = await db.query(
    `
    SELECT
      id,
      instrument_id AS "instrumentId",
      file_name AS "fileName",
      mime_type AS "mimeType",
      sort_order AS "sortOrder"
    FROM instrument_images
    WHERE instrument_id = ANY($1::int[])
    ORDER BY sort_order, id
    `,
    [instrumentIds],
  );
  for (const row of rows) {
    grouped.get(row.instrumentId).push(row);
  }
  return grouped;
}

async function shapeInstruments(db, rows) {
  const images = await imagesForInstruments(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => publicInstrument(row, images.get(row.id) || []));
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

async function recordedSubcategories() {
  const { rows } = await pool.query(`
    SELECT DISTINCT NULLIF(btrim(subcategory), '') AS subcategory
    FROM instruments
    WHERE NULLIF(btrim(subcategory), '') IS NOT NULL
    ORDER BY 1
  `);
  return rows.map((row) => row.subcategory);
}

function discardUpload(file) {
  if (!file) return;
  const full = path.resolve(uploadsDir, path.basename(file.filename));
  if (full.startsWith(path.resolve(uploadsDir)) && fs.existsSync(full)) fs.unlinkSync(full);
}

function discardUploads(files) {
  for (const file of files || []) discardUpload(file);
}

function unlinkStored(storedName) {
  if (!storedName) return;
  const full = path.resolve(uploadsDir, path.basename(storedName));
  if (full.startsWith(path.resolve(uploadsDir)) && fs.existsSync(full)) fs.unlinkSync(full);
}

function collectedFiles(req) {
  const files = [];
  if (Array.isArray(req.files)) {
    files.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    for (const list of Object.values(req.files)) {
      if (Array.isArray(list)) files.push(...list);
    }
  }
  if (req.file) files.push(req.file);
  return files;
}

function parseUpload(req, res, next) {
  upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'images', maxCount: 12 },
  ])(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Images must be 8 MB or smaller.' });
    }
    if (error.status) return res.status(error.status).json({ error: error.message });
    return next(error);
  });
}

async function readInstrument(body) {
  const name = text(body.name, 160, 'Title');
  const summary = text(body.summary, 240, 'Small description') || '';
  const description = text(body.description, 4000, 'Description') || '';
  const category = await canonicalCategory(body.category);
  const subcategory = await canonicalSubcategory(body.subcategory);
  const sizes = text(body.sizes, 240, 'Sizes') || '';
  const newArrival = readFlag(body.newArrival, true);
  const price = money(body.price, 'Price');
  const paidPrice = money(body.paidPrice, 'Price paid');
  const quantity = wholeNumber(body.quantity, 'Quantity');
  if (!name) throw fail(400, 'Name the equipment.');
  if (price == null) throw fail(400, 'Enter the price.');
  if (paidPrice == null) throw fail(400, 'Enter the price paid.');
  if (paidPrice >= price) throw fail(400, 'The price paid has to be less than the selling price.');
  if (quantity == null) throw fail(400, 'Enter the quantity.');
  return { name, summary, description, category, subcategory, sizes, newArrival, price, paidPrice, quantity };
}

async function canonicalCategory(value) {
  const entered = text(value, 80, 'Category');
  if (!entered || entered.length < 2) throw fail(400, 'Enter a category.');
  const categories = await recordedCategories();
  return categories.find((item) => item.toLowerCase() === entered.toLowerCase()) || entered;
}

async function canonicalSubcategory(value) {
  const entered = text(value, 80, 'Sub-category');
  if (!entered) return '';
  if (entered.length < 2) throw fail(400, 'Enter a sub-category of at least 2 characters.');
  const subcategories = await recordedSubcategories();
  return subcategories.find((item) => item.toLowerCase() === entered.toLowerCase()) || entered;
}

async function insertImages(client, instrumentId, files) {
  if (!files.length) return;
  const current = await client.query(
    'SELECT COALESCE(MAX(sort_order), -1)::int AS max FROM instrument_images WHERE instrument_id = $1',
    [instrumentId],
  );
  let sort = Number(current.rows[0].max) + 1;
  for (const file of files) {
    await client.query(
      `
      INSERT INTO instrument_images (instrument_id, file_name, stored_name, mime_type, sort_order)
      VALUES ($1, $2, $3, $4, $5)
      `,
      [instrumentId, file.originalname || 'photo', file.filename, file.mimetype || null, sort],
    );
    sort += 1;
  }
  const first = await client.query(
    `
    SELECT file_name, stored_name, mime_type
    FROM instrument_images
    WHERE instrument_id = $1
    ORDER BY sort_order, id
    LIMIT 1
    `,
    [instrumentId],
  );
  if (first.rows[0]) {
    await client.query(
      `
      UPDATE instruments
      SET file_name = $2, stored_name = $3, mime_type = $4
      WHERE id = $1 AND (stored_name IS NULL OR stored_name = '')
      `,
      [instrumentId, first.rows[0].file_name, first.rows[0].stored_name, first.rows[0].mime_type],
    );
    // Keep primary thumbnail in sync with first gallery image.
    await client.query(
      `
      UPDATE instruments
      SET file_name = $2, stored_name = $3, mime_type = $4
      WHERE id = $1
      `,
      [instrumentId, first.rows[0].file_name, first.rows[0].stored_name, first.rows[0].mime_type],
    );
  }
}

async function syncPrimaryImage(client, instrumentId) {
  const first = await client.query(
    `
    SELECT file_name, stored_name, mime_type
    FROM instrument_images
    WHERE instrument_id = $1
    ORDER BY sort_order, id
    LIMIT 1
    `,
    [instrumentId],
  );
  if (first.rows[0]) {
    await client.query(
      `
      UPDATE instruments
      SET file_name = $2, stored_name = $3, mime_type = $4
      WHERE id = $1
      `,
      [instrumentId, first.rows[0].file_name, first.rows[0].stored_name, first.rows[0].mime_type],
    );
  } else {
    await client.query(
      `
      UPDATE instruments
      SET file_name = NULL, stored_name = NULL, mime_type = NULL
      WHERE id = $1
      `,
      [instrumentId],
    );
  }
}

router.get(
  '/export',
  asyncHandler(async (_req, res) => {
    await ensureInstruments();
    const { rows } = await pool.query(`
      ${instrumentSelect}
      ORDER BY category, subcategory, i.name
    `);
    const shaped = await shapeInstruments(pool, rows);
    sendCsv(
      res,
      'equipments.csv',
      [
        'id',
        'name',
        'summary',
        'description',
        'category',
        'subcategory',
        'sizes',
        'newArrival',
        'price',
        'paidPrice',
        'quantity',
        'hasImage',
        'createdAt',
      ],
      shaped.map((item) => ({
        id: item.id,
        name: item.name,
        summary: item.summary || '',
        description: item.description || '',
        category: item.category || '',
        subcategory: item.subcategory || '',
        sizes: item.sizes || '',
        newArrival: item.newArrival ? 'yes' : 'no',
        price: item.price,
        paidPrice: item.paidPrice,
        quantity: item.quantity,
        hasImage: item.hasImage ? 'yes' : 'no',
        createdAt: item.createdAt ? new Date(item.createdAt).toISOString() : '',
      })),
    );
  }),
);

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    await ensureInstruments();
    const { rows } = await pool.query(`
      ${instrumentSelect}
      ORDER BY category, subcategory, i.name
    `);
    res.json({
      instruments: await shapeInstruments(pool, rows),
      categories: await recordedCategories(),
      subcategories: await recordedSubcategories(),
    });
  }),
);

router.post('/', parseUpload, asyncHandler(async (req, res) => {
  const files = collectedFiles(req);
  const client = await pool.connect();
  try {
    await ensureInstruments();
    const input = await readInstrument(req.body);
    await client.query('BEGIN');
    const { rows } = await client.query(
      `
      INSERT INTO instruments (
        therapy_type, category, subcategory, sizes, new_arrival, name, used_for, summary, description, quantity, price, paid_price, priced_at, paid_at,
        file_name, stored_name, mime_type, added_by
      )
      VALUES (
        $1, $1, $2, $3, $4, $5, $6, $6, $7, $8, $9::numeric, $10::numeric, now(),
        CASE WHEN $10::numeric > 0 THEN now() ELSE NULL END,
        $11, $12, $13, $14
      )
      RETURNING id
      `,
      [
        input.category,
        input.subcategory || null,
        input.sizes,
        input.newArrival,
        input.name,
        input.summary,
        input.description,
        input.quantity,
        input.price,
        input.paidPrice,
        files[0]?.originalname || null,
        files[0]?.filename || null,
        files[0]?.mimetype || null,
        req.user.id,
      ],
    );
    await insertImages(client, rows[0].id, files);
    await recordStockAddition(client, rows[0].id, input.quantity, input.paidPrice);
    await client.query('COMMIT');
    const created = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [rows[0].id]);
    const shaped = await shapeInstruments(pool, created.rows);
    res.status(201).json({ instrument: shaped[0] });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    discardUploads(files);
    throw error;
  } finally {
    client.release();
  }
}));

router.get(
  '/:id/image',
  asyncHandler(async (req, res) => {
    await ensureInstruments();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an equipment.');
    const gallery = await pool.query(
      `
      SELECT stored_name, mime_type
      FROM instrument_images
      WHERE instrument_id = $1
      ORDER BY sort_order, id
      LIMIT 1
      `,
      [id],
    );
    let row = gallery.rows[0];
    if (!row) {
      const legacy = await pool.query('SELECT stored_name, mime_type FROM instruments WHERE id = $1', [id]);
      row = legacy.rows[0];
    }
    if (!row || !row.stored_name) throw fail(404, 'That instrument has no photo.');
    const full = path.resolve(uploadsDir, path.basename(row.stored_name));
    if (!full.startsWith(path.resolve(uploadsDir))) throw fail(400, 'Cannot open that file.');
    if (!fs.existsSync(full)) throw fail(404, 'The photo is missing from the server.');
    res.type(row.mime_type || 'image/jpeg');
    res.sendFile(full);
  }),
);

router.get(
  '/:id/images/:imageId',
  asyncHandler(async (req, res) => {
    await ensureInstruments();
    const id = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    if (!Number.isInteger(id) || !Number.isInteger(imageId)) throw fail(400, 'Choose an equipment image.');
    const { rows } = await pool.query(
      `
      SELECT stored_name, mime_type
      FROM instrument_images
      WHERE id = $1 AND instrument_id = $2
      `,
      [imageId, id],
    );
    const row = rows[0];
    if (!row || !row.stored_name) throw fail(404, 'That photo was not found.');
    const full = path.resolve(uploadsDir, path.basename(row.stored_name));
    if (!full.startsWith(path.resolve(uploadsDir))) throw fail(400, 'Cannot open that file.');
    if (!fs.existsSync(full)) throw fail(404, 'The photo is missing from the server.');
    res.type(row.mime_type || 'image/jpeg');
    res.sendFile(full);
  }),
);

router.delete(
  '/:id/images/:imageId',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await ensureInstruments();
    const id = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    if (!Number.isInteger(id) || !Number.isInteger(imageId)) throw fail(400, 'Choose an equipment image.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `
        DELETE FROM instrument_images
        WHERE id = $1 AND instrument_id = $2
        RETURNING stored_name
        `,
        [imageId, id],
      );
      if (!rows[0]) throw fail(404, 'That photo was not found.');
      await syncPrimaryImage(client, id);
      await client.query('COMMIT');
      unlinkStored(rows[0].stored_name);
      const updated = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [id]);
      if (!updated.rows[0]) throw fail(404, 'Instrument not found.');
      const shaped = await shapeInstruments(pool, updated.rows);
      res.json({ instrument: shaped[0] });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    await ensureInstruments();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an equipment.');
    const { rows } = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [id]);
    if (!rows[0]) throw fail(404, 'Instrument not found.');
    const shaped = await shapeInstruments(pool, rows);
    res.json({ instrument: shaped[0] });
  }),
);

router.patch('/:id', requireRole('admin'), parseUpload, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw fail(400, 'Choose an equipment.');
  const files = collectedFiles(req);
  const client = await pool.connect();
  try {
    await ensureInstruments();
    const input = await readInstrument(req.body);
    await client.query('BEGIN');
    const current = await client.query('SELECT stored_name, quantity FROM instruments WHERE id = $1 FOR UPDATE', [id]);
    if (!current.rows[0]) throw fail(404, 'Instrument not found.');
    await client.query(
      `
      UPDATE instruments
      SET
        therapy_type = $1,
        category = $1,
        subcategory = $2,
        sizes = $3,
        new_arrival = $4,
        name = $5,
        used_for = $6,
        summary = $6,
        description = $7,
        quantity = $8,
        price = $9,
        paid_price = $10,
        priced_at = CASE WHEN price IS DISTINCT FROM $9 THEN now() ELSE priced_at END,
        paid_at = CASE WHEN paid_price IS DISTINCT FROM $10 THEN now() ELSE paid_at END
      WHERE id = $11
      `,
      [
        input.category,
        input.subcategory || null,
        input.sizes,
        input.newArrival,
        input.name,
        input.summary,
        input.description,
        input.quantity,
        input.price,
        input.paidPrice,
        id,
      ],
    );
    if (files.length) await insertImages(client, id, files);
    const increase = input.quantity - (Number(current.rows[0].quantity) || 0);
    if (increase > 0) await recordStockAddition(client, id, increase, input.paidPrice);
    await client.query('COMMIT');
    const updated = await pool.query(`${instrumentSelect} WHERE i.id = $1`, [id]);
    const shaped = await shapeInstruments(pool, updated.rows);
    res.json({ instrument: shaped[0] });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    discardUploads(files);
    throw error;
  } finally {
    client.release();
  }
}));

router.post(
  '/:id/add-quantity',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await ensureInstruments();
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
    const shaped = await shapeInstruments(pool, updated.rows);
    res.json({ instrument: shaped[0] });
  }),
);

router.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await ensureInstruments();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const images = await client.query('SELECT stored_name FROM instrument_images WHERE instrument_id = $1', [req.params.id]);
      const { rows } = await client.query('DELETE FROM instruments WHERE id = $1 RETURNING stored_name', [req.params.id]);
      if (!rows[0]) throw fail(404, 'Instrument not found.');
      await client.query('COMMIT');
      for (const image of images.rows) unlinkStored(image.stored_name);
      if (rows[0].stored_name && !images.rows.some((image) => image.stored_name === rows[0].stored_name)) {
        unlinkStored(rows[0].stored_name);
      }
      res.json({ ok: true });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }),
);

module.exports = router;
module.exports.ensureInstruments = ensureInstruments;
