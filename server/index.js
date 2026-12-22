// LabLink server entry point: loads .env, checks the database, then listens.
require('dotenv').config();
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const { createApp } = require('./app');
const { query, getPool } = require('./db');
const { readState } = require('./demo');

const PORT = process.env.PORT || 3000;

async function start() {
  await query('SELECT 1'); // fail early with a clear message if PostgreSQL is not reachable
  if (process.env.DEMO_MODE === 'true') {
    console.log(await readState()
      ? 'Demo mode is ON: anyone can log in with one click, and the data resets itself.'
      : 'DEMO_MODE is set, but this database is not marked as a demo, so demo mode stays off. Run: npm run db:setup');
  }
  // Sessions are kept in PostgreSQL, so logins survive a server restart or redeploy.
  const sessionStore = new PgStore({ pool: getPool(), tableName: 'sessions', createTableIfMissing: true });
  createApp({ sessionStore }).listen(PORT, () => {
    // PID and start time make restart evidence checkable (a new PID proves a real restart, see D-02).
    console.log(`LabLink running at http://localhost:${PORT} (pid ${process.pid}, started ${new Date().toISOString()})`);
  });
}

start().catch((err) => {
  console.error('Could not start LabLink:', err.message);
  process.exit(1);
});
