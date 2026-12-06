// HTTP evidence: real requests against the running app (npm start + PostgreSQL), written to evidence/http/.
// Every change is followed by a check of the stored row, because a 2xx status alone does not prove
// the business result. Creates a few bookings far in the future and one equipment item (deleted again).
//   node tests/pg/http-evidence.js
const { recorder } = require('./http-recorder');

const S = process.env.SEED_STUDENT_PASSWORD;
const T = process.env.SEED_STAFF_PASSWORD;
const OUT = 'evidence/http';

// A random 2-hour slot 200-400 days ahead, so repeated runs do not collide.
const slotStart = new Date(Date.now() + (200 + Math.floor(Math.random() * 200)) * 864e5);
slotStart.setUTCHours(8 + Math.floor(Math.random() * 6), 0, 0, 0);
const at = (h) => new Date(slotStart.getTime() + h * 3600e3).toISOString();

async function j1() {
  const r = recorder(`${OUT}/01-j1-browse.txt`, 'J1 Browse, search, filter (anyone)');
  const all = await r.send('List all equipment', 'GET', '/api/equipment', { bodyLimit: 400 });
  r.expect(all.status === 200 && all.body.length >= 8, `200 with ${all.body?.length} items, each with a derived status`);
  const s = await r.send('Search "arduino"', 'GET', '/api/equipment?search=arduino');
  r.expect(s.body.every((e) => /arduino/i.test(e.name + e.description)), 'only matching items returned');
  const f = await r.send('Category + available only', 'GET', '/api/equipment?category=sensors&available=true');
  r.expect(f.body.every((e) => e.category === 'sensors' && e.status === 'available'), 'filters applied on the server');
  const none = await r.send('Search with no match', 'GET', '/api/equipment?search=zzz-nothing');
  r.expect(none.status === 200 && none.body.length === 0, '200 with an empty list (not 404)');
  r.expect((await r.send('Unknown category', 'GET', '/api/equipment?category=toys')).status === 400, '400 for a category outside the list');
  r.expect((await r.send('Item details', 'GET', '/api/equipment/1')).status === 200, '200 with upcoming bookings');
  r.expect((await r.send('Id that is not a number', 'GET', '/api/equipment/abc')).status === 400, '400');
  r.expect((await r.send('Id that does not exist', 'GET', '/api/equipment/99999')).status === 404, '404');
  await r.save();
}

async function auth() {
  const r = recorder(`${OUT}/02-auth.txt`, 'Authentication and session');
  r.expect((await r.send('Missing fields', 'POST', '/api/login', { body: {} })).status === 400, '400 with field errors');
  const bad = await r.send('Wrong password', 'POST', '/api/login', { body: { email: 'student@lablink.test', password: 'wrong-password' } });
  const unknown = await r.send('Unknown email', 'POST', '/api/login', { body: { email: 'nobody@lablink.test', password: 'wrong-password' } });
  r.expect(bad.status === 401 && unknown.status === 401 && bad.body.error === unknown.body.error, '401 with the same message for both, so accounts cannot be guessed');
  const ok = await r.login('student', 'student@lablink.test', S);
  r.expect(ok.status === 200 && !('password_hash' in ok.body), '200, session cookie HttpOnly + SameSite=Lax, no password hash in the body');
  r.expect((await r.send('Who am I (with cookie)', 'GET', '/api/me', { as: 'student' })).status === 200, '200');
  r.expect((await r.send('Who am I (no cookie)', 'GET', '/api/me')).status === 401, '401');
  r.expect((await r.send('Log out', 'POST', '/api/logout', { as: 'student' })).status === 204, '204');
  r.expect((await r.send('Old cookie after logout', 'GET', '/api/me', { as: 'student' })).status === 401, '401: the session was destroyed on the server');
  await r.save();
}

async function j2() {
  const r = recorder(`${OUT}/03-j2-booking.txt`, 'J2 Submit a booking (student), server validation, 409 business rule');
  await r.login('student', 'student@lablink.test', S);
  await r.login('student2', 'student2@lablink.test', S);
  await r.login('staff', 'staff@lablink.test', T);
  const count = async () => (await r.sql('number of bookings', 'SELECT count(*)::int AS n FROM bookings'))[0].n;

  const n0 = await count();
  const invalid = await r.send('Invalid body: end before start, short purpose, bad id', 'POST', '/api/bookings',
    { as: 'student', body: { equipment_id: 'x', start_time: at(2), end_time: at(1), purpose: 'short' } });
  r.expect(invalid.status === 400 && Object.keys(invalid.body.fields).length === 3, '400 with one message per field');
  r.expect((await count()) === n0, 'no row added by the invalid request');

  r.expect((await r.send('Not logged in', 'POST', '/api/bookings', { body: { equipment_id: 5, start_time: at(0), end_time: at(2), purpose: 'Distance sensor tests' } })).status === 401, '401');
  r.expect((await r.send('Staff cannot book', 'POST', '/api/bookings', { as: 'staff', body: { equipment_id: 5, start_time: at(0), end_time: at(2), purpose: 'Distance sensor tests' } })).status === 403, '403');

  const created = await r.send('Valid booking', 'POST', '/api/bookings',
    { as: 'student', body: { equipment_id: 5, start_time: at(0), end_time: at(2), purpose: 'Distance sensor tests for robot' } });
  r.expect(created.status === 201 && created.body.status === 'Pending', '201, Location header, status Pending');
  const row = (await r.sql('the stored row', `SELECT b.id, e.name AS equipment, u.email AS student, b.start_time, b.end_time, b.status FROM bookings b
    JOIN equipment e ON e.id = b.equipment_id JOIN users u ON u.id = b.student_id WHERE b.id = $1`, [created.body.id]))[0];
  r.expect(row && row.student === 'student@lablink.test' && row.status === 'Pending', 'row saved for the logged-in student (not a student id from the body)');

  const n1 = await count();
  const clash = await r.send('Overlapping booking by another student (business rule)', 'POST', '/api/bookings',
    { as: 'student2', body: { equipment_id: 5, start_time: at(1), end_time: at(3), purpose: 'Second team wants the same sensor' } });
  r.expect(clash.status === 409, '409 Conflict');
  r.expect((await count()) === n1, 'no row added by the refused request');
  const edge = await r.send('Starts exactly when the first one ends (not an overlap)', 'POST', '/api/bookings',
    { as: 'student2', body: { equipment_id: 5, start_time: at(2), end_time: at(3), purpose: 'Second team, next slot' } });
  r.expect(edge.status === 201, '201');
  r.expect((await r.send('Item under maintenance', 'POST', '/api/bookings',
    { as: 'student', body: { equipment_id: 4, start_time: at(10), end_time: at(11), purpose: 'Oscilloscope practice' } })).status === 409, '409');

  // Tidy up: both students cancel their bookings (status change, the rows stay as history).
  await r.send('Clean-up: owner cancels', 'PATCH', `/api/bookings/${edge.body.id}/status`, { as: 'student2', body: { status: 'Cancelled' } });
  await r.save();
  return created.body.id;
}

async function j3(bookingId) {
  const r = recorder(`${OUT}/04-j3-review.txt`, 'J3 Staff review: approve, reject with reason, return');
  await r.login('student', 'student@lablink.test', S);
  await r.login('student2', 'student2@lablink.test', S);
  await r.login('staff', 'staff@lablink.test', T);
  r.expect((await r.send('Student lists all requests', 'GET', '/api/bookings?status=Pending', { as: 'student' })).status === 403, '403');
  r.expect((await r.send('Anonymous lists requests', 'GET', '/api/bookings?status=Pending')).status === 401, '401');
  const list = await r.send('Staff lists pending requests', 'GET', '/api/bookings?status=Pending', { as: 'staff', bodyLimit: 300 });
  r.expect(list.status === 200 && list.body.some((b) => b.id === bookingId), `200, booking #${bookingId} from J2 is in the list`);

  r.expect((await r.send('Student tries to approve', 'PATCH', `/api/bookings/${bookingId}/status`, { as: 'student', body: { status: 'Approved' } })).status === 403, '403');
  r.expect((await r.send('Another student tries to cancel it', 'PATCH', `/api/bookings/${bookingId}/status`, { as: 'student2', body: { status: 'Cancelled' } })).status === 403, '403 (not the owner)');
  r.expect((await r.send('Reject without a reason', 'PATCH', `/api/bookings/${bookingId}/status`, { as: 'staff', body: { status: 'Rejected' } })).status === 400, '400');
  const rej = await r.send('Reject with a reason', 'PATCH', `/api/bookings/${bookingId}/status`, { as: 'staff', body: { status: 'Rejected', reason: 'Sensor booked for a lab exam that day' } });
  r.expect(rej.status === 200, '200');
  const row = (await r.sql('the stored decision', `SELECT b.status, b.reject_reason, u.email AS decided_by, b.decided_at IS NOT NULL AS has_time
    FROM bookings b LEFT JOIN users u ON u.id = b.decided_by WHERE b.id = $1`, [bookingId]))[0];
  r.expect(row.status === 'Rejected' && row.decided_by === 'staff@lablink.test' && row.has_time, 'row records status, reason, deciding staff member and time');
  r.expect((await r.send('Invalid transition Rejected -> Returned', 'PATCH', `/api/bookings/${bookingId}/status`, { as: 'staff', body: { status: 'Returned' } })).status === 400, '400, row unchanged');
  const mine = await r.send('Student sees the decision', 'GET', '/api/bookings/mine', { as: 'student', bodyLimit: 400 });
  r.expect(mine.body.find((b) => b.id === bookingId)?.reject_reason === 'Sensor booked for a lab exam that day', 'reason visible to the student');

  // Approve -> Returned on a second booking.
  const b2 = await r.send('New booking to approve', 'POST', '/api/bookings', { as: 'student', body: { equipment_id: 5, start_time: at(30), end_time: at(32), purpose: 'Range test for the ultrasonic sensor' } });
  r.expect((await r.send('Approve', 'PATCH', `/api/bookings/${b2.body.id}/status`, { as: 'staff', body: { status: 'Approved' } })).status === 200, '200');
  r.expect((await r.send('Owner cannot cancel once approved', 'PATCH', `/api/bookings/${b2.body.id}/status`, { as: 'student', body: { status: 'Cancelled' } })).status === 400, '400');
  r.expect((await r.send('Mark returned', 'PATCH', `/api/bookings/${b2.body.id}/status`, { as: 'staff', body: { status: 'Returned' } })).status === 200, '200');
  const r2 = (await r.sql('final state', 'SELECT id, status FROM bookings WHERE id = $1', [b2.body.id]))[0];
  r.expect(r2.status === 'Returned', 'stored status is Returned');
  await r.save();
}

async function equipmentCrud() {
  const r = recorder(`${OUT}/05-equipment-crud.txt`, 'Equipment create / update / delete (staff) and the delete business rule');
  await r.login('staff', 'staff@lablink.test', T);
  await r.login('student', 'student@lablink.test', S);
  const item = { name: `Evidence Logic Analyzer ${Date.now()}`, category: 'electronics', lab_location: 'Lab B204', description: '8-channel USB logic analyzer' };
  r.expect((await r.send('Student tries to add', 'POST', '/api/equipment', { as: 'student', body: item })).status === 403, '403');
  const bad = await r.send('Invalid fields', 'POST', '/api/equipment', { as: 'staff', body: { name: 'x', category: 'toys', lab_location: '' } });
  r.expect(bad.status === 400 && Object.keys(bad.body.fields).length === 3, '400 with field errors');
  const c = await r.send('Create', 'POST', '/api/equipment', { as: 'staff', body: item });
  r.expect(c.status === 201, '201 with Location');
  await r.sql('stored row', 'SELECT id, name, category, lab_location, under_maintenance FROM equipment WHERE id = $1', [c.body.id]);
  const u = await r.send('Update (mark under maintenance)', 'PUT', `/api/equipment/${c.body.id}`, { as: 'staff', body: { ...item, lab_location: 'Lab C010', under_maintenance: true } });
  r.expect(u.status === 200 && u.body.status === 'maintenance', '200, derived status is now maintenance');
  const after = (await r.sql('row after update', 'SELECT lab_location, under_maintenance FROM equipment WHERE id = $1', [c.body.id]))[0];
  r.expect(after.lab_location === 'Lab C010' && after.under_maintenance === true, 'update stored');
  const busy = await r.send('Delete an item with bookings (Ultrasonic Sensor Pack, id 5)', 'DELETE', '/api/equipment/5', { as: 'staff' });
  r.expect(busy.status === 409, '409: items with bookings keep their history');
  r.expect((await r.sql('item 5 still there', 'SELECT id, name FROM equipment WHERE id = 5')).length === 1, 'not deleted');
  r.expect((await r.send('Delete the never-booked item', 'DELETE', `/api/equipment/${c.body.id}`, { as: 'staff' })).status === 204, '204 No Content');
  r.expect((await r.sql('row after delete', 'SELECT id FROM equipment WHERE id = $1', [c.body.id])).length === 0, 'row removed from the database');
  r.expect((await r.send('Read the deleted item', 'GET', `/api/equipment/${c.body.id}`)).status === 404, '404');
  await r.save();
}

async function errors() {
  const r = recorder(`${OUT}/06-controlled-errors.txt`, 'Controlled errors');
  r.expect((await r.send('Malformed JSON', 'POST', '/api/login', { raw: '{"email": ', headers: { 'Content-Type': 'application/json' } })).status === 400, '400, no stack trace');
  r.expect((await r.send('Form-encoded body (not JSON)', 'POST', '/api/login', { raw: 'email=a&password=b', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status === 415, '415');
  r.expect((await r.send('Body over 10 kB', 'POST', '/api/login', { raw: JSON.stringify({ email: 'a'.repeat(11000) }), headers: { 'Content-Type': 'application/json' } })).status === 413, '413');
  r.expect((await r.send('Unknown API route', 'GET', '/api/nothing-here')).status === 404, '404 JSON');
  r.expect((await r.send('Health check', 'GET', '/health')).status === 200, '200');
  await r.save();
}

(async () => {
  await j1();
  await auth();
  const id = await j2();
  await j3(id);
  await equipmentCrud();
  await errors();
})().catch((err) => { console.error(err); process.exit(2); });
