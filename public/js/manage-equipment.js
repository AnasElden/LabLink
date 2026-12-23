// Staff equipment management (create / update / delete): event -> state -> derived data -> render
import { getEquipment, createEquipment, updateEquipment, deleteEquipment } from './api.js';
import { handleUnauthorized, requireUser, renderUserBox } from './session.js';
import { assetTag, badge, capitalize, el, showAlert, showFieldErrors } from './ui.js';

const user = requireUser('staff');

const EMPTY = { name: '', category: '', lab_location: '', description: '', under_maintenance: false };

const state = {
  items: [],
  loading: true,
  editingId: null,   // null = adding a new item
  form: { ...EMPTY },
  fieldErrors: {},
  saving: false,
  deleting: null,    // item waiting for confirmation in the dialog
  busyId: null,
  message: null,     // page-level result { type, text }
  formMessage: null
};

const dom = {
  body: document.getElementById('items-body'),
  alert: document.getElementById('page-alert'),
  form: document.getElementById('item-form'),
  formAlert: document.getElementById('form-alert'),
  heading: document.getElementById('form-heading'),
  save: document.getElementById('save-button'),
  cancelEdit: document.getElementById('cancel-edit'),
  dialog: document.getElementById('delete-dialog'),
  deleteName: document.getElementById('delete-name')
};

// ---- render
function row(item) {
  const busy = state.busyId === item.id || state.saving;
  return el('tr', { className: state.editingId === item.id ? 'editing' : '' },
    el('td', { dataset: { label: 'Name' } }, el('a', { href: `equipment.html?id=${item.id}`, textContent: item.name }), ' ', assetTag(item.id)),
    el('td', { dataset: { label: 'Category' }, textContent: capitalize(item.category) }),
    el('td', { dataset: { label: 'Location' }, textContent: item.lab_location }),
    el('td', { dataset: { label: 'Status' } }, badge(item.status)),
    el('td', { dataset: { label: 'Actions' } }, el('div', { className: 'actions' },
      el('button', { type: 'button', className: 'secondary', textContent: 'Edit', disabled: busy,
        ariaLabel: `Edit ${item.name}`, onclick: () => startEdit(item) }),
      el('button', { type: 'button', className: 'danger', textContent: state.busyId === item.id ? 'Deleting...' : 'Delete', disabled: busy,
        ariaLabel: `Delete ${item.name}`, onclick: () => askDelete(item) }))));
}

function renderList() {
  dom.body.replaceChildren(...state.items.map(row));
  if (state.message) showAlert(dom.alert, state.message.type, state.message.text);
  else showAlert(dom.alert, '', '');
}

function renderForm() {
  const editing = state.editingId !== null;
  dom.heading.textContent = editing ? `Edit ${state.form.name || 'item'}` : 'Add equipment';
  dom.save.textContent = state.saving ? 'Saving...' : editing ? 'Save changes' : 'Add item';
  dom.save.disabled = state.saving;
  dom.cancelEdit.hidden = !editing;
  for (const [k, v] of Object.entries(state.form)) {
    const input = dom.form.elements[k];
    if (input.type === 'checkbox') input.checked = v; else if (input.value !== v) input.value = v;
  }
  showFieldErrors(dom.form, state.fieldErrors);
  if (state.formMessage) showAlert(dom.formAlert, state.formMessage.type, state.formMessage.text);
  else showAlert(dom.formAlert, '', '');
}

// ---- state updates
async function load() {
  state.loading = true;
  try {
    state.items = await getEquipment();
  } catch (err) {
    if (handleUnauthorized(err)) return;
    state.message = { type: 'error', text: err.message };
  }
  state.loading = false;
  renderList();
}

function startEdit(item) {
  state.editingId = item.id;
  state.form = { name: item.name, category: item.category, lab_location: item.lab_location,
    description: item.description || '', under_maintenance: item.under_maintenance };
  state.fieldErrors = {};
  state.formMessage = null;
  renderForm();
  renderList();
  dom.form.elements.name.focus();
}

function resetForm() {
  state.editingId = null;
  state.form = { ...EMPTY };
  state.fieldErrors = {};
  renderForm();
  renderList();
}

function askDelete(item) {
  state.deleting = item;
  dom.deleteName.textContent = item.name;
  dom.dialog.showModal();
}

async function confirmDelete(item) {
  state.busyId = item.id;
  state.message = null;
  renderList();
  try {
    await deleteEquipment(item.id);
    state.message = { type: 'success', text: `${item.name} was deleted.` };
    if (state.editingId === item.id) resetForm();
  } catch (err) {
    if (handleUnauthorized(err)) return;
    state.message = { type: 'error', text: err.message }; // e.g. 409: item has bookings
  }
  state.busyId = null;
  await load();
  // The row may be far down the page (especially on a phone): bring the result message into view.
  dom.alert.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---- events
dom.form.addEventListener('input', (e) => {
  const t = e.target;
  if (t.name in state.form) state.form[t.name] = t.type === 'checkbox' ? t.checked : t.value;
});

dom.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  // Browser-side check for a quick hint only; the server validates again.
  const errors = {};
  if (state.form.name.trim().length < 2) errors.name = 'Name must be 2 to 100 characters.';
  if (!state.form.category) errors.category = 'Choose a category.';
  if (state.form.lab_location.trim().length < 2) errors.lab_location = 'Lab location must be 2 to 100 characters.';
  state.fieldErrors = errors;
  state.formMessage = null;
  if (Object.keys(errors).length) { renderForm(); return; }

  state.saving = true;
  renderForm();
  renderList();
  try {
    const saved = state.editingId === null
      ? await createEquipment(state.form)
      : await updateEquipment(state.editingId, state.form);
    state.message = { type: 'success', text: state.editingId === null ? `${saved.name} was added.` : `${saved.name} was updated.` };
    state.saving = false;
    resetForm();
    await load();
  } catch (err) {
    if (handleUnauthorized(err)) return;
    state.saving = false;
    state.fieldErrors = err.fields || {};
    state.formMessage = { type: 'error', text: err.message };
    renderForm();
    renderList();
  }
});

dom.cancelEdit.addEventListener('click', () => {
  state.formMessage = null;
  resetForm();
});

dom.dialog.addEventListener('close', () => {
  const item = state.deleting;
  state.deleting = null;
  if (item && dom.dialog.returnValue === 'confirm') confirmDelete(item);
});

if (user) {
  renderUserBox();
  renderForm();
  load();
}
