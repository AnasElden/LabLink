// J1 Browse or discover: event -> state -> derived data -> render
import { getEquipment } from './api.js';
import { renderUserBox } from './session.js';
import { badge, capitalize, el, showAlert } from './ui.js';

const state = {
  filters: { search: '', category: '', available: false },
  items: [],
  loading: true,
  error: null
};

const dom = {
  form: document.getElementById('filter-form'),
  search: document.getElementById('search'),
  category: document.getElementById('category'),
  available: document.getElementById('available'),
  list: document.getElementById('equipment-list'),
  count: document.getElementById('result-count'),
  empty: document.getElementById('empty-state'),
  alert: document.getElementById('page-alert')
};

// ---- render: the only place that touches the list DOM
function render() {
  const count = state.items.length;
  const isEmpty = !state.loading && !state.error && count === 0;

  dom.list.setAttribute('aria-busy', String(state.loading));
  dom.count.textContent = state.loading ? 'Loading equipment...' : `Showing ${count} item${count === 1 ? '' : 's'}`;
  dom.empty.hidden = !isEmpty;
  showAlert(dom.alert, 'error', state.error);

  dom.list.replaceChildren(...state.items.map((item) => el('li', { className: 'card equipment-card' },
    el('h2', {}, el('a', { href: `equipment.html?id=${item.id}`, textContent: item.name })),
    badge(item.status),
    el('dl', {},
      el('dt', { textContent: 'Category' }), el('dd', { textContent: capitalize(item.category) }),
      el('dt', { textContent: 'Location' }), el('dd', { textContent: item.lab_location })
    )
  )));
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

renderUserBox();
load();
