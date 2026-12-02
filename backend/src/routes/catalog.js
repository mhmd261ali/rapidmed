const fs = require('fs');
const path = require('path');
const express = require('express');

const { pool } = require('../db');
const { asyncHandler, fail } = require('../http');
const { uploadsDir } = require('../paths');

const router = express.Router();

// Public, read-only catalog. Never expose paid_price / paid_at here.
const catalogSelect = `
  SELECT
    i.id,
    i.name AS title,
    COALESCE(i.summary, i.used_for, '') AS summary,
    COALESCE(i.description, '') AS description,
    COALESCE(NULLIF(btrim(i.category), ''), i.therapy_type) AS category,
    i.price::float8 AS price,
    COALESCE(i.quantity, 0) AS quantity,
    (i.stored_name IS NOT NULL) AS "hasImage"
  FROM instruments i
`;

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`
      ${catalogSelect}
      ORDER BY category, i.name
    `);
    const categories = [...new Set(rows.map((row) => row.category).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
    res.json({ items: rows, categories });
  }),
);

router.get(
  '/:id/image',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose an item.');
    const { rows } = await pool.query('SELECT stored_name, mime_type FROM instruments WHERE id = $1', [id]);
    const row = rows[0];
    if (!row || !row.stored_name) throw fail(404, 'That item has no photo.');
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
    if (!Number.isInteger(id)) throw fail(400, 'Choose an item.');
    const { rows } = await pool.query(`${catalogSelect} WHERE i.id = $1`, [id]);
    if (!rows[0]) throw fail(404, 'Item not found.');
    res.json({ item: rows[0] });
  }),
);

module.exports = router;
