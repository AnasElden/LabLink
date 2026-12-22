// PostgreSQL connection pool. Tests can swap in another pool with setPool().
const { AsyncLocalStorage } = require('async_hooks');
const { Pool } = require('pg');

let pool = null;
// The connection of the current request, if it has its own (demo mode, server/demo.js).
const current = new AsyncLocalStorage();

// The database to connect to. A demo can have one of its own on the same server: with DEMO_MODE=true,
// DEMO_DATABASE takes the place of the database name in DATABASE_URL, and everything else stays the same.
function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  if (process.env.DEMO_MODE !== 'true' || !process.env.DEMO_DATABASE) return url;
  const demo = new URL(url);
  demo.pathname = `/${encodeURIComponent(process.env.DEMO_DATABASE)}`;
  return demo.toString();
}

function getPool() {
  if (!pool) {
    // On Vercel each function instance has its own pool, so keep it small to spare the database.
    pool = new Pool({ connectionString: databaseUrl(), max: process.env.VERCEL ? 3 : 10 });
  }
  return pool;
}

function setPool(p) {
  pool = p;
}

const query = (text, params) => (current.getStore() || getPool()).query(text, params);

// Everything fn starts uses this one connection, which must already be inside a transaction.
const runWith = (client, fn) => current.run(client, fn);

// Run fn(client) inside BEGIN/COMMIT, rolling back on any error.
async function transaction(fn) {
  const own = current.getStore();
  if (own) return nested(own, fn);
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// The same inside a transaction that is already open: a savepoint takes the place of BEGIN.
async function nested(client, fn) {
  await client.query('SAVEPOINT nested');
  try {
    const result = await fn(client);
    await client.query('RELEASE SAVEPOINT nested');
    return result;
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT nested');
    throw err;
  }
}

module.exports = { query, transaction, runWith, setPool, getPool, databaseUrl };
