// Demo mode: visitors try LabLink with one click, and the data puts itself back afterwards.
//
// It gives everyone staff access and deletes every booking at each reset, so it needs two things:
//   1. DEMO_MODE=true in the environment, and
//   2. a database marked as a demo (the demo_state table). Only "npm run db:setup" creates it,
//      and only while the database has no bookings.
// Without both, the demo routes behave as if they did not exist.
const express = require('express');
const { query, transaction } = require('./db');
const { startSession } = require('./middleware/auth');
const { resetDemo } = require('../db/demo-data');

const MINUTE = 60 * 1000;
const IDLE_MINUTES = 30; // reset after this long with nobody using the demo...
const MAX_AGE = 24 * 60 * MINUTE; // ...and at least once a day, so the sample dates stay current

const ACCOUNTS = new Map([['student', 'student@lablink.test'], ['staff', 'staff@lablink.test']]);

// The demo_state row, or null if this database was never marked as a demo.
async function readState(run = query, lock = '') {
  try {
    return (await run(`SELECT reset_at, used_at FROM demo_state WHERE id = 1 ${lock}`)).rows[0] || null;
  } catch (err) {
    if (err.code === '42P01') return null; // no such table
    throw err;
  }
}

function needsReset({ reset_at: resetAt, used_at: usedAt }, now) {
  const idle = usedAt !== null && now - usedAt > IDLE_MINUTES * MINUTE;
  return idle || now - resetAt > MAX_AGE;
}

function createDemoRouter({ enabled = process.env.DEMO_MODE === 'true', now = () => new Date() } = {}) {
  const router = express.Router();

  // Runs before every API request, so nobody sees what the last visitor left behind.
  router.use(async (req, res, next) => {
    req.demo = false;
    if (!enabled) return next();
    try {
      const state = await readState();
      if (!state) return next();
      req.demo = true;
      const time = now();
      if (needsReset(state, time)) {
        await transaction(async (client) => {
          // Several requests can find the reset due at once: lock the row and look again, so one does it.
          const current = await readState(client.query.bind(client), 'FOR UPDATE');
          if (needsReset(current, time)) await resetDemo(client, time);
        });
      }
      // Note that the demo is in use, at most once a minute.
      if (req.session.user && (!state.used_at || time - state.used_at > MINUTE)) {
        await query('UPDATE demo_state SET used_at = $1 WHERE id = 1', [time]);
      }
    } catch (err) {
      console.error('Demo mode:', err.message); // the app itself still works without a reset
    }
    next();
  });

  // GET /api/demo: should the login page offer the demo buttons?
  router.get('/demo', (req, res) => {
    res.json(req.demo ? { enabled: true, resetMinutes: IDLE_MINUTES } : { enabled: false });
  });

  // POST /api/demo-login  { role: 'student' | 'staff' }
  router.post('/demo-login', async (req, res, next) => {
    if (!req.demo) return next(); // ends in the usual "No such API route." 404
    const email = ACCOUNTS.get(req.body.role);
    if (!email) return res.status(400).json({ error: 'Choose the student or the staff demo.' });
    try {
      const { rows } = await query('SELECT id, name, email, role FROM users WHERE email = $1', [email]);
      startSession(req, res, next, rows[0]);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createDemoRouter, needsReset, readState };
