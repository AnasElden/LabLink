// My Bookings (student): event -> state -> render
import { getMyBookings, updateStatus } from './api.js';
import { handleUnauthorized, requireUser, renderUserBox } from './session.js';
import { badge, el, formatDate, showAlert } from './ui.js';

const user = requireUser('student');

const state = { bookings: [], loading: true, busyId: null, message: null };

const dom = {
  body: document.getElementById('bookings-body'),
  table: document.getElementById('bookings-table'),
  empty: document.getElementById('empty-state'),
  alert: document.getElementById('page-alert')
};

function row(b) {
  const canCancel = b.status === 'Pending';
  const statusCell = el('td', { dataset: { label: 'Status' } }, badge(b.status));
  if (b.status === 'Rejected' && b.reject_reason) statusCell.append(el('br'), el('small', { textContent: `Reason: ${b.reject_reason}` }));
  const action = canCancel
    ? el('button', {
        type: 'button', className: 'secondary', textContent: state.busyId === b.id ? 'Cancelling...' : 'Cancel',
        disabled: state.busyId !== null, ariaLabel: `Cancel booking #${b.id}`,
        onclick: () => cancel(b.id)
      })
    : '–';
  return el('tr', {},
    el('td', { dataset: { label: 'ID' }, textContent: `#${b.id}` }),
    el('td', { dataset: { label: 'Equipment' } }, el('a', { href: `equipment.html?id=${b.equipment_id}`, textContent: b.equipment_name })),
    el('td', { dataset: { label: 'From' }, textContent: formatDate(b.start_time) }),
    el('td', { dataset: { label: 'To' }, textContent: formatDate(b.end_time) }),
    statusCell,
    el('td', { dataset: { label: 'Actions' } }, action)
  );
}

function render() {
  const isEmpty = !state.loading && state.bookings.length === 0;
  dom.table.hidden = isEmpty;
  dom.empty.hidden = !isEmpty;
  dom.body.replaceChildren(...state.bookings.map(row));
  if (state.message) showAlert(dom.alert, state.message.type, state.message.text);
  else showAlert(dom.alert, '', '');
}

async function load() {
  try {
    state.bookings = await getMyBookings(user);
  } catch (err) {
    if (handleUnauthorized(err)) return;
    state.message = { type: 'error', text: err.message };
  }
  state.loading = false;
  render();
}

async function cancel(id) {
  if (!confirm(`Cancel booking #${id}?`)) return;
  state.busyId = id;
  state.message = null;
  render();
  try {
    await updateStatus(user, id, 'Cancelled');
    state.message = { type: 'success', text: `Booking #${id} was cancelled.` };
    state.bookings = await getMyBookings(user);
  } catch (err) {
    if (handleUnauthorized(err)) return;
    state.message = { type: 'error', text: err.message };
  }
  state.busyId = null;
  render();
}

if (user) {
  renderUserBox();
  load();
}
