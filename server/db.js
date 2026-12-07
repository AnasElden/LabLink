// PostgreSQL connection pool. Tests can swap in another pool with setPool().
const { Pool } = require('pg');

let pool = null;

function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
    }
    // On Vercel each function instance has its own pool, so keep it small to spare the database.
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: process.env.VERCEL ? 3 : 10 });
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

module.exports = { query, transaction, setPool, getPool };
