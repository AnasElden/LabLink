// TEST ONLY: points server/db.js at a fresh in-memory database (pg-mem, a PostgreSQL emulator)
// with the real schema, the sample equipment and the sample accounts.
const fs = require('fs');
const path = require('path');
const { newDb } = require('pg-mem');
const db = require('../server/db');
const { seedUsers } = require('../db/seed');

const sql = (file) => fs.readFileSync(path.join(__dirname, '..', 'db', file), 'utf8');

async function useMemoryDatabase() {
  const mem = newDb();
  // pg-mem implements few built-in functions; add the ones the schema and queries use.
  mem.public.registerFunction({ name: 'now', returns: 'timestamptz', implementation: () => new Date(), impure: true });
  mem.public.registerFunction({ name: 'char_length', args: ['varchar'], returns: 'int', implementation: (s) => s.length });
  mem.public.registerFunction({ name: 'char_length', args: ['text'], returns: 'int', implementation: (s) => s.length });
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool();
  // pg-mem leaves out PostgreSQL's error codes; server/demo.js relies on this one ("no such table").
  const run = pool.query.bind(pool);
  pool.query = (...args) => run(...args).catch((err) => {
    if (/^relation ".+" does not exist/.test(err.message)) err.code = '42P01';
    throw err;
  });
  db.setPool(pool);
  // pg-mem cannot subtract timestamps, so drop only the 7-day CHECK here (real PostgreSQL keeps it).
  // The server enforces the same rule in validation.js, and api.test.js covers it.
  await db.query(sql('schema.sql').replace(/,\s*CHECK \(end_time - start_time <= INTERVAL '7 days'\)/, ''));
  await db.query(sql('seed.sql'));
  await seedUsers();
}

module.exports = { useMemoryDatabase };
