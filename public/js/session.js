// Who is logged in. The server session cookie is what actually grants access;
// this cached copy only decides which links and buttons to show.
import { logoutRequest, demoLogin, changesDone } from './api.js';

const KEY = 'lablink-user';

export function getUser() {
  try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; }
}

export function setUser(user) {
  try { sessionStorage.setItem(KEY, JSON.stringify(user)); } catch { /* ignore */ }
}

export function clearUser() {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}

export async function logout() {
  try { await logoutRequest(); } catch { /* still clear locally */ }
  clearUser();
  location.href = 'login.html';
}

// Demo mode: become the other role and keep what this visitor did, e.g. to approve their own request.
async function switchRole(button, role) {
  button.disabled = true;
  await changesDone(); // the new login starts from what the server has saved so far
  try {
    setUser(await demoLogin(role));
    location.href = role === 'staff' ? 'staff.html' : 'my-bookings.html';
  } catch {
    clearUser();
    location.href = 'login.html';
  }
}

// Called when the server answers 401 (e.g. session expired or server restarted).
export function handleUnauthorized(err) {
  if (err && err.status === 401) {
    clearUser();
    location.href = `login.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search)}`;
    return true;
  }
  return false;
}

// Send the visitor to login if not logged in, or away if the role is wrong.
export function requireUser(role) {
  const user = getUser();
  if (!user) {
    location.href = `login.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search)}`;
    return null;
  }
  if (role && user.role !== role) {
    location.href = user.role === 'staff' ? 'staff.html' : 'index.html';
    return null;
  }
  return user;
}

// Fill the header user box and show only the nav links for this role.
export function renderUserBox() {
  const user = getUser();
  const box = document.getElementById('user-box');
  document.querySelectorAll('[data-role]').forEach((el) => {
    el.hidden = !user || el.dataset.role !== user.role;
  });
  if (!box) return;
  box.replaceChildren();
  if (!user) {
    const a = document.createElement('a');
    a.href = 'login.html';
    a.textContent = 'Log in';
    a.className = 'button'; // D-05: was an inline white colour left from the old dark header
    box.append(a);
    return;
  }
  const name = document.createElement('span');
  name.textContent = `${user.name} (${user.role === 'staff' ? 'Lab staff' : 'Student'})`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Log out';
  btn.addEventListener('click', logout);
  box.append(name);
  if (user.demo) {
    const other = user.role === 'staff' ? 'student' : 'staff';
    const change = document.createElement('button');
    change.type = 'button';
    change.className = 'secondary';
    change.id = 'switch-role';
    change.textContent = `Switch to ${other}`;
    change.addEventListener('click', () => switchRole(change, other));
    box.append(change);
  }
  box.append(btn);
}
