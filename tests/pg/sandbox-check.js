// Demo mode on REAL PostgreSQL: visitors can change everything, and nothing reaches the real tables.
// Needs the app running in demo mode (DEMO_MODE=true for both commands):
//   npm run db:setup && npm start
//   node tests/pg/sandbox-check.js
require('dotenv').config({ quiet: true });
const { Client } = require('pg');
const { databaseUrl } = require('../../server/db');

const BASE = `http://localhost:${process.env.PORT || 3000}`;
let failures = 0;
function report(ok, text) {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`);
}

// A visitor with their own cookie. enter() is the one-click login.
function visitor() {
  let cookie = '';
  const call = async (method, url, body, signal) => {
    const res = await fetch(BASE + url, {
      method, signal, headers: { ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body)
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const enter = async (role) => {
    const r = await call('POST', '/api/demo-login', { role });
    if (r.status !== 200) throw new Error(`one-click login as ${role} failed: ${r.status}. Is the server in demo mode?`);
  };
  return { call, enter };
}

const slot = (days, hours) => new Date(Date.now() + days * 864e5 + hours * 3600e3).toISOString();
const booking = (days, purpose) => ({ equipment_id: 6, start_time: slot(days, 0), end_time: slot(days, 2), purpose });
const item = { name: 'Made by a visitor', category: 'sensors', lab_location: 'Lab B101' };

async function main() {
  const db = new Client({ connectionString: databaseUrl() });
  await db.connect();
  const real = async () => JSON.stringify([
    (await db.query('SELECT * FROM equipment ORDER BY id')).rows,
    (await db.query('SELECT * FROM bookings ORDER BY id')).rows,
    (await db.query('SELECT last_value, is_called FROM bookings_id_seq')).rows,
    (await db.query('SELECT last_value, is_called FROM equipment_id_seq')).rows
  ]);
  const before = await real();

  const a = visitor();
  await a.enter('student');
  report((await a.call('GET', '/api/bookings/mine')).body.length === 4, 'a new visitor starts with the sample bookings');
  const made = await a.call('POST', '/api/bookings', booking(20, 'Booked by visitor A'));
  report(made.status === 201 && made.body.id === 9, `a booking works: HTTP ${made.status}, #${made.body.id}`);
  const clash = await a.call('POST', '/api/bookings', booking(20, 'The same slot again'));
  report(clash.status === 409, `the same slot again is refused by the real rule: HTTP ${clash.status}`);
  report((await a.call('GET', '/api/bookings/mine')).body[0].purpose === 'Booked by visitor A', 'the next page still shows it');

  await a.enter('staff');
  const approved = await a.call('PATCH', '/api/bookings/9/status', { status: 'Approved' });
  report(approved.status === 200 && approved.body.status === 'Approved', 'after switching to staff, the visitor approves their own request');
  const added = await a.call('POST', '/api/equipment', item);
  const edited = await a.call('PUT', '/api/equipment/1', item);
  const removed = await a.call('DELETE', '/api/equipment/4');
  report(added.status === 201 && edited.status === 200 && removed.status === 204, 'staff can add, edit and delete equipment');
  const list = (await a.call('GET', '/api/equipment')).body;
  report(list.length === 8 && list.filter((e) => e.name === item.name).length === 2 && !list.some((e) => e.id === 4), 'the visitor sees all three changes');

  const b = visitor();
  await b.enter('staff');
  report((await b.call('GET', '/api/bookings')).body.length === 8 && !(await b.call('GET', '/api/equipment')).body.some((e) => e.name === item.name), 'another visitor sees none of it');
  report(!(await visitor().call('GET', '/api/equipment')).body.some((e) => e.name === item.name), 'neither does someone who is not logged in');

  // 20 visitors at once book the same slot: each has a sandbox of their own, so all succeed.
  const many = await Promise.all(Array.from({ length: 20 }, async () => {
    const v = visitor();
    await v.enter('student');
    return (await v.call('POST', '/api/bookings', booking(21, 'All at the same time'))).status;
  }));
  report(many.every((s) => s === 201), `20 visitors book the same slot at the same moment: ${many.filter((s) => s === 201).length} succeed`);

  // Visitors who leave while their request is running.
  const c = visitor();
  await c.enter('student');
  await Promise.all(Array.from({ length: 30 }, (_, i) => c.call('POST', '/api/bookings', booking(30 + i, 'Left before the answer'), AbortSignal.timeout(1 + i)).catch(() => {})));
  await new Promise((r) => setTimeout(r, 1000));
  report((await visitor().call('GET', '/api/equipment')).status === 200, '30 requests dropped half-way: the app still answers');

  // The seeded password accounts are held to the same rule.
  const p = visitor();
  if ((await p.call('POST', '/api/login', { email: 'student@lablink.test', password: process.env.SEED_STUDENT_PASSWORD })).status !== 200) throw new Error('password login failed');
  report((await p.call('POST', '/api/bookings', booking(22, 'With a password'))).status === 201, 'a login with a password gets a sandbox too');

  await a.call('POST', '/api/logout');
  const kept = (await db.query("SELECT count(*)::int AS n FROM sessions WHERE sess::text LIKE '%Booked by visitor A%'")).rows[0].n;
  report(kept === 0, 'logging out erases the visitor\'s changes everywhere');
  await a.enter('student');
  report((await a.call('GET', '/api/bookings/mine')).body.length === 4, 'and the next login starts from the beginning');

  report((await real()) === before, 'the real equipment, bookings and id counters are exactly as before');
  const open = (await db.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state LIKE 'idle in transaction%'")).rows[0].n;
  report(open === 0, 'no transaction is left open');

  await db.end();
  console.log(`\n${failures ? `FAILED: ${failures}` : 'RESULT: nothing a visitor did was saved'}`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error(err.message); process.exit(2); });
