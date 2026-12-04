const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const { EMAIL } = require('./http');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 3000,
});

pool.on('error', (error) => {
  console.error('Idle PostgreSQL connection failed:', error.message);
});

async function waitForDb() {
  let lastError;
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  const message = lastError instanceof Error ? lastError.message : 'unknown error';
  throw new Error(`Postgres is not ready (${message}). Check DATABASE_URL and database connectivity.`);
}

async function initializeProductionDb() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('rapidmed-initialize'))");
    const { rows } = await client.query("SELECT to_regclass('public.users') AS name");
    if (!rows[0].name) {
      const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
      const password = process.env.INITIAL_ADMIN_PASSWORD || '';
      if (!email || !EMAIL.test(email) || password.length < 12 || Buffer.byteLength(password) > 72) {
        throw new Error('An empty database requires INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD (at least 12 characters and at most 72 bytes).');
      }

      const name = process.env.INITIAL_ADMIN_NAME?.trim() || 'RapidMed Administrator';
      const schema = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
      await client.query(schema);
      await client.query(
        "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')",
        [name, email, await bcrypt.hash(password, 10)],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, waitForDb, initializeProductionDb };
