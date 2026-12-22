// Login form and demo buttons: event -> state -> render
import { login, demoLogin, getDemo } from './api.js';
import { setUser } from './session.js';
import { showAlert, showFieldErrors } from './ui.js';

const state = { submitting: false, fieldErrors: {}, error: null };
const form = document.getElementById('login-form');
const alertBox = document.getElementById('login-alert');
const button = form.querySelector('button[type="submit"]');
const demoPanel = document.getElementById('demo-panel');
const demoButtons = demoPanel.querySelectorAll('[data-demo]');

function render() {
  button.disabled = state.submitting;
  button.textContent = state.submitting ? 'Logging in...' : 'Log in';
  demoButtons.forEach((b) => { b.disabled = state.submitting; });
  showFieldErrors(form, state.fieldErrors);
  showAlert(alertBox, 'error', state.error);
}

// Both ways in end here: send the request, remember the user, open their page.
async function signIn(send) {
  state.error = null;
  state.fieldErrors = {};
  state.submitting = true;
  render();
  try {
    const user = await send();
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
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  state.error = null;
  state.fieldErrors = {};
  if (!email) state.fieldErrors.email = 'Enter your university email.';
  if (!password) state.fieldErrors.password = 'Enter your password.';
  if (Object.keys(state.fieldErrors).length) { render(); return; }
  signIn(() => login(email, password));
});

demoButtons.forEach((b) => b.addEventListener('click', () => signIn(() => demoLogin(b.dataset.demo))));

// The browser's Back button can bring this page back exactly as it was left, with every button
// disabled. Demo visitors do that to try the other role, so make it usable again.
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  state.submitting = false;
  render();
});

render();

// Demo buttons in demo mode, otherwise the note about the sample accounts.
getDemo().then(({ enabled, resetMinutes }) => {
  document.getElementById('accounts-hint').hidden = enabled;
  demoPanel.hidden = !enabled;
  if (enabled) document.getElementById('demo-minutes').textContent = resetMinutes;
}).catch(() => { /* the form still works, and shows its own error if the server is down */ });
