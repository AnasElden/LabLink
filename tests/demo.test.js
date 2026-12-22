// Demo mode (server/demo.js): one-click logins, and data that puts itself back.
// Runs on pg-mem with a clock the tests can move. Real PostgreSQL: tests/pg/demo-reset-check.js
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const db = require('../server/db');
const { createApp } = require('../server/app');
const { needsReset } = require('../server/demo');
const { prepareDemo } = require('../db/demo-data');
const { useMemoryDatabase } = require('./mem-db');

process.env.SEED_STUDENT_PASSWORD = 'test-student-pass';
process.env.SEED_STAFF_PASSWORD = 'test-staff-pass';

const MINUTE = 60e3;
let server;
let time;
const wait = (minutes) => { time = new Date(time.getTime() + minutes * MINUTE); };

async function start({ enabled = true, marked = true } = {}) {
  await useMemoryDatabase();
  time = new Date();
  if (marked) await prepareDemo(db, time);
  server = createApp({ sessionSecret: 'test-secret', demo: { enabled, now: () => time } }).listen(0);
}
afterEach(() => { if (server) server.close(); server = null; });

// Tiny client that keeps the session cookie like a browser does.
function visitor() {
  let cookie = '';
  return async function call(method, url, body, type = 'application/json') {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method,
      headers: { ...(body !== undefined && { 'Content-Type': type }), ...(cookie && { Cookie: cookie }) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, cookie };
  };
}

async function enter(role) {
  const call = visitor();
  assert.equal((await call('POST', '/api/demo-login', { role })).status, 200, `one-click login as ${role}`);
  return call;
}

const catalog = async () => (await db.query('SELECT * FROM equipment ORDER BY id')).rows;
const bookings = async () => (await db.query('SELECT equipment_id, student_id, purpose, status, reject_reason FROM bookings ORDER BY id')).rows;
const hours = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const newBooking = { equipment_id: 6, start_time: hours(48), end_time: hours(50), purpose: 'Booked by a demo visitor' };

test('Demo: off unless it is switched on AND the database is marked as a demo', async () => {
  for (const setup of [{ enabled: false, marked: true }, { enabled: true, marked: false }]) {
    await start(setup);
    const call = visitor();
    assert.deepEqual((await call('GET', '/api/demo')).body, { enabled: false }, JSON.stringify(setup));
    const login = await call('POST', '/api/demo-login', { role: 'staff' });
    assert.equal(login.status, 404);
    assert.equal(login.body.error, 'No such API route.');
    assert.equal((await call('GET', '/api/me')).status, 401, 'nobody was logged in');
    assert.equal((await call('GET', '/api/equipment')).status, 200, 'the app itself works as usual');
    server.close();
  }
});

test('Demo: one click logs in as the right role, with a new session id and no password hash', async () => {
  await start();
  assert.deepEqual((await visitor()('GET', '/api/demo')).body, { enabled: true, resetMinutes: 30 });
  const call = visitor();
  const student = await call('POST', '/api/demo-login', { role: 'student' });
  assert.deepEqual(student.body, { id: student.body.id, name: 'Sample Student', email: 'student@lablink.test', role: 'student' });
  assert.equal((await call('GET', '/api/bookings')).status, 403, 'a demo student still cannot see all requests');
  const staff = await call('POST', '/api/demo-login', { role: 'staff' });
  assert.equal(staff.body.role, 'staff');
  assert.notEqual(staff.cookie, student.cookie, 'switching role starts a new session');
  assert.equal((await call('GET', '/api/bookings')).status, 200);
});

test('Demo: any other role is 400, and a form post from another site is 415', async () => {
  await start();
  const call = visitor();
  for (const role of ['admin', '', null, 'constructor', ['staff']]) {
    assert.equal((await call('POST', '/api/demo-login', { role })).status, 400, `role ${JSON.stringify(role)}`);
  }
  assert.equal((await call('POST', '/api/demo-login', { role: 'staff' }, 'text/plain')).status, 415);
  assert.equal((await call('GET', '/api/me')).status, 401);
});

test('Demo: a database that already has bookings is refused, and its bookings are kept', async () => {
  await start({ marked: false });
  await db.query(
    `INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose) VALUES (1, 1, $1, $2, 'A real booking')`,
    [new Date(hours(24)), new Date(hours(26))]);
  await assert.rejects(prepareDemo(db), /already has 1 booking/);
  assert.equal((await bookings()).length, 1);
  assert.deepEqual((await visitor()('GET', '/api/demo')).body, { enabled: false });
});

test('Demo: with DEMO_DATABASE only the database name changes, and only in demo mode', () => {
  const names = ['DATABASE_URL', 'DEMO_MODE', 'DEMO_DATABASE'];
  const saved = names.map((name) => process.env[name]);
  const set = (values) => names.forEach((name, i) => {
    if (values[i] === undefined) delete process.env[name]; else process.env[name] = values[i];
  });
  const connection = (demoMode, demoDatabase) => {
    set(['postgresql://lab:p%40s^s%2F1@db.example.test:5433/lablink?sslmode=verify-full', demoMode, demoDatabase]);
    const { user, password, host, port, ssl, database } = new Client({ connectionString: db.databaseUrl() });
    return { user, password, host, port, ssl, database };
  };
  try {
    const lab = connection();
    assert.deepEqual([lab.password, lab.host, lab.port, lab.database], ['p@s^s/1', 'db.example.test', 5433, 'lablink']);
    assert.deepEqual(connection(undefined, 'lablink_public_demo'), lab, 'demo mode off');
    assert.deepEqual(connection('false', 'lablink_public_demo'), lab, 'demo mode "false"');
    assert.deepEqual(connection('true'), lab, 'no database of its own');
    assert.deepEqual(connection('true', ''), lab, 'an empty name');
    assert.deepEqual(connection('true', 'lablink_public_demo'), { ...lab, database: 'lablink_public_demo' });
  } finally {
    set(saved);
  }
});

test('Demo: after 30 quiet minutes the data is back exactly, and visitors stay logged in', async () => {
  await start();
  const before = { catalog: await catalog(), bookings: await bookings() };
  assert.equal(before.bookings.length, 8);

  // Change something in every way a visitor can.
  const student = await enter('student');
  const staff = await enter('staff');
  assert.equal((await student('POST', '/api/bookings', newBooking)).status, 201);
  const pending = (await staff('GET', '/api/bookings?status=Pending')).body[0];
  assert.equal((await staff('PATCH', `/api/bookings/${pending.id}/status`, { status: 'Approved' })).status, 200);
  const item = { name: 'Left by a visitor', category: 'sensors', lab_location: 'Lab B101' };
  const added = await staff('POST', '/api/equipment', item);
  assert.equal(added.status, 201);
  assert.equal((await staff('PUT', '/api/equipment/1', item)).status, 200);
  assert.equal((await staff('DELETE', '/api/equipment/4')).status, 204);

  wait(30);
  await visitor()('GET', '/api/equipment');
  assert.equal((await bookings()).length, 9, 'exactly 30 minutes is still too early');

  wait(1);
  const seen = (await visitor()('GET', '/api/equipment')).body; // the next visitor triggers the reset
  assert.equal(seen.length, 8);
  assert.equal(seen.some((e) => e.name === 'Left by a visitor'), false);
  assert.deepEqual({ catalog: await catalog(), bookings: await bookings() }, before);

  assert.equal((await student('GET', '/api/bookings/mine')).status, 200, 'still logged in');
  const again = await staff('POST', '/api/equipment', item);
  assert.ok(again.body.id > added.body.id, 'ids are never reused, so an old link cannot open a new item');
});

test('Demo: no reset while someone is using it', async () => {
  await start();
  const student = await enter('student');
  assert.equal((await student('POST', '/api/bookings', newBooking)).status, 201);
  for (let i = 0; i < 5; i++) {
    wait(29);
    assert.equal((await student('GET', '/api/bookings/mine')).body[0].purpose, newBooking.purpose, `after ${(i + 1) * 29} minutes`);
  }
});

test('Demo: resets once a day even if nobody used it, so the sample dates stay current', async () => {
  await start();
  const firstStart = async () => (await db.query('SELECT start_time FROM bookings ORDER BY id LIMIT 1')).rows[0].start_time;
  const day1 = await firstStart();
  wait(23 * 60);
  await visitor()('GET', '/api/equipment');
  assert.equal(+(await firstStart()), +day1, 'not yet');
  wait(61);
  await visitor()('GET', '/api/equipment');
  assert.ok((await firstStart()) - day1 >= 23 * 60 * MINUTE, 'the sample bookings moved with the calendar');
});

test('needsReset: the limits themselves are still allowed', () => {
  const at = (minutes) => new Date(minutes * MINUTE);
  const state = (resetAt, usedAt) => ({ reset_at: at(resetAt), used_at: usedAt === null ? null : at(usedAt) });
  assert.equal(needsReset(state(0, null), at(60)), false, 'nothing to put back');
  assert.equal(needsReset(state(0, 10), at(40)), false, 'idle for exactly 30 minutes');
  assert.equal(needsReset(state(0, 10), new Date(+at(40) + 1)), true, '1 ms more');
  assert.equal(needsReset(state(0, null), at(24 * 60)), false, 'exactly a day old');
  assert.equal(needsReset(state(0, 24 * 60), new Date(+at(24 * 60) + 1)), true, 'older than a day, even while in use');
});
