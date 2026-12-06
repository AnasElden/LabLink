// Login form: event -> state -> render
import { login } from './api.js';
import { setUser } from './session.js';
import { showAlert, showFieldErrors } from './ui.js';

const state = { submitting: false, fieldErrors: {}, error: null };
const form = document.getElementById('login-form');
const alertBox = document.getElementById('login-alert');
const button = form.querySelector('button[type="submit"]');

function render() {
  button.disabled = state.submitting;
  button.textContent = state.submitting ? 'Logging in...' : 'Log in';
  showFieldErrors(form, state.fieldErrors);
  showAlert(alertBox, 'error', state.error);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  state.error = null;
  state.fieldErrors = {};
  if (!email) state.fieldErrors.email = 'Enter your university email.';
  if (!password) state.fieldErrors.password = 'Enter your password.';
  if (Object.keys(state.fieldErrors).length) { render(); return; }

  state.submitting = true;
  render();
  try {
    const user = await login(email, password);
    setUser(user);
    const next = new URLSearchParams(location.search).get('next');
    // Only follow relative page names, never another site.
    const safeNext = next && /^[a-z-]+\.html(\?[\w=&%-]*)?$/i.test(next) ? next : null;
    location.href = safeNext || (user.role === 'staff' ? 'staff.html' : 'index.html');
    return;
  } catch (err) {
    state.error = err.message;
  }
  state.submitting = false;
  render();
});

render();
