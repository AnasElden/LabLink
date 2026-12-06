// Small rendering helpers shared by all pages.

const STATUS_LABEL = { available: 'Available', booked: 'Booked', maintenance: 'Under maintenance' };

export function badge(status) {
  const span = document.createElement('span');
  span.className = `badge ${status.toLowerCase()}`;
  span.textContent = STATUS_LABEL[status] || status;
  return span;
}

const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const formatDate = (iso) => fmt.format(new Date(iso));

export const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Build an element: el('td', { dataset: { label: 'ID' } }, '#12')
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  const { dataset, ...rest } = props;
  Object.assign(node, rest);
  if (dataset) Object.assign(node.dataset, dataset);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

export function showAlert(node, type, message) {
  node.className = `alert ${type}`;
  node.textContent = message || '';
}

// Show server or client field errors next to their inputs.
export function showFieldErrors(form, errors) {
  form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
  form.querySelectorAll('.field-error').forEach((p) => { p.textContent = ''; });
  let first = null;
  for (const [field, message] of Object.entries(errors || {})) {
    const input = form.elements[field];
    const slot = form.querySelector(`#${field}-error`);
    if (slot) slot.textContent = message;
    if (input && input.setAttribute) {
      input.setAttribute('aria-invalid', 'true');
      first = first || input;
    }
  }
  if (first) first.focus();
}

// Value for <input type="datetime-local"> in the user's local time.
export function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
