// The week board: one row per item, with a bar for every time it is taken. Used by the catalog and the landing page.
import { categoryArt } from './art.js';
import { addDays, barPosition, dayKey, formatDay, formatRange, rightNow, startOfDay } from './time.js';
import { assetTag, badge, capitalize, el } from './ui.js';

const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' });
const DAYS = [0, 1, 2, 3, 4, 5, 6];

// Column heads: "Wed 23", "Thu 24", ...
export function dayHeads(from) {
  const today = dayKey(new Date());
  return DAYS.map((n) => {
    const d = addDays(from, n);
    return el('li', { className: dayKey(d) === today ? 'today' : '', textContent: weekday.format(d) });
  });
}

export function bar(b, from, to) {
  const at = barPosition(b, from, to);
  if (!at) return null;
  const node = el('span', { className: `bar ${b.status.toLowerCase()}${b.mine ? ' mine' : ''}` });
  node.style.left = `${at.left}%`;
  node.style.width = `${at.width}%`;
  return node;
}

function week(item, bookings, from, canBook) {
  if (item.status === 'maintenance') return el('div', { className: 'week closed', textContent: 'Cannot be booked' });
  const to = addDays(from, 7);
  const now = new Date();
  const days = DAYS.map((n) => {
    const d = addDays(from, n);
    if (!canBook || d < startOfDay(now)) return el('span', { className: `day${d < startOfDay(now) ? ' past' : ''}` });
    // For the mouse. By keyboard, the item's name leads to the same form.
    return el('a', { className: 'day', href: `equipment.html?id=${item.id}&day=${dayKey(d)}`, tabIndex: -1, title: `Book on ${formatDay(d)}` });
  });
  const line = barPosition({ start_time: now, end_time: +now + 1 }, from, to);
  const mark = line && el('span', { className: 'now' });
  if (mark) mark.style.left = `${line.left}%`;
  return el('div', { className: 'week', ariaHidden: 'true' }, ...days, ...bookings.map((b) => bar(b, from, to)), mark);
}

// `bookings`: all bookings of this week, or null while they are still loading.
export function itemRow(item, bookings, from, canBook) {
  const own = (bookings || []).filter((b) => b.equipment_id === item.id);
  const spoken = own.map((b) => `${formatRange(b.start_time, b.end_time)} (${b.status.toLowerCase()})`).join('; ');
  return el('li', { className: 'item-row' },
    el('div', { className: 'art' }, categoryArt(item.category)),
    el('div', {},
      el('h2', {}, el('a', { href: `equipment.html?id=${item.id}`, textContent: item.name })),
      el('p', { className: 'where' }, assetTag(item.id), `${item.lab_location}, ${capitalize(item.category).toLowerCase()}`)),
    el('div', { className: 'state' }, badge(item.status), bookings && from <= new Date() ? el('small', { textContent: rightNow(item.status, own) }) : null),
    week(item, own, from, canBook),
    bookings && item.status !== 'maintenance'
      ? el('span', { className: 'visually-hidden', textContent: `This week: ${spoken || 'no bookings'}.` }) : null);
}
