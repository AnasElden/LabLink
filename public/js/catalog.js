// J1 Browse or discover: event -> state -> derived data -> render
import { getEquipment, getSchedule } from './api.js';
import { getUser, renderUserBox } from './session.js';
import { el, showAlert } from './ui.js';
import { dayHeads, itemRow } from './board.js';
import { addDays, formatDay, startOfDay } from './time.js';

const state = {
  filters: { search: '', category: '', available: false },
  week: 0, // weeks from today
  items: [],
  bookings: null,
  loading: true,
  error: null
};

const dom = {
  form: document.getElementById('filter-form'),
  search: document.getElementById('search'),
  category: document.getElementById('category'),
  available: document.getElementById('available'),
  board: document.getElementById('board'),
  days: document.getElementById('board-days'),
  weekName: document.getElementById('week-name'),
  previous: document.getElementById('week-previous'),
  next: document.getElementById('week-next'),
  list: document.getElementById('equipment-list'),
  count: document.getElementById('result-count'),
  empty: document.getElementById('empty-state'),
  alert: document.getElementById('page-alert')
};

const user = getUser();
const canBook = !user || user.role === 'student';

// ---- derived data
const weekStart = () => addDays(startOfDay(new Date()), state.week * 7);

// ---- render: the only place that touches the list DOM
function render() {
  const count = state.items.length;
  const from = weekStart();
  dom.list.setAttribute('aria-busy', String(state.loading));
  dom.count.textContent = state.loading ? 'Loading...' : `${count} item${count === 1 ? '' : 's'}`;
  dom.empty.hidden = state.loading || Boolean(state.error) || count > 0;
  dom.board.hidden = !state.loading && count === 0;
  dom.weekName.textContent = `${formatDay(from)} to ${formatDay(addDays(from, 6))}`;
  dom.previous.disabled = state.week === 0;
  dom.days.replaceChildren(...dayHeads(from));
  showAlert(dom.alert, 'error', state.error);

  if (state.loading && !count) {
    dom.list.replaceChildren(...Array.from({ length: 6 }, () => el('li', { className: 'item-row skeleton', ariaHidden: 'true' },
      el('div', { className: 'art' }), el('div', { className: 'sk' }), el('span'), el('div', { className: 'week' }))));
    return;
  }
  dom.list.replaceChildren(...state.items.map((item) => itemRow(item, state.bookings, from, canBook)));
}

// ---- state updates
let requestNo = 0;
async function load() {
  const mine = ++requestNo;
  state.loading = true;
  state.error = null;
  render();
  try {
    const items = await getEquipment(state.filters);
    if (mine !== requestNo) return; // a newer filter change already started
    state.items = items;
  } catch (err) {
    if (mine !== requestNo) return;
    state.items = [];
    state.error = err.message || 'Could not load equipment.';
  }
  state.loading = false;
  render();
}

let weekNo = 0;
async function loadWeek() {
  const mine = ++weekNo;
  state.bookings = null;
  render();
  try {
    const bookings = await getSchedule(weekStart(), 7);
    if (mine !== weekNo) return;
    state.bookings = bookings;
  } catch (err) {
    if (mine !== weekNo) return;
    state.error = `The list is shown without bookings. ${err.message}`;
  }
  render();
}

function syncUrl() {
  const p = new URLSearchParams();
  if (state.filters.search) p.set('search', state.filters.search);
  if (state.filters.category) p.set('category', state.filters.category);
  if (state.filters.available) p.set('available', 'true');
  history.replaceState(null, '', p.toString() ? `?${p}` : location.pathname);
}

function setFilters(patch) {
  Object.assign(state.filters, patch);
  syncUrl();
  load();
}

// ---- events
let timer;
dom.search.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(() => setFilters({ search: dom.search.value.trim() }), 300);
});
dom.category.addEventListener('change', () => setFilters({ category: dom.category.value }));
dom.available.addEventListener('change', () => setFilters({ available: dom.available.checked }));
dom.form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); setFilters({ search: dom.search.value.trim() }); });
dom.previous.addEventListener('click', () => { state.week = Math.max(0, state.week - 1); loadWeek(); });
dom.next.addEventListener('click', () => { state.week += 1; loadWeek(); });

// ---- start: read filters from the URL so a filtered view survives reload
const params = new URLSearchParams(location.search);
state.filters = {
  search: params.get('search') || '',
  category: params.get('category') || '',
  available: params.get('available') === 'true'
};
dom.search.value = state.filters.search;
dom.category.value = state.filters.category;
dom.available.checked = state.filters.available;
document.getElementById('legend-mine').hidden = !user || user.role !== 'student';

renderUserBox();
load();
loadWeek();
