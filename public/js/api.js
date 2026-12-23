// Data access for every page: thin wrappers around the LabLink REST API.
// Function names and arguments match the M2 mock, so the page modules did not change.
// The `user` argument is kept for that reason; the server uses its own session, never this value.

export class ApiError extends Error {
  constructor(status, message, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// Changes that were sent but not answered yet.
const unfinished = new Set();
export const changesDone = () => Promise.allSettled([...unfinished]);

function request(method, url, body) {
  const answer = send(method, url, body);
  if (method !== 'GET') {
    const done = () => unfinished.delete(answer);
    unfinished.add(answer);
    answer.then(done, done);
  }
  return answer;
}

async function send(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the LabLink server. Check that it is running.');
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }
  if (!res.ok) {
    throw new ApiError(res.status, (data && data.error) || `Request failed (${res.status}).`, (data && data.fields) || {});
  }
  return data;
}

// J1: GET /api/equipment?search=&category=&available=
export function getEquipment({ search = '', category = '', available = false } = {}) {
  const p = new URLSearchParams();
  if (search) p.set('search', search);
  if (category) p.set('category', category);
  if (available) p.set('available', 'true');
  return request('GET', `/api/equipment${p.toString() ? `?${p}` : ''}`);
}

// When items are taken: GET /api/equipment/schedule?from=&days=
export const getSchedule = (from, days) => request('GET', `/api/equipment/schedule?from=${from.toISOString()}&days=${days}`);

export const getEquipmentById = (id) => request('GET', `/api/equipment/${encodeURIComponent(id)}`);

// J2: POST /api/bookings. datetime-local values are local time; send them as ISO (UTC).
export function createBooking(_user, { equipment_id, start_time, end_time, purpose }) {
  const iso = (v) => (v ? new Date(v).toISOString() : v);
  return request('POST', '/api/bookings', {
    equipment_id: Number(equipment_id),
    start_time: iso(start_time),
    end_time: iso(end_time),
    purpose
  });
}

export const getMyBookings = () => request('GET', '/api/bookings/mine');

export const getBookings = (_user, status) => request('GET', `/api/bookings${status ? `?status=${encodeURIComponent(status)}` : ''}`);

// J3: PATCH /api/bookings/:id/status
export const updateStatus = (_user, id, status, reason = '') =>
  request('PATCH', `/api/bookings/${encodeURIComponent(id)}/status`, { status, reason });

export const login = (email, password) => request('POST', '/api/login', { email, password });
export const logoutRequest = () => request('POST', '/api/logout');
// Demo mode (server/demo.js): is it on, and log in as "student" or "staff" with one click.
export const getDemo = () => request('GET', '/api/demo');
export const demoLogin = (role) => request('POST', '/api/demo-login', { role });
export const getMe = () => request('GET', '/api/me');

// Staff equipment management
export const createEquipment = (item) => request('POST', '/api/equipment', item);
export const updateEquipment = (id, item) => request('PUT', `/api/equipment/${encodeURIComponent(id)}`, item);
export const deleteEquipment = (id) => request('DELETE', `/api/equipment/${encodeURIComponent(id)}`);
