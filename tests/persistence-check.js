// Persistence evidence helper (run against the real app + PostgreSQL).
//   node tests/persistence-check.js create   -> logs in as the sample student, creates a booking, prints the DB row
//   node tests/persistence-check.js verify ID -> prints the DB row and the student's API view of booking ID
// Passwords are read from .env and never printed.
require('dotenv').config({ quiet: true });
const { Client } = require('pg');
const { databaseUrl } = require('../server/db');

const BASE = `http://localhost:${process.env.PORT || 3000}`;

async function login() {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'student@lablink.test', password: process.env.SEED_STUDENT_PASSWORD })
  });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  return res.headers.get('set-cookie').split(';')[0];
}

async function dbRow(id) {
  const c = new Client({ connectionString: databaseUrl() });
  await c.connect();
  const { rows } = await c.query(
    `SELECT b.id, e.name AS equipment, u.email AS student, b.start_time, b.end_time, b.purpose, b.status, b.created_at
     FROM bookings b JOIN equipment e ON e.id = b.equipment_id JOIN users u ON u.id = b.student_id WHERE b.id = $1`, [id]);
  await c.end();
  return rows[0] || null;
}

async function main() {
  const [mode, idArg] = process.argv.slice(2);
  const stamp = new Date().toISOString();
  if (mode === 'create') {
    const cookie = await login();
    const start = new Date(Date.now() + 3 * 24 * 3600e3); start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 3 * 3600e3);
    const res = await fetch(`${BASE}/api/bookings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ equipment_id: 3, start_time: start.toISOString(), end_time: end.toISOString(), purpose: 'Persistence check: PWM signal measurements' })
    });
    const body = await res.json();
    console.log(`[${stamp}] POST /api/bookings -> ${res.status}`);
    console.log(JSON.stringify(body, null, 2));
    console.log('\nDatabase row:');
    console.table([await dbRow(body.id)]);
  } else if (mode === 'verify') {
    const id = Number(idArg);
    console.log(`[${stamp}] Database row for booking #${id}:`);
    console.table([await dbRow(id)]);
    const cookie = await login();
    const res = await fetch(`${BASE}/api/bookings/mine`, { headers: { Cookie: cookie } });
    const mine = (await res.json()).find((b) => b.id === id);
    console.log(`GET /api/bookings/mine -> ${res.status}; booking #${id} ${mine ? `present, status ${mine.status}` : 'MISSING'}`);
  } else {
    console.log('Usage: node tests/persistence-check.js create | verify <id>');
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
