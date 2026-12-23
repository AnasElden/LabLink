// Equipment details + J2 booking form: event -> state -> derived data -> render
import { getEquipmentById, createBooking } from './api.js';
import { getUser, handleUnauthorized, renderUserBox } from './session.js';
import { assetTag, badge, capitalize, el, showAlert, showFieldErrors, toLocalInputValue } from './ui.js';
import { bar } from './board.js';
import { categoryArt } from './art.js';
import { floorMap } from './floor-map.js';
import { HOUR, addDays, clashWith, dayKey, formatDay, formatLength, formatRange, nextFree, parseDay, startOfDay } from './time.js';

const params = new URLSearchParams(location.search);
const id = params.get('id');

const state = {
  equipment: null,
  loadError: null,
  form: { start_time: '', end_time: '', purpose: '' },
  fieldErrors: {},
  submitting: false,
  result: null // { type, message }
};

const dom = {
  name: document.getElementById('eq-name'),
  tag: document.getElementById('eq-tag'),
  status: document.getElementById('eq-status'),
  place: document.getElementById('eq-place'),
  description: document.getElementById('eq-description'),
  availability: document.getElementById('availability'),
  calendar: document.getElementById('calendar'),
  calendarHint: document.getElementById('calendar-hint'),
  upcoming: document.getElementById('upcoming-list'),
  upcomingEmpty: document.getElementById('upcoming-empty'),
  form: document.getElementById('booking-form'),
  alert: document.getElementById('form-alert'),
  submit: document.querySelector('#booking-form button[type="submit"]'),
  quick: document.getElementById('quick'),
  slot: document.getElementById('slot-check'),
  purposeCount: document.getElementById('purpose-count'),
  loginNote: document.getElementById('login-note'),
  art: document.getElementById('eq-art'),
  map: document.getElementById('floor-map'),
  mapSvg: document.getElementById('map-svg'),
  mapCaption: document.getElementById('map-caption')
};

// ---- derived data
const bookings = () => (state.equipment ? state.equipment.upcoming : []);

// The chosen times, or null while they are missing or impossible.
function chosen() {
  const [start, end] = [new Date(state.form.start_time), new Date(state.form.end_time)];
  return end > start ? { start, end, length: end - start } : null;
}
const purposeLength = () => state.form.purpose.trim().length;

function clientErrors() {
  const f = state.form;
  const errors = {};
  if (!f.start_time) errors.start_time = 'Choose when you need it.';
  if (!f.end_time) errors.end_time = 'Choose when you bring it back.';
  else if (f.start_time && new Date(f.end_time) <= new Date(f.start_time)) errors.end_time = 'This must be after the start.';
  else if (f.start_time && new Date(f.end_time) - new Date(f.start_time) > 7 * 24 * HOUR) errors.end_time = 'A booking can be at most 7 days.';
  const n = purposeLength();
  if (n < 10 || n > 300) errors.purpose = 'Write 10 to 300 characters.';
  return errors;
}

// ---- render
function renderEquipment() {
  const eq = state.equipment;
  if (state.loadError) {
    dom.name.textContent = 'Equipment not found';
    dom.status.replaceWith(el('span', { id: 'eq-status' }));
    dom.form.hidden = true;
    dom.availability.hidden = true;
    showAlert(dom.alert, 'error', state.loadError);
    return;
  }
  if (!eq) return;
  document.title = `${eq.name} | LabLink`;
  dom.name.textContent = eq.name;
  const b = badge(eq.status);
  b.id = 'eq-status';
  dom.status.replaceWith(b);
  dom.status = b;
  dom.tag.replaceChildren(assetTag(eq.id));
  dom.place.textContent = `${eq.lab_location}, ${capitalize(eq.category).toLowerCase()}`;
  dom.description.textContent = eq.description || '';
  dom.art.replaceChildren(categoryArt(eq.category));
  dom.upcoming.replaceChildren(...eq.upcoming.map((u) => el('li', {}, el('span', { textContent: formatRange(u.start_time, u.end_time) }), badge(u.status))));
  dom.upcomingEmpty.hidden = eq.upcoming.length > 0;

  // D-03: the server refuses bookings for items under maintenance (409), so don't offer the form.
  if (eq.status === 'maintenance') {
    dom.form.hidden = true;
    dom.availability.hidden = true;
    dom.loginNote.textContent = 'This item is under maintenance and cannot be booked right now.';
  }

  const map = floorMap(eq.lab_location);
  dom.map.hidden = !map;
  if (map) {
    dom.mapSvg.replaceChildren(map.svg);
    dom.mapCaption.textContent = `Pick it up in ${eq.lab_location}, ${map.floor.toLowerCase()}, wing ${map.wing}.`;
  }
  renderCalendar();
  renderSlot();
}

// Two weeks, one button per day. The strip at the bottom shows the hours that are taken.
function renderCalendar() {
  const first = startOfDay(new Date());
  const picked = state.form.start_time.slice(0, 10);
  dom.calendar.replaceChildren(...Array.from({ length: 14 }, (_, n) => {
    const from = addDays(first, n);
    const to = addDays(first, n + 1);
    const taken = bookings().filter((b) => clashWith([b], from, to));
    const [weekday, number, month] = formatDay(from).split(' ');
    return el('li', {}, el('button', {
      type: 'button', disabled: dom.form.hidden, ariaPressed: String(dayKey(from) === picked),
      ariaLabel: `${formatDay(from)}: ${taken.length ? taken.map((b) => `${b.status.toLowerCase()} booking ${formatRange(b.start_time, b.end_time)}`).join('; ') : 'free'}`,
      onclick: () => chooseDay(from)
    }, `${weekday} `, el('b', {}, number, el('span', { className: 'month', textContent: ` ${month}` })),
    el('span', { className: 'hours' }, ...taken.map((b) => bar(b, from, to)))));
  }));
  dom.calendarHint.hidden = dom.form.hidden;
}

// Says before sending whether the slot is free, and offers another one if not. The server checks again.
function renderSlot() {
  const slot = chosen();
  const clash = slot && clashWith(bookings(), slot.start, slot.end);
  dom.slot.className = `slot-check ${clash ? 'taken' : 'free'}`;
  if (!slot || !state.equipment || slot.length > 7 * 24 * HOUR || slot.start < new Date()) { dom.slot.replaceChildren(); return; }
  if (!clash) { dom.slot.textContent = `This slot is free (${formatLength(slot.length)}).`; return; }
  const free = nextFree(bookings(), slot.start, slot.length);
  dom.slot.replaceChildren(
    `Taken: ${clash.status.toLowerCase()} booking ${formatRange(clash.start_time, clash.end_time)}. The next free slot of this length is ${formatRange(free, new Date(+free + slot.length))}.`,
    el('br'), el('button', { type: 'button', className: 'secondary', id: 'use-free-slot', textContent: 'Use that slot', onclick: () => setTimes(free, slot.length) }));
}

function renderForm() {
  dom.purposeCount.textContent = String(purposeLength());
  dom.submit.disabled = state.submitting;
  dom.submit.textContent = state.submitting ? 'Sending...' : 'Send request';
  dom.form.elements.start_time.value = state.form.start_time;
  dom.form.elements.end_time.value = state.form.end_time;
  showFieldErrors(dom.form, state.fieldErrors);
  renderSlot();
  if (state.result) showAlert(dom.alert, state.result.type, state.result.message);
  else showAlert(dom.alert, '', '');
}

// ---- state updates
function setTimes(start, length) {
  state.form.start_time = toLocalInputValue(start);
  state.form.end_time = toLocalInputValue(new Date(+start + length));
  state.fieldErrors = {};
  state.result = null;
  renderForm();
  renderCalendar();
}

// Nine in the morning, or the next full hour if that has passed, then the first moment that is free.
function chooseDay(date) {
  const nine = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9);
  const soon = new Date();
  soon.setHours(soon.getHours() + 1, 0, 0, 0);
  const length = chosen() ? chosen().length : 2 * HOUR;
  setTimes(nextFree(bookings(), nine > soon ? nine : soon, length), length);
}

// ---- data loading
async function loadEquipment() {
  try {
    state.equipment = await getEquipmentById(id);
  } catch (err) {
    state.loadError = err.message;
  }
  renderEquipment();
}

// ---- events
dom.form.addEventListener('input', (e) => {
  if (e.target.name in state.form) {
    state.form[e.target.name] = e.target.value;
    dom.purposeCount.textContent = String(purposeLength());
    if (e.target.name !== 'purpose') { renderSlot(); renderCalendar(); }
  }
});

dom.quick.addEventListener('click', (e) => {
  const hours = Number(e.target.dataset.hours);
  if (!hours) return;
  if (state.form.start_time) setTimes(new Date(state.form.start_time), hours * HOUR);
  else { chooseDay(addDays(new Date(), 1)); setTimes(nextFree(bookings(), new Date(state.form.start_time), hours * HOUR), hours * HOUR); }
});

dom.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (state.submitting) return;
  state.result = null;
  state.fieldErrors = clientErrors();
  if (Object.keys(state.fieldErrors).length) { renderForm(); return; }

  const user = getUser();
  if (!user) { location.href = `login.html?next=${encodeURIComponent(`equipment.html${location.search}`)}`; return; }

  state.submitting = true;
  renderForm();
  try {
    const booking = await createBooking(user, { equipment_id: id, ...state.form });
    state.result = { type: 'success', message: `Booking #${booking.id} sent. Lab staff will approve or reject it. You can follow it in My bookings.` };
    state.form = { start_time: '', end_time: '', purpose: '' };
    dom.form.reset();
    await loadEquipment();
  } catch (err) {
    if (err.status === 409) await loadEquipment(); // someone was faster: show what is free now
    if (handleUnauthorized(err)) return;
    state.fieldErrors = err.fields || {};
    state.result = { type: 'error', message: err.message };
  }
  state.submitting = false;
  renderForm();
});

// ---- start
const user = getUser();
dom.form.elements.start_time.min = toLocalInputValue(new Date());
dom.form.elements.end_time.min = toLocalInputValue(new Date());
if (user && user.role === 'staff') {
  dom.form.hidden = true;
  dom.loginNote.textContent = 'Only students request items. Lab staff approve them under Requests.';
} else if (!user) {
  const link = el('a', { href: `login.html?next=${encodeURIComponent(`equipment.html${location.search}`)}`, textContent: 'Log in' });
  dom.loginNote.replaceChildren(link, ' as a student to send a request.');
}
renderUserBox();
renderForm();
if (!id) {
  state.loadError = 'No equipment selected.';
  renderEquipment();
} else {
  loadEquipment().then(() => {
    // From the week board: ?day=2026-12-25
    const day = parseDay(params.get('day'));
    if (day && !dom.form.hidden && !state.loadError && day >= startOfDay(new Date())) chooseDay(day);
  });
}
