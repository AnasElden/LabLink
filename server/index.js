// LabLink server entry point: loads .env, checks the database, then listens.
require('dotenv').config();
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const { createApp } = require('./app');
const { query, getPool } = require('./db');

const PORT = process.env.PORT || 3000;

async function start() {
  await query('SELECT 1'); // fail early with a clear message if PostgreSQL is not reachable
  // Sessions are kept in PostgreSQL, so logins survive a server restart or redeploy.
  const sessionStore = new PgStore({ pool: getPool(), tableName: 'sessions', createTableIfMissing: true });
  createApp({ sessionStore }).listen(PORT, () => {
    console.log(`LabLink running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Could not start LabLink:', err.message);
  process.exit(1);
});
