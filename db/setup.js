// One-step database setup: creates the database if needed, loads schema.sql and seed.sql,
// and creates the sample accounts. Reads everything from .env.
//   npm run db:setup            first-time setup; safe to run again (does nothing if the tables exist)
//   npm run db:setup -- --reset wipes all LabLink data and starts again
// With DEMO_MODE=true and DEMO_DATABASE set, it does this for the demo's own database, next to the one in DATABASE_URL.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { databaseUrl, getPool } = require('../server/db');

// Reach the server through a database that exists: the one in DATABASE_URL, which hosts (Neon, Render etc.)
// create for us, or else "postgres", which hosts may not let us into.
async function connectToServer() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  try {
    await client.connect();
    return client;
  } catch (err) {
    if (err.code !== '3D000') throw err; // 3D000 = database does not exist
  }
  const postgres = new URL(process.env.DATABASE_URL);
  postgres.pathname = '/postgres';
  const admin = new Client({ connectionString: postgres.toString() });
  await admin.connect();
  return admin;
}

async function main() {
  const url = databaseUrl();
  const reset = process.argv.includes('--reset');

  // 1. Create the database only if it does not exist.
  const dbName = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/^[a-z_][a-z0-9_-]*$/i.test(dbName)) throw new Error(`Unsupported database name "${dbName}".`);
  const server = await connectToServer();
  const found = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (found.rowCount === 0) {
    await server.query(`CREATE DATABASE "${dbName}"`);
    console.log(`Created database ${dbName}.`);
  }
  await server.end();

  // 2. Load schema and seed data, then the sample accounts with hashed passwords.
  const client = new Client({ connectionString: url });
  await client.connect();
  const tables = await client.query("SELECT to_regclass('public.bookings') AS t");
  if (tables.rows[0].t && !reset) {
    console.log('Tables already exist, so nothing was changed (your bookings are kept).');
    console.log('To wipe everything and start again: npm run db:setup -- --reset');
  } else {
    await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    await client.query(fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8'));
    console.log('Loaded schema.sql and seed.sql.');
    const { seedUsers } = require('./seed');
    const n = await seedUsers();
    await getPool().end();
    console.log(`Created ${n} sample accounts. Setup complete: run npm start`);
  }
  await client.end();
}

main().catch((err) => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
