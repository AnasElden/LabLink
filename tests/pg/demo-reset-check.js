// Demo-mode check on REAL PostgreSQL: what happens at the moment a reset is due?
//   1. Many requests arrive at once: all are answered, and the data is put back exactly once.
//   2. A booking is being saved at that moment: the reset waits for it, then clears it as well.
// Needs the app running in demo mode on a demo database (DEMO_MODE=true for both commands):
//   npm run db:setup && npm start
//   node tests/pg/demo-reset-check.js [rounds] [requestsPerRound]
require('dotenv').config({ quiet: true });
const { Client } = require('pg');
const { databaseUrl } = require('../../server/db');

const BASE = `http://localhost:${process.env.PORT || 3000}`;
const ROUNDS = Number(process.argv[2] || 5);
const N = Number(process.argv[3] || 20);
let failures = 0;

function report(ok, text) {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`);
}

async function enter(role) {
  const res = await fetch(`${BASE}/api/demo-login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role })
  });
  if (res.status !== 200) throw new Error(`one-click login as ${role} failed: ${res.status}. Is the server in demo mode?`);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  return (method, url, body) => fetch(BASE + url, {
    method, headers: { Cookie: cookie, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body)
  });
}

async function main() {
  const db = new Client({ connectionString: databaseUrl() });
  await db.connect();
  const one = async (sql) => (await db.query(sql)).rows[0];
  if (!(await one("SELECT to_regclass('public.demo_state') AS t")).t) throw new Error('This is not a demo database.');
  console.log(`[${new Date().toISOString()}] PostgreSQL ${(await one('SHOW server_version')).server_version}, ${ROUNDS} rounds x ${N} simultaneous requests\n`);

  const student = await enter('student');
  const staff = await enter('staff');
  const snapshot = async () => JSON.stringify([
    (await db.query('SELECT * FROM equipment ORDER BY id')).rows,
    (await db.query('SELECT equipment_id, student_id, purpose, status, reject_reason FROM bookings ORDER BY id')).rows
  ]);
  const makeDue = () => db.query("UPDATE demo_state SET used_at = now() - interval '31 minutes'");
  const lastBookingId = async () => Number((await one('SELECT last_value FROM bookings_id_seq')).last_value);
  const slot = (days, h) => new Date(Date.now() + days * 864e5 + h * 3600e3).toISOString();

  // Start from a known state.
  await makeDue();
  await fetch(`${BASE}/api/equipment`);
  const clean = await snapshot();

  for (let round = 1; round <= ROUNDS; round++) {
    const booked = await student('POST', '/api/bookings', { equipment_id: 6, start_time: slot(20, round), end_time: slot(20, round + 1), purpose: `Left behind in round ${round}` });
    const added = await staff('POST', '/api/equipment', { name: `Left behind ${round}`, category: 'sensors', lab_location: 'Lab B101' });
    const dirty = booked.status === 201 && added.status === 201 && (await snapshot()) !== clean;
    await makeDue();
    const before = await lastBookingId();
    const urls = ['/api/equipment', '/api/bookings/mine', '/api/equipment/1', '/api/me'];
    const codes = (await Promise.all(Array.from({ length: N }, (_, i) => student('GET', urls[i % urls.length])))).map((r) => r.status);
    const resets = ((await lastBookingId()) - before) / 8; // each reset adds the 8 sample bookings
    const back = (await snapshot()) === clean;
    report(dirty && back && resets === 1 && codes.every((c) => c === 200),
      `round ${round}: ${codes.filter((c) => c === 200).length}/${N} answered with 200, data put back: ${back ? 'yes' : 'NO'}, number of resets: ${resets}`);
  }

  // A booking that is half-way through being saved when the reset starts (the same steps as POST /api/bookings).
  const other = new Client({ connectionString: databaseUrl() });
  await other.connect();
  await makeDue();
  await other.query('BEGIN');
  await other.query('SELECT id FROM equipment WHERE id = 2 FOR UPDATE');
  await other.query(`INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose)
    VALUES (2, (SELECT id FROM users WHERE email = 'student@lablink.test'), now() + interval '40 days', now() + interval '40 days 1 hour', 'Being saved during a reset')`);
  const t = Date.now();
  const request = fetch(`${BASE}/api/equipment`).then((r) => ({ status: r.status, ms: Date.now() - t }));
  await new Promise((r) => setTimeout(r, 400));
  await other.query('COMMIT');
  const answer = await request;
  await other.end();
  report(answer.status === 200 && answer.ms >= 390 && (await snapshot()) === clean,
    `booking being saved during a reset: the reset waited ${answer.ms} ms for it, then put the data back (HTTP ${answer.status})`);

  await db.end();
  console.log(`\n${failures ? `FAILED: ${failures}` : 'RESULT: every reset ran exactly once and left the original data'}`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err.message); process.exit(2); });
