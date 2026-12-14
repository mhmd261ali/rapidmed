const fs = require('fs');
const path = require('path');
const express = require('express');

const { pool } = require('../db');
const { asyncHandler, fail } = require('../http');
const { uploadsDir } = require('../paths');
const { ensureInstruments } = require('./instruments');

const router = express.Router();

// Public, read-only catalog. Never expose paid_price / paid_at here.
const catalogSelect = `
  SELECT
    i.id,
    i.name AS title,
    COALESCE(i.summary, i.used_for, '') AS summary,
    COALESCE(i.description, '') AS description,
    COALESCE(NULLIF(btrim(i.category), ''), i.therapy_type) AS category,
    COALESCE(NULLIF(btrim(i.subcategory), ''), '') AS subcategory,
    COALESCE(i.sizes, '') AS sizes,
    COALESCE(i.new_arrival, true) AS "newArrival",
    i.price::float8 AS price,
    COALESCE(i.quantity, 0) AS quantity,
    (i.stored_name IS NOT NULL) AS "hasImage"
  FROM instruments i
`;

async function imagesFor(ids) {
  const grouped = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return grouped;
  const { rows } = await pool.query(
    `
    SELECT id, instrument_id AS "instrumentId"
    FROM instrument_images
    WHERE instrument_id = ANY($1::int[])
    ORDER BY sort_order, id
    `,
    [ids],
  );
  for (const row of rows) {
    grouped.get(row.instrumentId).push({ id: row.id });
  }
  return grouped;
}

function shapeItem(row, images = []) {
  return {
    ...row,
    subcategory: row.subcategory || '',
    sizes: row.sizes || '',
    newArrival: Boolean(row.newArrival),
    images,
    hasImage: images.length > 0 || Boolean(row.hasImage),
  };
}

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    await ensureInstruments();
    const { rows } = await pool.query(`
      ${catalogSelect}
      ORDER BY category, subcategory, i.name
    `);
    const images = await imagesFor(rows.map((row) => row.id));
    const items = rows.map((row) => shapeItem(row, images.get(row.id) || []));
    const categories = [...new Set(items.map((row) => row.category).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
    const subcategories = [...new Set(items.map((row) => row.subcategory).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
    res.json({ items, categories, subcategories });
  }),
);

router.get(
  '/:id/image',
  asyncHandler(async (req, res) => {
    await ensureInstruments();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an item.');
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
    if (!row || !row.stored_name) throw fail(404, 'That item has no photo.');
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
    if (!Number.isInteger(id) || !Number.isInteger(imageId)) throw fail(400, 'Choose an item image.');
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

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    await ensureInstruments();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an item.');
    const { rows } = await pool.query(`${catalogSelect} WHERE i.id = $1`, [id]);
    if (!rows[0]) throw fail(404, 'Item not found.');
    const images = await imagesFor([id]);
    res.json({ item: shapeItem(rows[0], images.get(id) || []) });
  }),
);

module.exports = router;
