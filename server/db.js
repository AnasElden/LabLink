// PostgreSQL connection pool. Tests can swap in another pool with setPool().
const { Pool } = require('pg');

let pool = null;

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

const query = (text, params) => getPool().query(text, params);

// Run fn(client) inside BEGIN/COMMIT, rolling back on any error.
async function transaction(fn) {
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

module.exports = { query, transaction, setPool, getPool, databaseUrl };
