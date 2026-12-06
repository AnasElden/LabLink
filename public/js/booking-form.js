// Equipment details + J2 booking form: event -> state -> derived data -> render
import { getEquipmentById, createBooking } from './api.js';
import { getUser, handleUnauthorized, renderUserBox } from './session.js';
import { badge, capitalize, el, formatDate, showAlert, showFieldErrors, toLocalInputValue } from './ui.js';
import { categoryArt, categoryIcon } from './art.js';
import { floorMap } from './floor-map.js';
import { reveal } from './motion.js';

const id = new URLSearchParams(location.search).get('id');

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
  status: document.getElementById('eq-status'),
  category: document.getElementById('eq-category'),
  location: document.getElementById('eq-location'),
  description: document.getElementById('eq-description'),
  upcoming: document.getElementById('upcoming-list'),
  upcomingEmpty: document.getElementById('upcoming-empty'),
  form: document.getElementById('booking-form'),
  alert: document.getElementById('form-alert'),
  submit: document.querySelector('#booking-form button[type="submit"]'),
  purposeCount: document.getElementById('purpose-count'),
  loginNote: document.getElementById('login-note'),
  art: document.getElementById('eq-art'),
  map: document.getElementById('floor-map'),
  mapSvg: document.getElementById('map-svg'),
  mapRoom: document.getElementById('map-room'),
  mapFloor: document.getElementById('map-floor'),
  mapCaption: document.getElementById('map-caption')
};

// ---- derived data
const purposeLength = () => state.form.purpose.trim().length;

function clientErrors() {
  const f = state.form;
  const errors = {};
  if (!f.start_time) errors.start_time = 'Start date and time is required.';
  if (!f.end_time) errors.end_time = 'End date and time is required.';
  else if (f.start_time && new Date(f.end_time) <= new Date(f.start_time)) errors.end_time = 'End must be after the start.';
  const n = purposeLength();
  if (n < 10 || n > 300) errors.purpose = 'Purpose must be 10 to 300 characters.';
  return errors;
}

// ---- render
function renderEquipment() {
  const eq = state.equipment;
  if (state.loadError) {
    dom.name.textContent = 'Equipment not found';
    dom.status.replaceWith(el('span', { id: 'eq-status' }));
    dom.form.hidden = true;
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
  dom.category.textContent = capitalize(eq.category);
  dom.location.textContent = eq.lab_location;
  dom.description.textContent = eq.description;

  dom.art.replaceChildren(categoryArt(eq.category), el('span', { className: `tab ${eq.category}` }, categoryIcon(eq.category)));

  dom.upcoming.replaceChildren(...eq.upcoming.map((u) => el('li', {},
    el('span', { textContent: `${formatDate(u.start_time)} to ${formatDate(u.end_time)}` }), badge(u.status))));
  dom.upcomingEmpty.hidden = eq.upcoming.length > 0;

  // D-03: the server refuses bookings for items under maintenance (409), so don't offer the form.
  if (eq.status === 'maintenance') {
    dom.form.hidden = true;
    dom.loginNote.textContent = 'This item is under maintenance and cannot be booked right now.';
  }

  const map = floorMap(eq.lab_location);
  dom.map.hidden = !map;
  if (map) {
    dom.mapSvg.replaceChildren(map.svg);
    dom.mapRoom.textContent = eq.lab_location;
    dom.mapFloor.textContent = `${map.floor} · Wing ${map.wing}`;
    dom.mapCaption.textContent = `Route from the main entrance to ${eq.lab_location}, ${map.floor}.`;
  }
  reveal();
}

function renderForm() {
  dom.purposeCount.textContent = String(purposeLength());
  dom.submit.disabled = state.submitting;
  dom.submit.textContent = state.submitting ? 'Sending...' : 'Submit request';
  showFieldErrors(dom.form, state.fieldErrors);
  if (state.result) showAlert(dom.alert, state.result.type, state.result.message);
  else showAlert(dom.alert, '', '');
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
  }
});

dom.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (state.submitting) return;
  state.result = null;
  state.fieldErrors = clientErrors();
  if (Object.keys(state.fieldErrors).length) { renderForm(); return; }

  const user = getUser();
  if (!user) { location.href = `login.html?next=${encodeURIComponent(`equipment.html?id=${id}`)}`; return; }

  state.submitting = true;
  renderForm();
  try {
    const booking = await createBooking(user, { equipment_id: id, ...state.form });
    state.result = { type: 'success', message: `Booking #${booking.id} sent. It is now Pending. See it in My Bookings.` };
    state.form = { start_time: '', end_time: '', purpose: '' };
    dom.form.reset();
    await loadEquipment();
  } catch (err) {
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
  dom.loginNote.textContent = 'Lab staff accounts cannot request bookings.';
} else if (!user) {
  dom.loginNote.innerHTML = '<a href="login.html">Log in</a> as a student to request this item.';
}
renderUserBox();
renderForm();
reveal();
if (!id) { state.loadError = 'No equipment selected.'; renderEquipment(); } else loadEquipment();
