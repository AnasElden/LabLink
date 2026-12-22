// Demo mode (server/demo.js): one-click logins, and what keeps them away from a real lab.
// Runs on pg-mem, which has no temporary tables. The sandbox itself: tests/pg/sandbox-check.js
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const session = require('express-session');
const { Client } = require('pg');

const db = require('../server/db');
const { createApp } = require('../server/app');
const { useMemoryDatabase } = require('./mem-db');

process.env.SEED_STUDENT_PASSWORD = 'test-student-pass';
process.env.SEED_STAFF_PASSWORD = 'test-staff-pass';

let server;
async function start(enabled, sessionStore) {
  await useMemoryDatabase();
  server = createApp({ sessionSecret: 'test-secret', sessionStore, demo: { enabled } }).listen(0);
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

test('Demo: off by default, and then the app works as usual', async () => {
  await start(undefined);
  const call = visitor();
  assert.deepEqual((await call('GET', '/api/demo')).body, { enabled: false });
  const login = await call('POST', '/api/demo-login', { role: 'staff' });
  assert.equal(login.status, 404);
  assert.equal(login.body.error, 'No such API route.');
  assert.equal((await call('GET', '/api/me')).status, 401, 'nobody was logged in');
  assert.equal((await call('GET', '/api/equipment')).status, 200);
});

test('Demo: one click logs in as the right role, with a new session id and no password hash', async () => {
  await start(true);
  assert.deepEqual((await visitor()('GET', '/api/demo')).body, { enabled: true });
  const call = visitor();
  const student = await call('POST', '/api/demo-login', { role: 'student' });
  assert.deepEqual(student.body, { id: student.body.id, name: 'Sample Student', email: 'student@lablink.test', role: 'student', demo: true });
  const staff = await call('POST', '/api/demo-login', { role: 'staff' });
  assert.equal(staff.body.role, 'staff');
  assert.notEqual(staff.cookie, student.cookie, 'switching role starts a new session');
  assert.equal((await call('GET', '/api/me')).body.role, 'staff');
});

test('Demo: any other role is 400, and a form post from another site is 415', async () => {
  await start(true);
  const call = visitor();
  for (const role of ['admin', '', null, 'constructor', ['staff']]) {
    assert.equal((await call('POST', '/api/demo-login', { role })).status, 400, `role ${JSON.stringify(role)}`);
  }
  assert.equal((await call('POST', '/api/demo-login', { role: 'staff' }, 'text/plain')).status, 415);
  assert.equal((await call('GET', '/api/me')).status, 401);
});

test('Demo: a one-click staff login stops working when demo mode is switched off', async () => {
  const store = new session.MemoryStore();
  await start(true, store);
  const call = visitor();
  assert.equal((await call('POST', '/api/demo-login', { role: 'staff' })).status, 200);
  server.close();
  await start(false, store); // the same sessions, now on the real lab
  assert.equal((await call('GET', '/api/me')).status, 401);
  assert.equal((await call('GET', '/api/bookings')).status, 401);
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
