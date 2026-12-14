const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { pool, waitForDb, initializeProductionDb } = require('./db');
const { uploadsDir } = require('./paths');
const { runSetup } = require('./setup');
const authRoutes = require('./routes/auth');
const patientRoutes = require('./routes/patients');
const reservationRoutes = require('./routes/reservations');
const documentRoutes = require('./routes/documents');
const userRoutes = require('./routes/users');
const doctorRoutes = require('./routes/doctors');
const instrumentRoutes = require('./routes/instruments');
const incomeRoutes = require('./routes/income');
const outcomeRoutes = require('./routes/outcome');
const dashboardRoutes = require('./routes/dashboard');
const settingsRoutes = require('./routes/settings');
const pharmacyRoutes = require('./routes/pharmacies');
const catalogRoutes = require('./routes/catalog');

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/ready', async (_req, res) => {
  try {
    await pool.query({ text: 'SELECT 1', query_timeout: 1500 });
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/instruments', instrumentRoutes);
app.use('/api/income', incomeRoutes);
app.use('/api/outcome', outcomeRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/pharmacies', pharmacyRoutes);
app.use('/api/catalog', catalogRoutes);

function apiNotFound(_req, res) {
  res.status(404).json({ error: 'Not found.' });
}

function handleError(error, _req, res, next) {
  if (res.headersSent) return next(error);
  if (error.status) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error.code === '23505') {
    res.status(409).json({ error: 'That email is already in use.' });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'Something went wrong on the server.' });
}

app.use('/api', apiNotFound);

if (process.env.DASHBOARD_DIR) {
  const dashboardDir = path.resolve(process.env.DASHBOARD_DIR);
  const index = path.join(dashboardDir, 'index.html');
  fs.accessSync(index, fs.constants.R_OK);
  app.use(express.static(dashboardDir, { index: false }));
  app.get('*', (req, res, next) => {
    if (path.extname(req.path) || !req.accepts('html')) return next();
    res.sendFile(index);
  });
}

app.use(handleError);

function listenForCatalog(directory) {
  const catalogDir = path.resolve(directory);
  fs.accessSync(path.join(catalogDir, 'index.html'), fs.constants.R_OK);
  const catalog = express();
  catalog.disable('x-powered-by');
  catalog.use('/api/catalog', catalogRoutes);
  catalog.use('/api', apiNotFound);
  catalog.use(express.static(catalogDir));
  catalog.use(handleError);
  const port = Number(process.env.CATALOG_PORT || 4001);
  return catalog.listen(port, () => console.log(`RapidMed catalog listening on port ${port}`));
}

async function main() {
  const production = process.env.NODE_ENV === 'production';
  if (production && (!process.env.DATABASE_URL || (process.env.JWT_SECRET?.length || 0) < 32)) {
    throw new Error('Production requires DATABASE_URL and a JWT_SECRET of at least 32 characters.');
  }
  await fs.promises.access(uploadsDir, fs.constants.W_OK);
  await waitForDb();
  if (production) {
    await initializeProductionDb();
  } else {
    const ready = await pool.query(`SELECT to_regclass('public.users') AS name`);
    if (!ready.rows[0].name) {
      console.log('First start: creating the clinic database and demo desk.');
      await runSetup();
    }
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS instruments (
      id SERIAL PRIMARY KEY,
      therapy_type TEXT NOT NULL,
      name TEXT NOT NULL,
      used_for TEXT NOT NULL,
      file_name TEXT,
      stored_name TEXT,
      mime_type TEXT,
      added_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS instruments_therapy_idx ON instruments (therapy_type, name)');
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS price NUMERIC(12, 2) NOT NULL DEFAULT 0');
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS priced_at TIMESTAMPTZ');
  await pool.query('UPDATE instruments SET priced_at = created_at WHERE priced_at IS NULL');
  await pool.query('ALTER TABLE instruments ALTER COLUMN priced_at SET DEFAULT now()');
  await pool.query('ALTER TABLE instruments ALTER COLUMN priced_at SET NOT NULL');
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS category TEXT');
  await pool.query(`UPDATE instruments SET category = therapy_type WHERE category IS NULL OR btrim(category) = ''`);
  await pool.query('CREATE INDEX IF NOT EXISTS instruments_category_idx ON instruments (category, name)');
  await pool.query("ALTER TABLE instruments ADD COLUMN IF NOT EXISTS summary TEXT NOT NULL DEFAULT ''");
  await pool.query("ALTER TABLE instruments ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''");
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 0');
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS paid_price NUMERIC(12, 2) NOT NULL DEFAULT 0');
  await pool.query('ALTER TABLE instruments ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ');
  await pool.query("UPDATE instruments SET summary = used_for WHERE summary = '' AND used_for <> ''");
  await instrumentRoutes.ensureInstruments();
  if (!production) {
    const therapyEquipment = ['Occupational therapy', 'Speech therapy', 'Physiotherapy'];
    const removed = await pool.query(
      `DELETE FROM instruments
       WHERE COALESCE(NULLIF(btrim(category), ''), therapy_type) = ANY($1::text[])
       RETURNING stored_name`,
      [therapyEquipment],
    );
    for (const row of removed.rows) {
      if (!row.stored_name) continue;
      const full = path.join(uploadsDir, path.basename(row.stored_name));
      if (fs.existsSync(full)) fs.unlinkSync(full);
    }
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS outcome_payments (
      id SERIAL PRIMARY KEY,
      month TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('salaries', 'rent', 'services')),
      label TEXT NOT NULL,
      amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
      created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS outcome_payments_month_idx ON outcome_payments (month, category)');
  await pool.query('ALTER TABLE outcome_payments ADD COLUMN IF NOT EXISTS staff_id INTEGER REFERENCES users (id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE documents ADD COLUMN IF NOT EXISTS staff_id INTEGER REFERENCES users (id) ON DELETE SET NULL');
  await pool.query(`ALTER TABLE patients ADD COLUMN IF NOT EXISTS patient_type TEXT`);
  await pool.query(`UPDATE patients SET patient_type = 'Private' WHERE patient_type IS NULL OR btrim(patient_type) = ''`);
  await pool.query(`ALTER TABLE patients ADD COLUMN IF NOT EXISTS sessions_allotted INTEGER`);
  await pool.query(`ALTER TABLE reservations ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12, 2)`);
  await pool.query(`UPDATE reservations SET status = 'scheduled' WHERE status = 'arrived'`);
  await pool.query(`
    DO $$
    DECLARE
      constraint_name text;
    BEGIN
      SELECT con.conname INTO constraint_name
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      WHERE rel.relname = 'reservations'
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) ILIKE '%arrived%';
      IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE reservations DROP CONSTRAINT %I', constraint_name);
        EXECUTE 'ALTER TABLE reservations ADD CONSTRAINT reservations_status_check CHECK (status IN (''scheduled'', ''completed'', ''cancelled''))';
      END IF;
    END $$;
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS clinic_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      reminder_hours INTEGER NOT NULL DEFAULT 24 CHECK (reminder_hours IN (1, 2, 6, 12, 24, 48))
    )
  `);
  await pool.query('INSERT INTO clinic_settings (id, reminder_hours) VALUES (1, 24) ON CONFLICT (id) DO NOTHING');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS therapies (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS therapies_name_idx ON therapies (lower(name))');
  for (const name of ['Occupational therapy', 'Speech therapy', 'Physiotherapy']) {
    await pool.query(
      'INSERT INTO therapies (name) SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM therapies WHERE lower(name) = lower($1))',
      [name],
    );
  }
  await pool.query(`ALTER TABLE clinic_settings ADD COLUMN IF NOT EXISTS reminder_mode TEXT NOT NULL DEFAULT 'before'`);
  await pool.query(`ALTER TABLE clinic_settings ADD COLUMN IF NOT EXISTS reminder_time TIME NOT NULL DEFAULT '18:00'`);
  if (!production) await pool.query('DELETE FROM documents WHERE stored_name IS NULL OR file_name IS NULL');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS instrument_stock_additions (
      id SERIAL PRIMARY KEY,
      instrument_id INTEGER NOT NULL REFERENCES instruments (id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      paid_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_price >= 0),
      added_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS instrument_stock_additions_instrument_idx ON instrument_stock_additions (instrument_id, added_at)');
  // Seed each item's current stock as its first expense record, dated when its price paid was saved,
  // so expense totals stay exactly what they were before additions were tracked separately.
  await pool.query(`
    INSERT INTO instrument_stock_additions (instrument_id, quantity, paid_price, added_at)
    SELECT i.id, i.quantity, i.paid_price, COALESCE(i.paid_at, i.created_at, now())
    FROM instruments i
    WHERE i.quantity > 0
      AND NOT EXISTS (SELECT 1 FROM instrument_stock_additions a WHERE a.instrument_id = i.id)
  `);
  await pharmacyRoutes.ensurePharmacies();
  await documentRoutes.ensureDocuments();
  const port = Number(process.env.PORT || 4000);
  const servers = [app.listen(port, () => console.log(`RapidMed dashboard and API listening on port ${port}`))];
  if (process.env.CATALOG_DIR) servers.push(listenForCatalog(process.env.CATALOG_DIR));

  async function shutdown() {
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
    await pool.end();
  }

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { app };
