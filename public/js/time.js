// Dates and free slots. No DOM here, so tests/time.test.js can run it in Node.
export const HOUR = 3600e3;
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());

// "2026-12-25" in local time, for links and back.
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function parseDay(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  const d = m && new Date(+m[1], m[2] - 1, +m[3]);
  return d && dayKey(d) === key ? d : null;
}

// "Fri 25 Dec". The year is added only when the date is more than half a year away.
export const formatDay = (d) => day.format(d).replace(',', '') + (Math.abs(d - new Date()) > 183 * 24 * HOUR ? ` ${d.getFullYear()}` : '');

// "Fri 25 Dec, 10:00 to 14:00", or both days when it runs overnight.
export function formatRange(start, end) {
  const [a, b] = [new Date(start), new Date(end)];
  return dayKey(a) === dayKey(b)
    ? `${formatDay(a)}, ${time.format(a)} to ${time.format(b)}`
    : `${formatDay(a)} ${time.format(a)} to ${formatDay(b)} ${time.format(b)}`;
}

// "3 h", "2 days"
export function formatLength(ms) {
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (ms >= 48 * HOUR) return plural(Math.floor(ms / (24 * HOUR)), 'day');
  if (ms >= 10 * HOUR) return `${Math.round(ms / HOUR)} h`;
  if (ms >= HOUR) return `${Math.round((ms / HOUR) * 10) / 10} h`;
  return `${Math.max(1, Math.round(ms / 60e3))} min`;
}

// The booking that overlaps [start, end), by the same rule as the server. Touching ends do not overlap.
export const clashWith = (bookings, start, end) =>
  bookings.find((b) => new Date(b.start_time) < end && new Date(b.end_time) > start) || null;

// The first moment from `start` on where `length` ms fit between the bookings.
export function nextFree(bookings, start, length) {
  let t = new Date(start);
  for (const b of [...bookings].sort((x, y) => new Date(x.start_time) - new Date(y.start_time))) {
    if (clashWith([b], t, new Date(+t + length))) t = new Date(b.end_time);
  }
  return t;
}

// "Until Fri 10:00" (free), "Back Thu 17:00" (booked): what the bookings of the coming week say about right now.
const soon = new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
export function rightNow(status, bookings, now = new Date()) {
  const say = (d) => soon.format(d).replace(',', '');
  if (status === 'booked') {
    const back = nextFree(bookings, now, 1);
    return back > now ? `Back ${say(back)}` : '';
  }
  if (status === 'overdue') return 'Not back yet';
  if (status !== 'available') return '';
  if (clashWith(bookings, now, new Date(+now + 1))) return 'Requested for now';
  const next = bookings.map((b) => new Date(b.start_time)).filter((d) => d > now).sort((a, b) => a - b)[0];
  return next ? `Until ${say(next)}` : 'All week';
}

// An approved booking whose time is over, but which staff have not marked as returned.
export const isOverdue = (b, now = new Date()) => b.status === 'Approved' && new Date(b.end_time) <= now;

// Where a booking sits in a stretch of time, in percent. Null if it is outside.
export function barPosition(b, from, to) {
  const [s, e] = [Math.max(new Date(b.start_time), from), Math.min(new Date(b.end_time), to)];
  return e > s ? { left: ((s - from) / (to - from)) * 100, width: ((e - s) / (to - from)) * 100 } : null;
}

// A calendar file (.ics) for one booking.
export function calendarFile(b, now = new Date()) {
  const utc = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const text = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const fold = (line) => [...line].reduce((out, ch, i) => out + (i && i % 36 === 0 ? '\r\n ' : '') + ch, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LabLink//Bookings//EN', 'BEGIN:VEVENT',
    `UID:booking-${b.id}@lablink`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(b.start_time)}`, `DTEND:${utc(b.end_time)}`,
    `SUMMARY:${text(b.equipment_name)}`, `LOCATION:${text(b.lab_location)}`, `DESCRIPTION:${text(b.purpose)}`,
    'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
