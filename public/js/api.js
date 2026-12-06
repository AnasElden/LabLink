// Data access for every page.
// M2: a client-side mock that keeps data in localStorage so pages share it.
// M3 replaces each function body with fetch() calls to the Express API.
// The function names, arguments and the errors they throw stay the same.

const STORE_KEY = 'lablink-mock-v1';

const SEED = {
  nextBookingId: 15,
  equipment: [
    { id: 1, name: 'Arduino Uno Kit', category: 'microcontrollers', lab_location: 'Lab B101', description: 'Uno board, breadboard, jumper wires, LEDs', under_maintenance: false },
    { id: 2, name: 'Arduino Mega Kit', category: 'microcontrollers', lab_location: 'Lab B101', description: 'Mega 2560 with sensor shield', under_maintenance: false },
    { id: 3, name: 'Digital Oscilloscope', category: 'electronics', lab_location: 'Lab B204', description: 'Rigol DS1054Z, 4 channels, 50 MHz', under_maintenance: false },
    { id: 4, name: 'Analog Oscilloscope', category: 'electronics', lab_location: 'Lab B204', description: '2 channels, 20 MHz', under_maintenance: true },
    { id: 5, name: 'Ultrasonic Sensor Pack', category: 'sensors', lab_location: 'Lab B101', description: '5x HC-SR04', under_maintenance: false },
    { id: 6, name: 'Temperature Sensor Pack', category: 'sensors', lab_location: 'Lab B101', description: '5x DHT22', under_maintenance: false },
    { id: 7, name: 'DSLR Camera', category: 'cameras', lab_location: 'Media Lab', description: 'Canon EOS with 18-55mm lens', under_maintenance: false },
    { id: 8, name: 'Development Laptop', category: 'laptops', lab_location: 'Lab C010', description: 'Core i7, 16 GB RAM, Ubuntu', under_maintenance: false }
  ],
  users: [
    { id: 1, name: 'Sample Student', email: 'student@lablink.test', role: 'student' },
    { id: 2, name: 'Sample Staff', email: 'staff@lablink.test', role: 'staff' }
  ],
  bookings: []
};

function seedBookings() {
  const h = 3600 * 1000;
  const now = Date.now();
  const at = (hours) => new Date(now + hours * h).toISOString();
  return [
    { id: 12, equipment_id: 3, student_id: 1, start_time: at(48), end_time: at(52), purpose: 'Signal measurements for the CSE lab assignment', status: 'Pending', reject_reason: null },
    { id: 13, equipment_id: 1, student_id: 1, start_time: at(-2), end_time: at(30), purpose: 'Line follower robot prototype', status: 'Approved', reject_reason: null },
    { id: 14, equipment_id: 7, student_id: 1, start_time: at(-120), end_time: at(-96), purpose: 'Photos for the graduation project poster', status: 'Rejected', reject_reason: 'Camera reserved for a department event' }
  ];
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* fall through to seed */ }
  const fresh = { ...structuredClone(SEED), bookings: seedBookings() };
  save(fresh);
  return fresh;
}

function save(db) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch { /* private mode: data lasts for this page only */ }
}

export class ApiError extends Error {
  constructor(status, message, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));

const overlaps = (aStart, aEnd, bStart, bEnd) => new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);

function currentStatus(db, item) {
  if (item.under_maintenance) return 'maintenance';
  const now = new Date().toISOString();
  const busy = db.bookings.some((b) => b.equipment_id === item.id && b.status === 'Approved' && overlaps(b.start_time, b.end_time, now, now));
  return busy ? 'booked' : 'available';
}

function withNames(db, b) {
  const eq = db.equipment.find((e) => e.id === b.equipment_id);
  const st = db.users.find((u) => u.id === b.student_id);
  return { ...b, equipment_name: eq ? eq.name : 'Unknown', student_name: st ? st.name : 'Unknown' };
}

// J1: GET /api/equipment?search=&category=&available=
export async function getEquipment({ search = '', category = '', available = false } = {}) {
  await delay();
  const db = load();
  const term = search.trim().toLowerCase();
  return db.equipment
    .map((e) => ({ ...e, status: currentStatus(db, e) }))
    .filter((e) => !term || e.name.toLowerCase().includes(term) || e.description.toLowerCase().includes(term))
    .filter((e) => !category || e.category === category)
    .filter((e) => !available || e.status === 'available');
}

// GET /api/equipment/:id (with upcoming bookings)
export async function getEquipmentById(id) {
  await delay();
  const db = load();
  const item = db.equipment.find((e) => e.id === Number(id));
  if (!item) throw new ApiError(404, 'Equipment not found');
  const now = new Date();
  const upcoming = db.bookings
    .filter((b) => b.equipment_id === item.id && ['Pending', 'Approved'].includes(b.status) && new Date(b.end_time) > now)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  return { ...item, status: currentStatus(db, item), upcoming };
}

// J2: POST /api/bookings
export async function createBooking(user, { equipment_id, start_time, end_time, purpose }) {
  await delay();
  if (!user) throw new ApiError(401, 'Please log in first');
  const db = load();
  const fields = {};
  const purposeText = (purpose || '').trim();
  const item = db.equipment.find((e) => e.id === Number(equipment_id));
  const start = new Date(start_time);
  const end = new Date(end_time);

  if (!item) fields.equipment_id = 'Choose a valid equipment item.';
  if (!start_time || isNaN(start)) fields.start_time = 'Start date and time is required.';
  else if (start <= new Date()) fields.start_time = 'Start must be in the future.';
  if (!end_time || isNaN(end)) fields.end_time = 'End date and time is required.';
  else if (!fields.start_time && end <= start) fields.end_time = 'End must be after the start.';
  else if (!fields.start_time && end - start > 7 * 24 * 3600 * 1000) fields.end_time = 'A booking can be at most 7 days.';
  if (purposeText.length < 10 || purposeText.length > 300) fields.purpose = 'Purpose must be 10 to 300 characters.';
  if (Object.keys(fields).length) throw new ApiError(400, 'Please fix the highlighted fields.', fields);

  if (item.under_maintenance) throw new ApiError(409, 'This item is under maintenance and cannot be booked.');
  const clash = db.bookings.find((b) => b.equipment_id === item.id && ['Pending', 'Approved'].includes(b.status) && overlaps(b.start_time, b.end_time, start, end));
  if (clash) throw new ApiError(409, `This item already has a ${clash.status.toLowerCase()} booking in that time. Choose another slot.`);

  const booking = {
    id: db.nextBookingId++, equipment_id: item.id, student_id: user.id,
    start_time: start.toISOString(), end_time: end.toISOString(),
    purpose: purposeText, status: 'Pending', reject_reason: null
  };
  db.bookings.push(booking);
  save(db);
  return withNames(db, booking);
}

// GET /api/bookings/mine
export async function getMyBookings(user) {
  await delay();
  if (!user) throw new ApiError(401, 'Please log in first');
  const db = load();
  return db.bookings.filter((b) => b.student_id === user.id).sort((a, b) => b.id - a.id).map((b) => withNames(db, b));
}

// GET /api/bookings?status=
export async function getBookings(user, status) {
  await delay();
  if (!user) throw new ApiError(401, 'Please log in first');
  if (user.role !== 'staff') throw new ApiError(403, 'Only lab staff can view all requests');
  const db = load();
  return db.bookings.filter((b) => !status || b.status === status).sort((a, b) => a.start_time.localeCompare(b.start_time)).map((b) => withNames(db, b));
}

const TRANSITIONS = { Pending: ['Approved', 'Rejected', 'Cancelled'], Approved: ['Returned'] };

// J3: PATCH /api/bookings/:id/status
export async function updateStatus(user, id, status, reason = '') {
  await delay();
  if (!user) throw new ApiError(401, 'Please log in first');
  const db = load();
  const b = db.bookings.find((x) => x.id === Number(id));
  if (!b) throw new ApiError(404, 'Booking not found');

  if (status === 'Cancelled') {
    if (b.student_id !== user.id) throw new ApiError(403, 'You can only cancel your own bookings');
  } else if (user.role !== 'staff') {
    throw new ApiError(403, 'Only lab staff can change a booking status');
  }
  if (!(TRANSITIONS[b.status] || []).includes(status)) throw new ApiError(400, `A ${b.status} booking cannot become ${status}.`);
  if (status === 'Rejected' && !reason.trim()) throw new ApiError(400, 'A reason is required when rejecting.', { reject_reason: 'Give a reason for the student.' });

  b.status = status;
  if (status === 'Rejected') b.reject_reason = reason.trim();
  if (status !== 'Cancelled') { b.decided_by = user.id; b.decided_at = new Date().toISOString(); }
  save(db);
  return withNames(db, b);
}

// POST /api/login (mock: password not checked until M3)
export async function login(email) {
  await delay();
  const db = load();
  const user = db.users.find((u) => u.email === String(email).trim().toLowerCase());
  if (!user) throw new ApiError(401, 'Email or password is incorrect.');
  return user;
}

export function resetMockData() {
  try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
}
