// Business-rule check on REAL PostgreSQL: many overlapping booking requests sent at the same moment.
// Expected: exactly one 201, the rest 409, and exactly one active row in the database for that slot.
//   npm start                                   (another terminal)
//   node tests/pg/concurrency-check.js [rounds] [requestsPerRound]
// Each round's winning booking is cancelled afterwards by its owner, so the slot data stays clean.
// Passwords come from .env and are never printed.
require('dotenv').config({ quiet: true });
const { Client } = require('pg');
const { databaseUrl } = require('../../server/db');

const BASE = `http://localhost:${process.env.PORT || 3000}`;
const ROUNDS = Number(process.argv[2] || 5);
const N = Number(process.argv[3] || 10);
const EQUIPMENT = 2; // Arduino Mega Kit

async function login(email) {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: process.env.SEED_STUDENT_PASSWORD })
  });
  if (res.status !== 200) throw new Error(`login ${email} failed: ${res.status}`);
  return res.headers.get('set-cookie').split(';')[0];
}

const post = (cookie, body) => fetch(`${BASE}/api/bookings`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body)
}).then(async (r) => ({ status: r.status, body: await r.json() }));

// Control experiment inside two transactions that are rolled back (nothing is saved):
// without the row lock both transactions see "no clash", so both would insert.
async function controlWithoutLock(db1, db2, start, end) {
  const clash = `SELECT count(*)::int AS n FROM bookings WHERE equipment_id = $1 AND status IN ('Pending','Approved') AND start_time < $3 AND end_time > $2`;
  const ins = `INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose, status)
               VALUES ($1, (SELECT id FROM users WHERE email = 'student@lablink.test'), $2, $3, 'control experiment row', 'Pending')`;
  await db1.query('BEGIN'); await db2.query('BEGIN');
  const a = (await db1.query(clash, [EQUIPMENT, start, end])).rows[0].n;
  const b = (await db2.query(clash, [EQUIPMENT, start, end])).rows[0].n;
  await db1.query(ins, [EQUIPMENT, start, end]); await db2.query(ins, [EQUIPMENT, start, end]);
  await db1.query('ROLLBACK'); await db2.query('ROLLBACK');
  return { a, b };
}

// With FOR UPDATE (what the server does) the second transaction waits for the first.
async function controlWithLock(db1, db2) {
  await db1.query('BEGIN'); await db2.query('BEGIN');
  await db1.query('SELECT id FROM equipment WHERE id = $1 FOR UPDATE', [EQUIPMENT]);
  const t = Date.now();
  const waiting = db2.query('SELECT id FROM equipment WHERE id = $1 FOR UPDATE', [EQUIPMENT]);
  await new Promise((r) => setTimeout(r, 300));
  await db1.query('ROLLBACK');
  await waiting;
  const waited = Date.now() - t;
  await db2.query('ROLLBACK');
  return waited;
}

async function main() {
  const db = new Client({ connectionString: databaseUrl() });
  const db2 = new Client({ connectionString: databaseUrl() });
  await db.connect(); await db2.connect();
  const pg = (await db.query('SHOW server_version')).rows[0].server_version;
  console.log(`[${new Date().toISOString()}] PostgreSQL ${pg}, ${ROUNDS} rounds x ${N} simultaneous requests, equipment #${EQUIPMENT}\n`);

  const cookies = [await login('student@lablink.test'), await login('student2@lablink.test')];
  let failures = 0;

  for (let round = 1; round <= ROUNDS; round++) {
    // A slot 30+ days ahead, different per run so earlier runs never interfere.
    const start = new Date(Date.now() + (30 * 24 + round * 5) * 3600e3 + Math.floor(Math.random() * 1e6) * 60e3);
    start.setSeconds(0, 0);
    const end = new Date(start.getTime() + 2 * 3600e3);
    // Every request overlaps the others: same item, start shifted by i minutes.
    const reqs = Array.from({ length: N }, (_, i) => post(cookies[i % 2], {
      equipment_id: EQUIPMENT,
      start_time: new Date(start.getTime() + i * 60e3).toISOString(),
      end_time: new Date(end.getTime() + i * 60e3).toISOString(),
      purpose: `Concurrency check round ${round} request ${i + 1}`
    }));
    const results = await Promise.all(reqs);
    const codes = results.map((r) => r.status);
    const created = results.filter((r) => r.status === 201);
    const active = (await db.query(
      `SELECT count(*)::int AS n FROM bookings WHERE equipment_id = $1 AND status IN ('Pending','Approved')
       AND start_time < $3 AND end_time > $2`, [EQUIPMENT, start, new Date(end.getTime() + N * 60e3)])).rows[0].n;
    const ok = created.length === 1 && codes.filter((c) => c === 409).length === N - 1 && active === 1;
    if (!ok) failures++;
    console.log(`round ${round}: statuses [${codes.join(' ')}] -> 201 x${created.length}, 409 x${codes.filter((c) => c === 409).length}; active rows in DB for the slot: ${active}  ${ok ? 'PASS' : 'FAIL'}`);

    // Clean up: the owner cancels the winning booking (and we check that it worked).
    for (const w of created) {
      const owner = cookies[results.indexOf(w) % 2];
      const c = await fetch(`${BASE}/api/bookings/${w.body.id}/status`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: owner }, body: JSON.stringify({ status: 'Cancelled' })
      });
      if (c.status !== 200) throw new Error(`clean-up of booking #${w.body.id} failed: ${c.status}`);
    }
  }

  const s = new Date(Date.now() + 400 * 24 * 3600e3), e = new Date(s.getTime() + 3600e3);
  const ctl = await controlWithoutLock(db, db2, s, e);
  console.log(`\ncontrol, NO lock (rolled back): transaction 1 saw ${ctl.a} clash(es), transaction 2 saw ${ctl.b}; both inserted -> a double booking would have been saved`);
  const waited = await controlWithLock(db, db2);
  console.log(`control, WITH "SELECT ... FOR UPDATE" (as the server does): transaction 2 waited ${waited} ms until transaction 1 finished`);

  await db.end(); await db2.end();
  console.log(`\n${failures ? `FAILED rounds: ${failures}` : `RESULT: all ${ROUNDS} rounds gave exactly one 201 and ${N - 1} x 409`}`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err.message); process.exit(2); });
