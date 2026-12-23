// API tests: real Express app and SQL, run against pg-mem (an in-memory PostgreSQL emulator)
// so they work without a PostgreSQL install. Run: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../server/db');
const { createApp } = require('../server/app');
const { useMemoryDatabase } = require('./mem-db');

process.env.SEED_STUDENT_PASSWORD = 'test-student-pass';
process.env.SEED_STAFF_PASSWORD = 'test-staff-pass';

let server;
let base;

before(async () => {
  await useMemoryDatabase();
  server = createApp({ sessionSecret: 'test-secret' }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

// Tiny client that keeps the session cookie like a browser does.
function client() {
  let cookie = '';
  return async function call(method, url, body) {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

async function loggedIn(email, password) {
  const call = client();
  const r = await call('POST', '/api/login', { email, password });
  assert.equal(r.status, 200, `login ${email}`);
  return call;
}

const hours = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const validBody = (over = {}) => ({ equipment_id: 3, start_time: hours(24), end_time: hours(27), purpose: 'Measuring PWM signals', ...over });

// ---------- J1 ----------
test('J1: GET /api/equipment returns all items with derived status', async () => {
  const r = await client()('GET', '/api/equipment');
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 8);
  assert.equal(r.body.find((e) => e.name === 'Analog Oscilloscope').status, 'maintenance');
});

test('J1: search + category + available filter', async () => {
  const r = await client()('GET', '/api/equipment?search=oscilloscope&category=electronics&available=true');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.map((e) => e.name), ['Digital Oscilloscope']);
});

test('J1: no match returns 200 with empty array', async () => {
  const r = await client()('GET', '/api/equipment?search=zzzz');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, []);
});

test('J1: unknown category is 400, unknown id is 404, bad id is 400', async () => {
  const call = client();
  assert.equal((await call('GET', '/api/equipment?category=boats')).status, 400);
  assert.equal((await call('GET', '/api/equipment/999')).status, 404);
  assert.equal((await call('GET', '/api/equipment/abc')).status, 400);
});

// ---------- Auth ----------
test('Auth: wrong password is 401 with a generic message', async () => {
  const r = await client()('POST', '/api/login', { email: 'student@lablink.test', password: 'wrong' });
  assert.equal(r.status, 401);
  assert.equal(r.body.error, 'Email or password is incorrect.');
  assert.equal(r.body.password_hash, undefined);
});

test('Auth: login response never includes the password hash', async () => {
  const call = client();
  const r = await call('POST', '/api/login', { email: 'student@lablink.test', password: 'test-student-pass' });
  assert.equal(r.status, 200);
  assert.equal(r.body.role, 'student');
  assert.equal('password_hash' in r.body, false);
});

// ---------- J2 ----------
test('J2: not logged in is 401; staff creating a booking is 403', async () => {
  assert.equal((await client()('POST', '/api/bookings', validBody())).status, 401);
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  assert.equal((await staff('POST', '/api/bookings', validBody())).status, 403);
});

test('J2: invalid bodies are 400 with field errors and add no rows', async () => {
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const count = async () => (await db.query('SELECT count(*)::int AS n FROM bookings')).rows[0].n;
  const n0 = await count();

  const missing = await student('POST', '/api/bookings', { equipment_id: 3 });
  assert.equal(missing.status, 400);
  assert.ok(missing.body.fields.start_time && missing.body.fields.end_time && missing.body.fields.purpose);

  const backwards = await student('POST', '/api/bookings', validBody({ start_time: hours(30), end_time: hours(28) }));
  assert.equal(backwards.status, 400);
  assert.equal(backwards.body.fields.end_time, 'End must be after the start.');

  const past = await student('POST', '/api/bookings', validBody({ start_time: hours(-5), end_time: hours(2) }));
  assert.equal(past.body.fields.start_time, 'Start must be in the future.');

  const tooLong = await student('POST', '/api/bookings', validBody({ end_time: hours(24 + 8 * 24) }));
  assert.equal(tooLong.body.fields.end_time, 'A booking can be at most 7 days.');

  const shortPurpose = await student('POST', '/api/bookings', validBody({ purpose: 'short' }));
  assert.equal(shortPurpose.status, 400);

  const noItem = await student('POST', '/api/bookings', validBody({ equipment_id: 999 }));
  assert.equal(noItem.status, 400);

  assert.equal(await count(), n0, 'no booking rows were added');
});

test('J2: valid booking is 201 and stored as Pending for that student', async () => {
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const r = await student('POST', '/api/bookings', validBody());
  assert.equal(r.status, 201);
  assert.equal(r.body.status, 'Pending');
  const row = (await db.query('SELECT b.status, u.email FROM bookings b JOIN users u ON u.id = b.student_id WHERE b.id = $1', [r.body.id])).rows[0];
  assert.deepEqual(row, { status: 'Pending', email: 'student@lablink.test' });
});

test('J2 business rule: overlapping booking is 409 and adds no row', async () => {
  const other = await loggedIn('student2@lablink.test', 'test-student-pass');
  const before = (await db.query('SELECT count(*)::int AS n FROM bookings')).rows[0].n;
  const r = await other('POST', '/api/bookings', validBody({ start_time: hours(26), end_time: hours(30) }));
  assert.equal(r.status, 409);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM bookings')).rows[0].n, before);

  // touching edges is not an overlap: new booking starts exactly when the other ends
  const edge = await other('POST', '/api/bookings', validBody({ start_time: hours(27), end_time: hours(29) }));
  assert.equal(edge.status, 201);
});

test('J2: item under maintenance is 409', async () => {
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  assert.equal((await student('POST', '/api/bookings', validBody({ equipment_id: 4 }))).status, 409);
});

test('J2 business rule boundaries: partial, inside, enclosing overlap all 409; touching edges and other items 201', async () => {
  const s1 = await loggedIn('student@lablink.test', 'test-student-pass');
  const s2 = await loggedIn('student2@lablink.test', 'test-student-pass');
  // One fixed base time: hours() reads the clock on each call, which would shift the edges by a few ms.
  const t0 = Date.now();
  const at = (h) => new Date(t0 + h * 3600e3).toISOString();
  const slot = (eq, a, b) => validBody({ equipment_id: eq, start_time: at(a), end_time: at(b) });
  assert.equal((await s1('POST', '/api/bookings', slot(6, 48, 52))).status, 201); // existing booking A = [48h, 52h]

  for (const [a, b, what] of [[46, 49, 'overlaps the start'], [51, 54, 'overlaps the end'], [49, 50, 'inside'], [47, 53, 'encloses'], [48, 52, 'identical']]) {
    assert.equal((await s2('POST', '/api/bookings', slot(6, a, b))).status, 409, what);
  }
  assert.equal((await s2('POST', '/api/bookings', slot(6, 44, 48))).status, 201, 'ends exactly when A starts');
  assert.equal((await s2('POST', '/api/bookings', slot(1, 48, 52))).status, 201, 'same time, different item');
  assert.equal((await s1('POST', '/api/bookings', slot(6, 49, 50))).status, 409, 'own overlapping booking is also refused');
});

test('J2 business rule: only Pending/Approved block a slot; Rejected and Cancelled free it', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const s1 = await loggedIn('student@lablink.test', 'test-student-pass');
  const s2 = await loggedIn('student2@lablink.test', 'test-student-pass');
  const slot = validBody({ equipment_id: 2, start_time: hours(100), end_time: hours(102) });

  const a = (await s1('POST', '/api/bookings', slot)).body.id;
  await staff('PATCH', `/api/bookings/${a}/status`, { status: 'Approved' });
  const blocked = await s2('POST', '/api/bookings', slot);
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.error, /approved/);

  const slot2 = validBody({ equipment_id: 2, start_time: hours(110), end_time: hours(112) });
  const r = (await s1('POST', '/api/bookings', slot2)).body.id;
  await staff('PATCH', `/api/bookings/${r}/status`, { status: 'Rejected', reason: 'Item needed for an exam' });
  assert.equal((await s2('POST', '/api/bookings', slot2)).status, 201, 'rejected booking no longer blocks');

  const slot3 = validBody({ equipment_id: 2, start_time: hours(120), end_time: hours(122) });
  const c = (await s1('POST', '/api/bookings', slot3)).body.id;
  await s1('PATCH', `/api/bookings/${c}/status`, { status: 'Cancelled' });
  assert.equal((await s2('POST', '/api/bookings', slot3)).status, 201, 'cancelled booking no longer blocks');
});

// ---------- J3 ----------
test('J3: staff lists pending; student gets 403; anonymous gets 401', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const list = await staff('GET', '/api/bookings?status=Pending');
  assert.equal(list.status, 200);
  assert.ok(list.body.every((b) => b.status === 'Pending'));
  assert.equal((await student('GET', '/api/bookings?status=Pending')).status, 403);
  assert.equal((await client()('GET', '/api/bookings?status=Pending')).status, 401);
});

test('J3: approve then return; stored row records staff and time; invalid transition is 400', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const created = await student('POST', '/api/bookings', validBody({ equipment_id: 7 }));
  const id = created.body.id;

  assert.equal((await student('PATCH', `/api/bookings/${id}/status`, { status: 'Approved' })).status, 403);
  assert.equal((await client()('PATCH', `/api/bookings/${id}/status`, { status: 'Approved' })).status, 401);

  const approved = await staff('PATCH', `/api/bookings/${id}/status`, { status: 'Approved' });
  assert.equal(approved.status, 200);
  const row = (await db.query('SELECT status, decided_by, decided_at FROM bookings WHERE id = $1', [id])).rows[0];
  assert.equal(row.status, 'Approved');
  assert.ok(row.decided_by && row.decided_at);

  assert.equal((await student('PATCH', `/api/bookings/${id}/status`, { status: 'Cancelled' })).status, 400, 'cannot cancel once approved');
  assert.equal((await staff('PATCH', `/api/bookings/${id}/status`, { status: 'Returned' })).status, 200);
});

test('J3: reject needs a reason; Rejected -> Returned is 400', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const id = (await student('POST', '/api/bookings', validBody({ equipment_id: 8 }))).body.id;

  assert.equal((await staff('PATCH', `/api/bookings/${id}/status`, { status: 'Rejected' })).status, 400);
  const rej = await staff('PATCH', `/api/bookings/${id}/status`, { status: 'Rejected', reason: 'Laptop reserved for exams' });
  assert.equal(rej.status, 200);
  assert.equal(rej.body.reject_reason, 'Laptop reserved for exams');
  const bad = await staff('PATCH', `/api/bookings/${id}/status`, { status: 'Returned' });
  assert.equal(bad.status, 400);
  assert.equal((await db.query('SELECT status FROM bookings WHERE id = $1', [id])).rows[0].status, 'Rejected');
});

test('Student can cancel own pending booking but not someone else\'s', async () => {
  const s1 = await loggedIn('student@lablink.test', 'test-student-pass');
  const s2 = await loggedIn('student2@lablink.test', 'test-student-pass');
  const id = (await s1('POST', '/api/bookings', validBody({ equipment_id: 5 }))).body.id;
  assert.equal((await s2('PATCH', `/api/bookings/${id}/status`, { status: 'Cancelled' })).status, 403);
  assert.equal((await s1('PATCH', `/api/bookings/${id}/status`, { status: 'Cancelled' })).status, 200);
});

// ---------- Staff equipment management (create / update / delete) ----------
const newItem = (over = {}) => ({ name: 'Logic Analyzer', category: 'electronics', lab_location: 'Lab B204', description: '8-channel, USB', ...over });

test('Equipment CRUD: staff adds an item (201) and it is stored and listed', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const r = await staff('POST', '/api/equipment', newItem());
  assert.equal(r.status, 201);
  assert.equal(r.body.status, 'available');
  const row = (await db.query('SELECT name, category, lab_location, under_maintenance FROM equipment WHERE id = $1', [r.body.id])).rows[0];
  assert.deepEqual(row, { name: 'Logic Analyzer', category: 'electronics', lab_location: 'Lab B204', under_maintenance: false });
  const list = await client()('GET', '/api/equipment?search=logic');
  assert.ok(list.body.some((e) => e.id === r.body.id));
});

test('Equipment CRUD: anonymous 401, student 403, invalid fields 400 with no row added', async () => {
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const n0 = (await db.query('SELECT count(*)::int AS n FROM equipment')).rows[0].n;
  assert.equal((await client()('POST', '/api/equipment', newItem())).status, 401);
  assert.equal((await student('POST', '/api/equipment', newItem())).status, 403);
  const bad = await staff('POST', '/api/equipment', { name: 'x', category: 'toys', lab_location: '', description: 'y'.repeat(501), under_maintenance: 'yes' });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.body.fields).sort(), ['category', 'description', 'lab_location', 'name', 'under_maintenance']);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM equipment')).rows[0].n, n0);
});

test('Equipment CRUD: staff edits an item; setting maintenance shows in status; 404 for unknown id', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const id = (await staff('POST', '/api/equipment', newItem({ name: 'Bench Multimeter' }))).body.id;
  const r = await staff('PUT', `/api/equipment/${id}`, newItem({ name: 'Bench Multimeter (calibrated)', under_maintenance: true }));
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'maintenance');
  assert.equal((await db.query('SELECT name FROM equipment WHERE id = $1', [id])).rows[0].name, 'Bench Multimeter (calibrated)');
  assert.equal((await staff('PUT', '/api/equipment/99999', newItem())).status, 404);
  assert.equal((await staff('PUT', `/api/equipment/${id}`, { name: '' })).status, 400);
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  assert.equal((await student('PUT', `/api/equipment/${id}`, newItem())).status, 403);
});

test('Equipment delete business rule: never-booked item 204 and row gone; active booking 409; history only 409', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const exists = async (id) => (await db.query('SELECT count(*)::int AS n FROM equipment WHERE id = $1', [id])).rows[0].n === 1;

  const fresh = (await staff('POST', '/api/equipment', newItem({ name: 'Spare Breadboard' }))).body.id;
  assert.equal((await student('DELETE', `/api/equipment/${fresh}`)).status, 403);
  assert.equal((await client()('DELETE', `/api/equipment/${fresh}`)).status, 401);
  assert.equal((await staff('DELETE', `/api/equipment/${fresh}`)).status, 204);
  assert.equal(await exists(fresh), false, 'row deleted');
  assert.equal((await staff('DELETE', `/api/equipment/${fresh}`)).status, 404);
  assert.equal((await client()('GET', `/api/equipment/${fresh}`)).status, 404);

  const busy = (await staff('POST', '/api/equipment', newItem({ name: 'Booked Scope' }))).body.id;
  const b = (await student('POST', '/api/bookings', validBody({ equipment_id: busy, start_time: hours(500), end_time: hours(502) }))).body.id;
  const active = await staff('DELETE', `/api/equipment/${busy}`);
  assert.equal(active.status, 409);
  assert.match(active.body.error, /pending or approved/);
  assert.equal(await exists(busy), true);

  await student('PATCH', `/api/bookings/${b}/status`, { status: 'Cancelled' });
  const history = await staff('DELETE', `/api/equipment/${busy}`);
  assert.equal(history.status, 409);
  assert.match(history.body.error, /booking history/);
  assert.equal(await exists(busy), true, 'item with history is kept');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM bookings WHERE id = $1', [b])).rows[0].n, 1, 'booking record kept');

  assert.equal((await staff('DELETE', '/api/equipment/abc')).status, 400);
});

test('DELETE with a non-JSON body is 415; without a body it is allowed', async () => {
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  const id = (await staff('POST', '/api/equipment', newItem({ name: 'Throwaway Item' }))).body.id;
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'staff@lablink.test', password: 'test-staff-pass' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const form = await fetch(`${base}/api/equipment/${id}`, { method: 'DELETE', headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'x=1' });
  assert.equal(form.status, 415);
  const ok = await fetch(`${base}/api/equipment/${id}`, { method: 'DELETE', headers: { Cookie: cookie } });
  assert.equal(ok.status, 204);
});

// ---------- Controlled errors ----------
test('Malformed JSON is 400, non-JSON body is 415, unknown API route is 404', async () => {
  const bad = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(bad.status, 400);
  const form = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'email=a' });
  assert.equal(form.status, 415);
  assert.equal((await client()('GET', '/api/nothing')).status, 404);
});

// ---------- Security controls (see docs/security.md) ----------
test('Security: headers on every response; session cookie is HttpOnly and SameSite=Lax', async () => {
  for (const url of ['/landing.html', '/api/equipment', '/health']) {
    const res = await fetch(base + url);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', url);
    assert.equal(res.headers.get('x-frame-options'), 'DENY', url);
    assert.equal(res.headers.get('x-powered-by'), null, url);
  }
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'student@lablink.test', password: 'test-student-pass' }) });
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
});

test('Security: SQL injection in search and ids is treated as plain data', async () => {
  const call = client();
  const before = (await db.query('SELECT count(*)::int AS n FROM equipment')).rows[0].n;
  for (const q of ["' OR 1=1 --", "'; DROP TABLE equipment; --", '%', '_']) {
    const r = await call('GET', `/api/equipment?search=${encodeURIComponent(q)}`);
    assert.equal(r.status, 200, q);
    assert.equal(r.body.length, 0, `"${q}" matches nothing literally`);
  }
  assert.equal((await call('GET', `/api/equipment/${encodeURIComponent('1 OR 1=1')}`)).status, 400);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM equipment')).rows[0].n, before, 'table intact');
});

test('Security: HTML in a booking purpose is stored and returned as plain text (rendered with textContent)', async () => {
  const s1 = await loggedIn('student@lablink.test', 'test-student-pass');
  const payload = '<img src=x onerror="alert(1)"> needs scope';
  const r = await s1('POST', '/api/bookings', validBody({ equipment_id: 1, start_time: hours(300), end_time: hours(301), purpose: payload }));
  assert.equal(r.status, 201);
  assert.equal(r.body.purpose, payload, 'not altered or executed by the server');
  // The browser side (shown as text, no script runs) is checked in tests/browser/regression.js.
});

test('Security: passwords are stored only as bcrypt hashes', async () => {
  const { rows } = await db.query('SELECT password_hash FROM users');
  assert.ok(rows.length >= 3);
  for (const r of rows) {
    assert.match(r.password_hash, /^\$2[aby]\$1[0-9]\$/);
    assert.ok(!r.password_hash.includes('test-student-pass') && !r.password_hash.includes('test-staff-pass'));
  }
});

test('Security: logout ends the session on the server', async () => {
  const s1 = await loggedIn('student@lablink.test', 'test-student-pass');
  assert.equal((await s1('GET', '/api/me')).status, 200);
  assert.equal((await s1('POST', '/api/logout')).status, 204);
  assert.equal((await s1('GET', '/api/bookings/mine')).status, 401);
});

// Keep this test last: it locks student2 out for the rest of this test run.
test('Security: 5 wrong passwords lock that email for this client (429), even with the right password', async () => {
  const call = client();
  for (let i = 1; i <= 5; i++) {
    assert.equal((await call('POST', '/api/login', { email: 'student2@lablink.test', password: `guess-${i}` })).status, 401, `attempt ${i}`);
  }
  const locked = await call('POST', '/api/login', { email: 'student2@lablink.test', password: 'test-student-pass' });
  assert.equal(locked.status, 429);
  assert.match(locked.body.error, /Too many failed attempts/);
  // other accounts are not affected
  assert.equal((await call('POST', '/api/login', { email: 'student@lablink.test', password: 'test-student-pass' })).status, 200);
});

test('Schedule: shows when items are taken and which bookings are mine, never by whom', async () => {
  const student = await loggedIn('student@lablink.test', 'test-student-pass');
  const made = await student('POST', '/api/bookings', validBody({ equipment_id: 8, start_time: hours(24 * 40), end_time: hours(24 * 40 + 2) }));
  assert.equal(made.status, 201);
  const url = `/api/equipment/schedule?from=${hours(24 * 39)}&days=7`;
  const find = (r) => r.body.find((b) => b.equipment_id === 8);
  assert.equal(find(await student('GET', url)).mine, true);
  const seen = find(await client()('GET', url));
  assert.deepEqual(Object.keys(seen).sort(), ['end_time', 'equipment_id', 'mine', 'start_time', 'status']);
  assert.equal(seen.mine, false);
  assert.equal(find(await client()('GET', `/api/equipment/schedule?from=${hours(24 * 41)}&days=7`)), undefined, 'outside the week');
  await student('PATCH', `/api/bookings/${made.body.id}/status`, { status: 'Cancelled' });
  assert.equal(find(await client()('GET', url)), undefined, 'cancelled frees the slot');
});

test('Schedule: bad dates and lengths are 400', async () => {
  const call = client();
  for (const q of ['', '?from=tomorrow', '?from=1999-01-01', `?from=${hours(0)}&days=0`, `?from=${hours(0)}&days=32`, `?from=${hours(0)}&days=1.5`, '?from=a&from=b']) {
    assert.equal((await call('GET', `/api/equipment/schedule${q}`)).status, 400, q);
  }
});

test('An item that was not returned in time is Overdue, not Available, until staff take it back', async () => {
  const status = async () => (await client()('GET', '/api/equipment/7')).body.status;
  const { rows } = await db.query("SELECT id FROM users WHERE email = 'student@lablink.test'");
  const late = await db.query(
    `INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose, status) VALUES (7, $1, $2, $3, 'Borrowed and kept', 'Approved') RETURNING id`,
    [rows[0].id, hours(-30), hours(-5)]);
  assert.equal(await status(), 'overdue');
  assert.ok(!(await client()('GET', '/api/equipment?available=true')).body.some((e) => e.id === 7));
  const staff = await loggedIn('staff@lablink.test', 'test-staff-pass');
  assert.equal((await staff('PATCH', `/api/bookings/${late.rows[0].id}/status`, { status: 'Returned' })).status, 200);
  assert.equal(await status(), 'available');
});
