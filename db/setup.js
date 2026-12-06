// One-step database setup: creates the database if needed, loads schema.sql and seed.sql,
// and creates the sample accounts. Reads everything from .env.
//   npm run db:setup            first-time setup (refuses if the tables already exist)
//   npm run db:setup -- --reset wipes all LabLink data and starts again
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  const reset = process.argv.includes('--reset');

  // 1. Create the database if it does not exist (connect to the default "postgres" database for this).
  const target = new URL(url);
  const dbName = decodeURIComponent(target.pathname.slice(1));
  if (!/^[a-z_][a-z0-9_]*$/i.test(dbName)) throw new Error(`Unsupported database name "${dbName}".`);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const adminClient = new Client({ connectionString: admin.toString() });
  await adminClient.connect();
  const exists = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (!exists.rows.length) {
    await adminClient.query(`CREATE DATABASE "${dbName}"`);
    console.log(`Created database ${dbName}.`);
  }
  await adminClient.end();

  // 2. Load schema and seed data.
  const client = new Client({ connectionString: url });
  await client.connect();
  const tables = await client.query("SELECT to_regclass('public.bookings') AS t");
  if (tables.rows[0].t && !reset) {
    await client.end();
    console.log('Tables already exist, so nothing was changed (your bookings are kept).');
    console.log('To wipe everything and start again: npm run db:setup -- --reset');
    return;
  }
  await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  await client.query(fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8'));
  console.log('Loaded schema.sql and seed.sql.');
  await client.end();

  // 3. Sample accounts with hashed passwords.
  const { seedUsers } = require('./seed');
  const { getPool } = require('../server/db');
  const n = await seedUsers();
  await getPool().end();
  console.log(`Created ${n} sample accounts. Setup complete: run npm start`);
}

main().catch((err) => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
