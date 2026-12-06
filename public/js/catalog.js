// J1 Browse or discover: event -> state -> derived data -> render
import { getEquipment } from './api.js';
import { renderUserBox } from './session.js';
import { badge, capitalize, el, showAlert } from './ui.js';
import { categoryArt, categoryIcon } from './art.js';
import { reveal, tilt } from './motion.js';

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

  if (state.loading && !state.items.length) {
    dom.list.replaceChildren(...Array.from({ length: 6 }, () => el('li', { className: 'card equipment-card skeleton', ariaHidden: 'true' },
      el('div', { className: 'art' }), el('div', { className: 'body' }, el('div', { className: 'sk' }), el('div', { className: 'sk' })))));
    return;
  }

  dom.list.replaceChildren(...state.items.map((item, i) => {
    const card = el('li', { className: 'card equipment-card tilt reveal' },
      el('div', { className: 'art' },
        categoryArt(item.category),
        el('span', { className: `tab ${item.category}`, title: capitalize(item.category) }, categoryIcon(item.category))),
      el('span', { className: 'notch', textContent: item.lab_location }),
      el('div', { className: 'body' },
        el('h2', {}, el('a', { href: `equipment.html?id=${item.id}`, textContent: item.name })),
        badge(item.status),
        el('p', { className: 'code', textContent: `${capitalize(item.category)} · #LAB-${String(item.id).padStart(3, '0')}` }))
    );
    card.style.setProperty('--i', i);
    return card;
  }));
  reveal(dom.list);
  tilt(dom.list);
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
