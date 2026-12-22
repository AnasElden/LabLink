// One-step database setup: creates the database if needed, loads schema.sql and seed.sql,
// and creates the sample accounts. Reads everything from .env.
//   npm run db:setup            first-time setup; safe to run again (does nothing if the tables exist)
//   npm run db:setup -- --reset wipes all LabLink data and starts again
// With DEMO_MODE=true it also marks the database as a demo and adds sample bookings (see server/demo.js).
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { prepareDemo } = require('./demo-data');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  const reset = process.argv.includes('--reset');

  // 1. Create the database only if it does not exist. Hosted databases (Render etc.) already exist,
  //    and their user may not be allowed into the "postgres" admin database, so try the target first.
  const target = new URL(url);
  const dbName = decodeURIComponent(target.pathname.slice(1));
  if (!/^[a-z_][a-z0-9_-]*$/i.test(dbName)) throw new Error(`Unsupported database name "${dbName}".`);
  const probe = new Client({ connectionString: url });
  try {
    await probe.connect();
    await probe.end();
  } catch (err) {
    if (err.code !== '3D000') throw err; // 3D000 = database does not exist
    const admin = new URL(url);
    admin.pathname = '/postgres';
    const adminClient = new Client({ connectionString: admin.toString() });
    await adminClient.connect();
    await adminClient.query(`CREATE DATABASE "${dbName}"`);
    await adminClient.end();
    console.log(`Created database ${dbName}.`);
  }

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
    const { getPool } = require('../server/db');
    const n = await seedUsers();
    await getPool().end();
    console.log(`Created ${n} sample accounts. Setup complete: run npm start`);
  }

  // 3. Demo mode only: mark the database as a demo, once. Refused if it already has bookings.
  if (process.env.DEMO_MODE === 'true') {
    const marked = await client.query("SELECT to_regclass('public.demo_state') AS t");
    if (!marked.rows[0].t) {
      await client.query('BEGIN');
      const n = await prepareDemo(client);
      await client.query('COMMIT');
      console.log(`Marked this database as a demo and added ${n} sample bookings.`);
    }
  }
  await client.end();
}

main().catch((err) => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
