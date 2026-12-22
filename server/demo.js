// Demo mode (DEMO_MODE=true): visitors try LabLink with one click, and nothing they do is saved.
//
// Every request about equipment or bookings runs in a sandbox: temporary copies of the two tables, inside
// a transaction that always ends in ROLLBACK. The routes run their normal SQL and never notice, because
// PostgreSQL looks at temporary tables first. The real tables are only read.
// A visitor's own changes are kept in their login session, so nobody else sees them, and logging out erases them.
const express = require('express');
const { query, getPool, runWith } = require('./db');
const { startSession } = require('./middleware/auth');
const { sampleBookings } = require('../db/demo-data');

const ACCOUNTS = new Map([['student', 'student@lablink.test'], ['staff', 'staff@lablink.test']]);
const SESSION_AGE = 60 * 60 * 1000; // a demo login that is left open ends after an hour
const MAX_SIZE = 100 * 1000; // characters of changes one visitor can keep

// What a new visitor starts with: the real catalog and sample bookings around today.
async function freshSandbox(client) {
  const equipment = (await client.query('SELECT * FROM public.equipment ORDER BY id')).rows;
  const users = (await client.query('SELECT id, email FROM users')).rows;
  const items = new Set(equipment.map((e) => e.id));
  return { equipment, bookings: sampleBookings(users).filter((b) => items.has(b.equipment_id)) };
}

async function openSandbox(client, saved) {
  await client.query('BEGIN');
  const data = saved || await freshSandbox(client);
  for (const table of ['equipment', 'bookings']) {
    const nextId = Math.max(0, ...data[table].map((row) => row.id)) + 1;
    // Same columns, defaults and CHECK rules as the real table, but new ids come from a temporary counter.
    await client.query(`
      CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP;
      CREATE TEMP SEQUENCE sandbox_${table}_id START ${nextId};
      ALTER TABLE pg_temp.${table} ALTER COLUMN id SET DEFAULT nextval('pg_temp.sandbox_${table}_id')`);
    await client.query(
      `INSERT INTO pg_temp.${table} SELECT * FROM jsonb_populate_recordset(NULL::public.${table}, $1::jsonb)`,
      [JSON.stringify(data[table])]);
  }
}

async function readSandbox(client) {
  const { rows } = await client.query(`SELECT
    (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id), '[]') FROM pg_temp.equipment e) AS equipment,
    (SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.id), '[]') FROM pg_temp.bookings b) AS bookings`);
  return rows[0];
}

async function sandbox(req, res, next) {
  const saved = req.session.sandbox;
  const changes = !['GET', 'HEAD'].includes(req.method);
  if (changes && saved && JSON.stringify(saved).length > MAX_SIZE) {
    return res.status(409).json({ error: 'Your demo is full. Log out to start again.' });
  }

  let client;
  // Undo everything and give the connection back.
  const close = () => client.query('ROLLBACK').then(() => client.release(), (err) => client.release(err));
  try {
    client = await getPool().connect();
    await openSandbox(client, saved);
  } catch (err) {
    if (client) await close();
    return next(err);
  }

  // Just before the answer is sent: remember what this visitor changed, then roll back.
  const end = res.end;
  res.end = function (...args) {
    res.end = end;
    (async () => {
      try {
        if (changes && res.statusCode < 400 && req.session.user) req.session.sandbox = await readSandbox(client);
      } catch (err) {
        console.error('Demo sandbox:', err.message);
      }
      await close();
      end.apply(res, args);
    })();
    return res;
  };
  // A visitor who leaves early changes nothing here: the route still finishes, so res.end is still called.
  // Rolling back sooner would let the rest of the route run on the real tables.
  runWith(client, next);
}

function createDemoRouter({ enabled = process.env.DEMO_MODE === 'true' } = {}) {
  const router = express.Router();

  // A one-click login is worth nothing outside demo mode, also if it was made before demo mode was switched off.
  router.use((req, res, next) => {
    if (!enabled && req.session.user && req.session.user.demo) {
      delete req.session.user;
      delete req.session.sandbox;
    }
    next();
  });

  // GET /api/demo: should the login page offer the demo buttons?
  router.get('/demo', (req, res) => res.json({ enabled }));
  if (!enabled) return router;

  // POST /api/demo-login  { role: 'student' | 'staff' }
  // Used again while logged in, it switches role and keeps the visitor's sandbox.
  router.post('/demo-login', async (req, res, next) => {
    const email = ACCOUNTS.get(req.body.role);
    if (!email) return res.status(400).json({ error: 'Choose the student or the staff demo.' });
    try {
      const { rows } = await query('SELECT id, name, email, role FROM users WHERE email = $1', [email]);
      if (!rows.length) throw new Error(`The demo account ${email} does not exist. Run: npm run db:setup`);
      // Delete the sessions that have ended. (The store also does this on a timer, which may never fire on Vercel.)
      const store = req.sessionStore;
      if (store.pruneSessions) await new Promise((done) => { store.pruneSessions(done); });
      startSession(req, res, next, rows[0], { sandbox: req.session.sandbox, maxAge: SESSION_AGE });
    } catch (err) {
      next(err);
    }
  });

  // Everyone, also with a password: in demo mode nothing is written to the real tables.
  router.use(['/equipment', '/bookings'], sandbox);
  return router;
}

module.exports = { createDemoRouter };
