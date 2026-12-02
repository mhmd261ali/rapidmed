const express = require('express');

const { pool } = require('../db');
const { requireAuth } = require('../auth');
const { asyncHandler, fail, EMAIL, isDate, isTime, localToday, money, text } = require('../http');

const GOVERNORATES = [
  'Beirut',
  'Mount Lebanon',
  'North Lebanon',
  'Akkar',
  'Beqaa',
  'Baalbek-Hermel',
  'South Lebanon',
  'Nabatieh',
];

const SEED = [
  ['Hamra Care Pharmacy', 'Beirut', 'Hamra', '01-340110', 'Hamra main street'],
  ['Achrafieh Pharmacy', 'Beirut', 'Achrafieh', '01-217440', 'Sassine square'],
  ['Mazraa Pharmacy', 'Beirut', 'Mazraa', '01-660215', 'Barbir'],
  ['Verdun Pharmacy', 'Beirut', 'Verdun', '01-791330', 'Verdun street'],
  ['Dbayeh Pharmacy', 'Mount Lebanon', 'Dbayeh', '04-541220', 'Highway east'],
  ['Jounieh Pharmacy', 'Mount Lebanon', 'Jounieh', '09-635410', 'Haret Sakhr'],
  ['Aley Pharmacy', 'Mount Lebanon', 'Aley', '05-557180', 'Aley square'],
  ['Baabda Pharmacy', 'Mount Lebanon', 'Baabda', '05-450660', 'Baabda palace road'],
  ['Tripoli Pharmacy', 'North Lebanon', 'Tripoli', '06-440120', 'Azmi street'],
  ['Zgharta Pharmacy', 'North Lebanon', 'Zgharta', '06-660340', 'Zgharta center'],
  ['Batroun Pharmacy', 'North Lebanon', 'Batroun', '06-740210', 'Sea road'],
  ['Halba Pharmacy', 'Akkar', 'Halba', '06-690150', 'Halba main road'],
  ['Kobayat Pharmacy', 'Akkar', 'Kobayat', '06-350880', 'Kobayat square'],
  ['Zahle Pharmacy', 'Beqaa', 'Zahle', '08-820440', 'Brazil street'],
  ['Chtaura Pharmacy', 'Beqaa', 'Chtaura', '08-540210', 'Damascus highway'],
  ['Baalbek Pharmacy', 'Baalbek-Hermel', 'Baalbek', '08-370160', 'Ras al-Ain road'],
  ['Hermel Pharmacy', 'Baalbek-Hermel', 'Hermel', '08-200540', 'Hermel center'],
  ['Saida Pharmacy', 'South Lebanon', 'Saida', '07-720330', 'Nejmeh square'],
  ['Tyre Pharmacy', 'South Lebanon', 'Tyre', '07-740120', 'El Ramel'],
  ['Nabatieh Pharmacy', 'Nabatieh', 'Nabatieh', '07-760410', 'Nabatieh main street'],
  ['Bint Jbeil Pharmacy', 'Nabatieh', 'Bint Jbeil', '07-450220', 'Bint Jbeil square'],
];

const PURCHASES = [
  {
    pharmacy: 'Hamra Care Pharmacy',
    boughtOn: '2026-10-18',
    items: [
      ['Ibuprofen 400mg', 30, 1.8],
      ['Cough syrup', 12, 4.25],
    ],
  },
  {
    pharmacy: 'Hamra Care Pharmacy',
    boughtOn: '2026-11-12',
    items: [
      ['Paracetamol 500mg', 40, 1.25],
      ['Amoxicillin 500mg', 24, 3.5],
      ['Vitamin C 1000mg', 18, 2],
    ],
  },
  {
    pharmacy: 'Zahle Central Pharmacy',
    boughtOn: '2026-11-20',
    items: [
      ['Paracetamol 500mg', 20, 1.25],
      ['Oral rehydration salts', 16, 0.9],
    ],
  },
  {
    pharmacy: 'Zahle Pharmacy',
    boughtOn: '2026-09-04',
    items: [
      ['Omeprazole 20mg', 28, 2.4],
      ['Cetirizine 10mg', 36, 1.1],
    ],
  },
];

const COLUMNS = `id, name, email, phone, governorate, village, city, address, map_location AS "mapLocation", to_char(last_visit, 'YYYY-MM-DD') AS "lastVisit"`;

const router = express.Router();
router.use(requireAuth);

function readLastVisit(value) {
  if (value == null || String(value).trim() === '') return null;
  const day = String(value).trim();
  if (!isDate(day)) throw fail(400, 'Enter a valid last visit.');
  const [year, month, date] = day.split('-').map(Number);
  const parsed = new Date(year, month - 1, date);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== date) {
    throw fail(400, 'Enter a valid last visit.');
  }
  if (day > localToday()) throw fail(400, 'Last visit cannot be in the future.');
  return day;
}

function pharmacyInput(body) {
  const name = text(body.name, 160, 'Name');
  const email = text(body.email, 160, 'Email');
  const phone = text(body.phone, 40, 'Phone number');
  const governorate = text(body.governorate, 40, 'Governorate');
  const village = text(body.village, 120, 'Village');
  const mapLocation = text(body.mapLocation, 400, 'Location on maps');
  const lastVisit = readLastVisit(body.lastVisit);
  if (!name || name.length < 2) throw fail(400, 'Enter the pharmacy name.');
  if (!email || !EMAIL.test(email)) throw fail(400, 'Enter a valid email.');
  if (!phone || phone.length < 6) throw fail(400, 'Enter a phone number.');
  if (!governorate || !GOVERNORATES.includes(governorate)) throw fail(400, 'Choose a governorate.');
  if (!village || village.length < 2) throw fail(400, 'Enter the village.');
  return { name, email: email.toLowerCase(), phone, governorate, village, mapLocation, lastVisit };
}

async function ensurePharmacies() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pharmacies (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      governorate TEXT NOT NULL,
      city TEXT,
      phone TEXT,
      address TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS pharmacies_governorate_idx ON pharmacies (governorate, name)');
  await pool.query('ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS email TEXT');
  await pool.query('ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS village TEXT');
  await pool.query('ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS map_location TEXT');
  await pool.query('ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS last_visit DATE');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pharmacy_orders (
      id SERIAL PRIMARY KEY,
      pharmacy_id INTEGER NOT NULL REFERENCES pharmacies (id) ON DELETE CASCADE,
      bought_on DATE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS pharmacy_orders_pharmacy_idx ON pharmacy_orders (pharmacy_id, bought_on DESC)');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pharmacy_order_items (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES pharmacy_orders (id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price NUMERIC(12, 2) NOT NULL
    )
  `);
  await pool.query('ALTER TABLE pharmacy_order_items ADD COLUMN IF NOT EXISTS list_price NUMERIC(12, 2)');
  await pool.query('ALTER TABLE pharmacy_order_items ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pharmacy_visits (
      id SERIAL PRIMARY KEY,
      pharmacy_id INTEGER NOT NULL REFERENCES pharmacies (id) ON DELETE CASCADE,
      visited_on DATE NOT NULL,
      visit_time TIME NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS pharmacy_visits_date_idx ON pharmacy_visits (visited_on, visit_time)');
  await pool.query('UPDATE pharmacies SET village = city WHERE village IS NULL AND city IS NOT NULL');
  const count = await pool.query('SELECT COUNT(*)::int AS total FROM pharmacies');
  if (count.rows[0].total === 0) {
    for (const [name, governorate, city, phone, address] of SEED) {
      await pool.query(
        `
        INSERT INTO pharmacies (name, governorate, city, phone, address)
        VALUES ($1, $2, $3, $4, $5)
        `,
        [name, governorate, city, phone, address],
      );
    }
  }
  await seedPurchases();
  await pool.query('UPDATE pharmacy_order_items SET list_price = unit_price WHERE list_price IS NULL');
}

async function seedPurchases() {
  const count = await pool.query('SELECT COUNT(*)::int AS total FROM pharmacy_orders');
  if (count.rows[0].total > 0) return;
  for (const purchase of PURCHASES) {
    const found = await pool.query('SELECT id FROM pharmacies WHERE name = $1 ORDER BY id LIMIT 1', [purchase.pharmacy]);
    if (!found.rows[0]) continue;
    const order = await pool.query(
      'INSERT INTO pharmacy_orders (pharmacy_id, bought_on) VALUES ($1, $2) RETURNING id',
      [found.rows[0].id, purchase.boughtOn],
    );
    for (const [name, quantity, unitPrice] of purchase.items) {
      await pool.query(
        'INSERT INTO pharmacy_order_items (order_id, name, quantity, unit_price) VALUES ($1, $2, $3, $4)',
        [order.rows[0].id, name, quantity, unitPrice],
      );
    }
  }
}

function lineTotal(quantity, unitPrice) {
  return Math.round(quantity * unitPrice * 100) / 100;
}

async function ordersFor(db, pharmacyId) {
  const { rows: orders } = await db.query(
    `
    SELECT id, to_char(bought_on, 'YYYY-MM-DD') AS "boughtOn"
    FROM pharmacy_orders
    WHERE pharmacy_id = $1
    ORDER BY bought_on DESC, id DESC
    `,
    [pharmacyId],
  );
  if (!orders.length) return { orders: [], totalSpent: 0 };
  const { rows: items } = await db.query(
    `
    SELECT id, order_id AS "orderId", name, quantity,
      unit_price::float8 AS "unitPrice",
      COALESCE(list_price, unit_price)::float8 AS "listPrice",
      COALESCE(discount_percent, 0)::float8 AS "discountPercent"
    FROM pharmacy_order_items
    WHERE order_id = ANY($1::int[])
    ORDER BY id
    `,
    [orders.map((order) => order.id)],
  );
  const grouped = new Map(orders.map((order) => [order.id, []]));
  for (const item of items) {
    grouped.get(item.orderId).push({
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      listPrice: item.listPrice,
      discountPercent: item.discountPercent,
      lineTotal: lineTotal(item.quantity, item.unitPrice),
    });
  }
  const shaped = orders.map((order) => {
    const lines = grouped.get(order.id);
    const total = Math.round(lines.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
    return { id: order.id, boughtOn: order.boughtOn, items: lines, total };
  });
  const totalSpent = Math.round(shaped.reduce((sum, order) => sum + order.total, 0) * 100) / 100;
  return { orders: shaped, totalSpent };
}

function readQuantity(value) {
  const amount = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number(value);
  if (!Number.isInteger(amount) || amount < 1 || amount > 100000) throw fail(400, 'Enter a quantity of at least 1.');
  return amount;
}

function readDiscount(value) {
  if (value == null || value === '') return 0;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100) throw fail(400, 'Enter a discount from 0 to 100.');
  return Math.round(amount * 100) / 100;
}

function chargedPrice(listPrice, discountPercent) {
  const cents = Math.round(listPrice * 100);
  const keep = 10000 - Math.round(discountPercent * 100);
  return Math.round((cents * keep) / 10000) / 100;
}

function readPurchase(body) {
  const boughtOn = text(body.boughtOn, 10, 'Date');
  if (!boughtOn || !isDate(boughtOn)) throw fail(400, 'Choose the purchase date.');
  const [year, month, date] = boughtOn.split('-').map(Number);
  const parsed = new Date(year, month - 1, date);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== date) {
    throw fail(400, 'Choose the purchase date.');
  }
  if (boughtOn > localToday()) throw fail(400, 'Purchase date cannot be in the future.');
  if (!Array.isArray(body.items) || body.items.length === 0) throw fail(400, 'Add at least one item.');
  if (body.items.length > 40) throw fail(400, 'A purchase can have 40 items at most.');
  const items = body.items.map((item) => {
    const name = text(item?.name, 160, 'Item');
    if (!name || name.length < 2) throw fail(400, 'Enter the item name.');
    const rawId = item?.instrumentId ?? item?.id;
    const instrumentId = rawId == null || rawId === '' ? null : Number(rawId);
    if (instrumentId != null && !Number.isInteger(instrumentId)) throw fail(400, 'Choose an equipment.');
    const quantity = readQuantity(item?.quantity);
    const listPrice = money(item?.listPrice != null && item.listPrice !== '' ? item.listPrice : item?.unitPrice, 'Price');
    if (listPrice == null) throw fail(400, 'Enter a price.');
    const discountPercent = readDiscount(item?.discountPercent);
    const unitPrice = chargedPrice(listPrice, discountPercent);
    return { name, instrumentId, quantity, listPrice, discountPercent, unitPrice };
  });
  return { boughtOn, items };
}

function readVisit(body) {
  const visitedOn = text(body.visitedOn, 10, 'Date');
  const visitTime = text(body.visitTime, 5, 'Time');
  if (!visitedOn || !isDate(visitedOn)) throw fail(400, 'Choose the visit date.');
  if (!visitTime || !isTime(visitTime)) throw fail(400, 'Use a time like 09:30.');
  return { visitedOn, visitTime };
}

router.get(
  '/visits',
  asyncHandler(async (req, res) => {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    if (!isDate(from) || !isDate(to)) throw fail(400, 'Choose a valid date.');
    const { rows } = await pool.query(
      `
      SELECT
        v.id,
        v.pharmacy_id AS "pharmacyId",
        p.name AS "pharmacyName",
        to_char(v.visited_on, 'YYYY-MM-DD') AS "visitedOn",
        to_char(v.visit_time, 'HH24:MI') AS "visitTime"
      FROM pharmacy_visits v
      JOIN pharmacies p ON p.id = v.pharmacy_id
      WHERE v.visited_on BETWEEN $1::date AND $2::date
      ORDER BY v.visited_on, v.visit_time, p.name
      `,
      [from, to],
    );
    res.json({ visits: rows });
  }),
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    const governorate = String(req.query.governorate || '').trim();
    if (governorate && !GOVERNORATES.includes(governorate)) throw fail(400, 'Choose a governorate.');
    const params = [];
    const where = [];
    if (governorate) {
      params.push(governorate);
      where.push(`governorate = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      where.push(`(name ILIKE $${params.length} OR COALESCE(village, city, '') ILIKE $${params.length} OR COALESCE(email, '') ILIKE $${params.length} OR COALESCE(phone, '') ILIKE $${params.length})`);
    }
    const { rows } = await pool.query(
      `
      SELECT ${COLUMNS}
      FROM pharmacies
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY name
      `,
      params,
    );
    res.json({ pharmacies: rows, governorates: GOVERNORATES });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = pharmacyInput(req.body);
    const { rows } = await pool.query(
      `
      INSERT INTO pharmacies (name, email, phone, governorate, village, city, map_location, last_visit)
      VALUES ($1, $2, $3, $4, $5, $5, $6, $7)
      RETURNING ${COLUMNS}
      `,
      [input.name, input.email, input.phone, input.governorate, input.village, input.mapLocation, input.lastVisit],
    );
    res.status(201).json({ pharmacy: rows[0] });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose a pharmacy.');
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM pharmacies WHERE id = $1`, [id]);
    if (!rows[0]) throw fail(404, 'Pharmacy not found.');
    const history = await ordersFor(pool, id);
    res.json({ pharmacy: rows[0], ...history });
  }),
);

router.post(
  '/:id/visits',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose a pharmacy.');
    const visit = readVisit(req.body);
    const found = await pool.query('SELECT id FROM pharmacies WHERE id = $1', [id]);
    if (!found.rows[0]) throw fail(404, 'Pharmacy not found.');
    const inserted = await pool.query(
      `
      INSERT INTO pharmacy_visits (pharmacy_id, visited_on, visit_time)
      VALUES ($1, $2, $3)
      RETURNING id, to_char(visited_on, 'YYYY-MM-DD') AS "visitedOn", to_char(visit_time, 'HH24:MI') AS "visitTime"
      `,
      [id, visit.visitedOn, visit.visitTime],
    );
    if (visit.visitedOn <= localToday()) {
      await pool.query(
        'UPDATE pharmacies SET last_visit = $2::date WHERE id = $1 AND (last_visit IS NULL OR last_visit < $2::date)',
        [id, visit.visitedOn],
      );
    }
    const pharmacy = await pool.query('SELECT name FROM pharmacies WHERE id = $1', [id]);
    res.status(201).json({
      visit: {
        id: inserted.rows[0].id,
        pharmacyId: id,
        pharmacyName: pharmacy.rows[0].name,
        visitedOn: inserted.rows[0].visitedOn,
        visitTime: inserted.rows[0].visitTime,
      },
    });
  }),
);

router.post(
  '/:id/orders',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose a pharmacy.');
    const purchase = readPurchase(req.body);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query('SELECT id FROM pharmacies WHERE id = $1', [id]);
      if (!found.rows[0]) throw fail(404, 'Pharmacy not found.');
      const inserted = await client.query(
        `INSERT INTO pharmacy_orders (pharmacy_id, bought_on) VALUES ($1, $2) RETURNING id, to_char(bought_on, 'YYYY-MM-DD') AS "boughtOn"`,
        [id, purchase.boughtOn],
      );
      await client.query(
        'UPDATE pharmacies SET last_visit = $2::date WHERE id = $1 AND (last_visit IS NULL OR last_visit < $2::date)',
        [id, purchase.boughtOn],
      );
      const items = [];
      for (const item of purchase.items) {
        let instrument = null;
        if (item.instrumentId != null) {
          const stock = await client.query('SELECT id, name, quantity FROM instruments WHERE id = $1 FOR UPDATE', [item.instrumentId]);
          instrument = stock.rows[0] ?? null;
          if (!instrument) throw fail(400, `Equipment not found: ${item.name}.`);
        } else {
          const stock = await client.query('SELECT id, name, quantity FROM instruments WHERE lower(name) = lower($1) ORDER BY id LIMIT 1 FOR UPDATE', [item.name]);
          instrument = stock.rows[0] ?? null;
        }
        if (instrument) {
          const remaining = Number(instrument.quantity) || 0;
          if (item.quantity > remaining) {
            throw fail(400, `Not enough stock for ${instrument.name}: only ${remaining} left.`);
          }
        }
        const row = await client.query(
          `
          INSERT INTO pharmacy_order_items (order_id, name, quantity, unit_price, list_price, discount_percent)
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING id, name, quantity, unit_price::float8 AS "unitPrice", list_price::float8 AS "listPrice", discount_percent::float8 AS "discountPercent"
          `,
          [inserted.rows[0].id, instrument ? instrument.name : item.name, item.quantity, item.unitPrice, item.listPrice, item.discountPercent],
        );
        if (instrument) {
          await client.query('UPDATE instruments SET quantity = quantity - $2 WHERE id = $1', [instrument.id, item.quantity]);
        }
        items.push({ ...row.rows[0], lineTotal: lineTotal(item.quantity, item.unitPrice) });
      }
      await client.query('COMMIT');
      const total = Math.round(items.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
      res.status(201).json({ order: { id: inserted.rows[0].id, boughtOn: inserted.rows[0].boughtOn, items, total } });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw fail(400, 'Choose a pharmacy.');
    const input = pharmacyInput(req.body);
    const { rows } = await pool.query(
      `
      UPDATE pharmacies
      SET name = $1, email = $2, phone = $3, governorate = $4, village = $5, city = $5, map_location = $6, last_visit = $7
      WHERE id = $8
      RETURNING ${COLUMNS}
      `,
      [input.name, input.email, input.phone, input.governorate, input.village, input.mapLocation, input.lastVisit, id],
    );
    if (!rows[0]) throw fail(404, 'Pharmacy not found.');
    res.json({ pharmacy: rows[0] });
  }),
);

module.exports = router;
module.exports.ensurePharmacies = ensurePharmacies;
module.exports.GOVERNORATES = GOVERNORATES;
