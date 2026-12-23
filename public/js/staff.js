// J3 Staff dashboard: event -> state -> derived data -> render
import { getBookings, updateStatus } from './api.js';
import { handleUnauthorized, requireUser, renderUserBox } from './session.js';
import { badge, el, showAlert, showFieldErrors } from './ui.js';
import { HOUR, formatLength, formatRange, isOverdue } from './time.js';

const user = requireUser('staff');

const state = {
  statusFilter: 'Pending',
  bookings: [],
  loading: true,
  busyId: null,
  rejecting: null, // booking id while the dialog is open
  message: null
};

const dom = {
  tabs: [...document.querySelectorAll('.tabs button')],
  desk: document.getElementById('desk'),
  body: document.getElementById('requests-body'),
  table: document.getElementById('requests-table'),
  empty: document.getElementById('empty-state'),
  alert: document.getElementById('page-alert'),
  dialog: document.getElementById('reject-dialog'),
  rejectForm: document.getElementById('reject-form'),
  rejectId: document.getElementById('reject-id'),
  rejectCancel: document.getElementById('reject-cancel')
};

// ---- derived data
const late = () => state.bookings.filter((b) => isOverdue(b));
const howLate = (b) => `${formatLength(Date.now() - new Date(b.end_time))} late`;

// The chosen status, with late items first and otherwise by start time (the server's order).
const shown = () => state.bookings.filter((b) => b.status === state.statusFilter)
  .sort((a, b) => isOverdue(b) - isOverdue(a));

// Which actions a booking allows
function actionsFor(b) {
  if (b.status === 'Pending') return [
    { label: 'Approve', cls: '', run: () => setStatus(b.id, 'Approved') },
    { label: 'Reject', cls: 'danger', run: () => openReject(b.id) }
  ];
  if (b.status === 'Approved') return [{ label: 'Mark returned', cls: 'secondary', run: () => setStatus(b.id, 'Returned') }];
  return [];
}

// ---- render
function row(b) {
  const actions = actionsFor(b);
  const statusCell = el('td', { dataset: { label: 'Status' } }, badge(b.status));
  if (b.reject_reason) statusCell.append(el('small', { textContent: b.reject_reason }));
  if (isOverdue(b)) statusCell.append(el('small', { className: 'late-by', textContent: howLate(b) }));
  return el('tr', { className: isOverdue(b) ? 'late' : '' },
    el('td', { dataset: { label: 'ID' }, textContent: `#${b.id}` }),
    el('td', { dataset: { label: 'Student' }, textContent: b.student_name }),
    el('td', { dataset: { label: 'Equipment' }, textContent: b.equipment_name }),
    el('td', { dataset: { label: 'When' } }, formatRange(b.start_time, b.end_time), el('small', { textContent: formatLength(new Date(b.end_time) - new Date(b.start_time)) })),
    el('td', { dataset: { label: 'Purpose' }, textContent: b.purpose }),
    statusCell,
    el('td', { dataset: { label: 'Actions' } }, actions.length
      ? el('div', { className: 'actions' }, ...actions.map((a) => el('button', {
          type: 'button', className: a.cls, textContent: a.label, disabled: state.busyId !== null,
          ariaLabel: `${a.label} booking #${b.id}`, onclick: a.run
        })))
      : null)
  );
}

// Three short lists: not back in time, out now, and handed out next.
function renderDesk() {
  const now = new Date();
  const approved = state.bookings.filter((b) => b.status === 'Approved');
  const out = approved.filter((b) => new Date(b.start_time) <= now && new Date(b.end_time) > now);
  const next = approved.filter((b) => new Date(b.start_time) > now && new Date(b.start_time) - now < 14 * 24 * HOUR);
  const list = (title, items, note, none, cls = '') => el('section', { className: items.length ? cls : '' },
    el('h2', { textContent: `${title} (${items.length})` }),
    items.length
      ? el('ul', {}, ...items.slice(0, 4).map((b) => el('li', {}, b.equipment_name, el('small', { textContent: `${b.student_name}, ${note(b)}` }))),
        items.length > 4 ? el('li', { textContent: `and ${items.length - 4} more` }) : null)
      : el('p', { textContent: none }));
  dom.desk.replaceChildren(
    list('Overdue', late(), howLate, 'Everything is back in time.', 'late'),
    list('Out now', out, (b) => `back in ${formatLength(new Date(b.end_time) - now)}`, 'Nothing is out.'),
    list('Going out next', next, (b) => formatRange(b.start_time, b.end_time), 'Nothing in the next two weeks.'));
}

function render() {
  dom.tabs.forEach((t) => {
    t.setAttribute('aria-pressed', String(t.dataset.status === state.statusFilter));
    t.replaceChildren(t.dataset.status, el('span', { className: 'n', textContent: state.loading ? '' : state.bookings.filter((b) => b.status === t.dataset.status).length }));
  });
  if (!state.loading) renderDesk();
  const rows = shown();
  const isEmpty = !state.loading && rows.length === 0;
  dom.table.hidden = isEmpty;
  dom.empty.hidden = !isEmpty;
  dom.body.replaceChildren(...rows.map(row));
  if (state.message) showAlert(dom.alert, state.message.type, state.message.text);
  else showAlert(dom.alert, '', '');
}

// ---- state updates
async function load() {
  try {
    state.bookings = await getBookings(user);
  } catch (err) {
    if (handleUnauthorized(err)) return;
    state.bookings = [];
    state.message = { type: 'error', text: err.message };
  }
  state.loading = false;
  render();
}

async function setStatus(id, status, reason) {
  state.busyId = id;
  state.message = null;
  render();
  try {
    await updateStatus(user, id, status, reason);
    state.message = { type: 'success', text: `Booking #${id} is now ${status}.` };
  } catch (err) {
    if (handleUnauthorized(err)) return;
    state.message = { type: 'error', text: err.message };
  }
  state.busyId = null;
  await load();
}

function openReject(id) {
  state.rejecting = id;
  dom.rejectId.textContent = `#${id}`;
  dom.rejectForm.reset();
  showFieldErrors(dom.rejectForm, {});
  dom.dialog.showModal();
}

// ---- events
dom.tabs.forEach((t) => t.addEventListener('click', () => {
  state.statusFilter = t.dataset.status;
  state.message = null;
  render();
}));

dom.rejectForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const reason = dom.rejectForm.elements.reject_reason.value.trim();
  if (!reason) {
    showFieldErrors(dom.rejectForm, { reject_reason: 'Give a reason for the student.' });
    return;
  }
  const id = state.rejecting;
  state.rejecting = null;
  dom.dialog.close();
  setStatus(id, 'Rejected', reason);
});

dom.rejectCancel.addEventListener('click', () => {
  state.rejecting = null;
  dom.dialog.close();
});

if (user) {
  renderUserBox();
  load();
}
