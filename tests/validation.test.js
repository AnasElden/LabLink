// Unit tests for the server-side booking rules in server/validation.js (boundary values).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateBooking, canTransition, isPositiveInt } = require('../server/validation');

const NOW = new Date('2026-12-07T10:00:00Z');
const at = (h) => new Date(NOW.getTime() + h * 3600e3).toISOString();
const body = (over = {}) => ({ equipment_id: 1, start_time: at(1), end_time: at(3), purpose: 'Lab practice session', ...over });
const errs = (over) => validateBooking(body(over), NOW).errors;

test('valid body has no errors', () => {
  assert.deepEqual(errs({}), {});
});

test('start: exactly now is rejected, 1 ms later is accepted', () => {
  assert.ok(errs({ start_time: NOW.toISOString() }).start_time);
  assert.equal(errs({ start_time: new Date(NOW.getTime() + 1).toISOString() }).start_time, undefined);
});

test('end: equal to start is rejected', () => {
  assert.ok(errs({ start_time: at(2), end_time: at(2) }).end_time);
});

test('length: exactly 7 days is accepted, 7 days + 1 minute is rejected', () => {
  assert.equal(errs({ start_time: at(1), end_time: at(1 + 7 * 24) }).end_time, undefined);
  assert.ok(errs({ start_time: at(1), end_time: new Date(NOW.getTime() + (1 + 7 * 24) * 3600e3 + 60e3).toISOString() }).end_time);
});

test('purpose: 9 chars rejected, 10 and 300 accepted, 301 rejected, spaces are trimmed first', () => {
  assert.ok(errs({ purpose: 'x'.repeat(9) }).purpose);
  assert.equal(errs({ purpose: 'x'.repeat(10) }).purpose, undefined);
  assert.equal(errs({ purpose: 'x'.repeat(300) }).purpose, undefined);
  assert.ok(errs({ purpose: 'x'.repeat(301) }).purpose);
  assert.ok(errs({ purpose: `   ${'x'.repeat(9)}   ` }).purpose, '9 chars padded with spaces still too short');
});

test('wrong types and junk values give field errors, not exceptions', () => {
  for (const over of [{ start_time: 12345 }, { start_time: 'tomorrow-ish' }, { end_time: null }, { purpose: ['a'] }, { equipment_id: '1; DROP TABLE bookings' }, { equipment_id: -1 }, { equipment_id: 1.5 }]) {
    assert.ok(Object.keys(errs(over)).length > 0, JSON.stringify(over));
  }
  assert.ok(Object.keys(validateBooking(undefined, NOW).errors).length === 4);
});

test('equipment id range', () => {
  assert.equal(isPositiveInt('2147483647'), true);
  assert.equal(isPositiveInt('2147483648'), false);
  assert.equal(isPositiveInt('0'), false);
});

test('status transitions: only the allowed ones', () => {
  const all = ['Pending', 'Approved', 'Rejected', 'Returned', 'Cancelled'];
  const allowed = new Set(['Pending>Approved', 'Pending>Rejected', 'Pending>Cancelled', 'Approved>Returned']);
  for (const from of all) for (const to of all) {
    assert.equal(canTransition(from, to), allowed.has(`${from}>${to}`), `${from} -> ${to}`);
  }
});
