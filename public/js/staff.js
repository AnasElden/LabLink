// J3 Staff dashboard: event -> state -> derived data -> render
import { getBookings, updateStatus } from './api.js';
import { handleUnauthorized, requireUser, renderUserBox } from './session.js';
import { badge, el, formatDate, showAlert, showFieldErrors } from './ui.js';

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
  body: document.getElementById('requests-body'),
  table: document.getElementById('requests-table'),
  empty: document.getElementById('empty-state'),
  alert: document.getElementById('page-alert'),
  dialog: document.getElementById('reject-dialog'),
  rejectForm: document.getElementById('reject-form'),
  rejectId: document.getElementById('reject-id'),
  rejectCancel: document.getElementById('reject-cancel')
};

// ---- derived: which actions a booking allows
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
  if (b.reject_reason) statusCell.append(el('br'), el('small', { textContent: `Reason: ${b.reject_reason}` }));
  return el('tr', {},
    el('td', { dataset: { label: 'ID' }, textContent: `#${b.id}` }),
    el('td', { dataset: { label: 'Student' }, textContent: b.student_name }),
    el('td', { dataset: { label: 'Equipment' }, textContent: b.equipment_name }),
    el('td', { dataset: { label: 'From' }, textContent: formatDate(b.start_time) }),
    el('td', { dataset: { label: 'To' }, textContent: formatDate(b.end_time) }),
    el('td', { dataset: { label: 'Purpose' }, textContent: b.purpose }),
    statusCell,
    el('td', { dataset: { label: 'Actions' } }, actions.length
      ? el('div', { className: 'actions' }, ...actions.map((a) => el('button', {
          type: 'button', className: a.cls, textContent: a.label, disabled: state.busyId !== null,
          ariaLabel: `${a.label} booking #${b.id}`, onclick: a.run
        })))
      : '–')
  );
}

function render() {
  dom.tabs.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.status === state.statusFilter)));
  const isEmpty = !state.loading && state.bookings.length === 0;
  dom.table.hidden = isEmpty;
  dom.empty.hidden = !isEmpty;
  dom.body.replaceChildren(...state.bookings.map(row));
  if (state.message) showAlert(dom.alert, state.message.type, state.message.text);
  else showAlert(dom.alert, '', '');
}

// ---- state updates
async function load() {
  state.loading = true;
  try {
    state.bookings = await getBookings(user, state.statusFilter);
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
  load();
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
