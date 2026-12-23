// Free slots, overdue and calendar files (public/js/time.js), without a browser.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');

let t;
before(async () => { t = await import('../public/js/time.js'); });

const at = (d, h, m = 0) => new Date(2027, 0, d, h, m);
const booked = (a, b, status = 'Approved') => ({ start_time: a.toISOString(), end_time: b.toISOString(), status });

test('Time: bookings that only touch do not clash, overlapping ones do', () => {
  const list = [booked(at(5, 10), at(5, 12))];
  assert.equal(t.clashWith(list, at(5, 12), at(5, 14)), null);
  assert.equal(t.clashWith(list, at(5, 8), at(5, 10)), null);
  assert.equal(t.clashWith(list, at(5, 11, 59), at(5, 14)), list[0]);
  assert.equal(t.clashWith(list, at(5, 9), at(5, 13)), list[0], 'around the whole booking');
});

test('Time: the next free slot skips gaps that are too short, in any order', () => {
  const list = [booked(at(5, 13), at(5, 15)), booked(at(5, 10), at(5, 12))];
  assert.deepEqual(t.nextFree(list, at(5, 11), 2 * t.HOUR), at(5, 15), '12:00 to 13:00 is only one hour');
  assert.deepEqual(t.nextFree(list, at(5, 11), t.HOUR), at(5, 12));
  assert.deepEqual(t.nextFree(list, at(5, 7), 2 * t.HOUR), at(5, 7), 'already free');
  assert.deepEqual(t.nextFree([], at(5, 7), t.HOUR), at(5, 7));
});

test('Time: only an approved booking past its end is overdue', () => {
  const now = at(6, 9);
  assert.equal(t.isOverdue(booked(at(5, 9), at(6, 9)), now), true);
  assert.equal(t.isOverdue(booked(at(5, 9), at(6, 10)), now), false);
  assert.equal(t.isOverdue(booked(at(4, 9), at(5, 9), 'Returned'), now), false);
  assert.equal(t.isOverdue(booked(at(4, 9), at(5, 9), 'Pending'), now), false);
});

test('Time: bars are cut off at the edges of the week', () => {
  const [from, to] = [at(4, 0), at(11, 0)];
  assert.deepEqual(t.barPosition(booked(at(4, 0), at(4, 12)), from, to), { left: 0, width: (12 / (7 * 24)) * 100 });
  assert.deepEqual(t.barPosition(booked(at(3, 0), at(12, 0)), from, to), { left: 0, width: 100 });
  assert.equal(t.barPosition(booked(at(11, 0), at(12, 0)), from, to), null);
});

test('Time: a day in a link is read as local time, and nonsense is refused', () => {
  assert.deepEqual(t.parseDay('2027-01-05'), at(5, 0));
  for (const bad of [null, '', '2027-02-31', '2027-1-5', 'today', '2027-01-05T10:00']) assert.equal(t.parseDay(bad), null, String(bad));
});

test('Time: the calendar file escapes text and keeps the exact times', () => {
  const file = t.calendarFile({ id: 7, ...booked(at(5, 10), at(5, 12)), equipment_name: 'Scope; 4 channels, 50 MHz', lab_location: 'Lab B204', purpose: 'Line one\nEND:VEVENT' });
  const lines = file.replace(/\r\n /g, '').split('\r\n');
  assert.ok(lines.includes(`DTSTART:${at(5, 10).toISOString().replace(/[-:]|\.\d{3}/g, '')}`));
  assert.ok(lines.includes('SUMMARY:Scope\\; 4 channels\\, 50 MHz'));
  assert.ok(lines.includes('DESCRIPTION:Line one\\nEND:VEVENT'), 'a purpose cannot end the event early');
  assert.ok(file.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
});

test('Time: the note next to the status says how long an item is free, or when it is back', () => {
  const now = at(5, 12);
  assert.equal(t.rightNow('available', [], now), 'All week');
  assert.equal(t.rightNow('available', [booked(at(8, 9), at(8, 10)), booked(at(7, 10), at(7, 12))], now), 'Until Thu 10:00');
  assert.equal(t.rightNow('available', [booked(at(5, 11), at(5, 13), 'Pending')], now), 'Requested for now');
  assert.equal(t.rightNow('booked', [booked(at(5, 9), at(6, 17)), booked(at(6, 17), at(6, 19))], now), 'Back Wed 19:00', 'bookings that follow each other count as one');
  assert.equal(t.rightNow('overdue', [], now), 'Not back yet');
  assert.equal(t.rightNow('maintenance', [], now), '');
});
