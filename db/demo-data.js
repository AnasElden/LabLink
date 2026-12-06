// Realistic sample bookings for demos and report screenshots (relative to today).
// Run on a freshly set-up database:  npm run db:setup && npm run db:demo
// Refuses if the database already has bookings, so it never mixes with real data.
require('dotenv').config({ quiet: true });
const { Client } = require('pg');

const day = 864e5;
const at = (days, hour, min = 0) => { const d = new Date(Date.now() + days * day); d.setHours(hour, min, 0, 0); return d; };

// [equipment id, student email, start, end, purpose, status, reject reason]
const BOOKINGS = [
  [3, 'student@lablink.test', at(-1, 9), at(1, 17), 'Measuring PWM output of the motor driver board for the robotics lab', 'Approved'],
  [1, 'student2@lablink.test', at(-6, 10), at(-4, 16), 'Arduino traffic light assignment for Embedded Systems', 'Returned'],
  [2, 'student@lablink.test', at(2, 10), at(2, 14), 'Graduation project: soil moisture logger prototype', 'Pending'],
  [5, 'student2@lablink.test', at(3, 9), at(3, 12), 'Distance sensing for the obstacle-avoiding car', 'Pending'],
  [7, 'student@lablink.test', at(5, 13), at(5, 18), 'Photos of circuit builds for the course portfolio', 'Pending'],
  [8, 'student2@lablink.test', at(4, 9), at(6, 17), 'Running the simulation software for the networks project', 'Rejected', 'Laptops are reserved for the midterm exam that week'],
  [6, 'student@lablink.test', at(-3, 11), at(-3, 15), 'Temperature readings for the HVAC control lab', 'Returned'],
  [2, 'student2@lablink.test', at(8, 9), at(9, 17), 'Testing the sensor shield for the weather station', 'Approved']
];

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const n = (await db.query('SELECT count(*)::int AS n FROM bookings')).rows[0].n;
  if (n > 0) { console.log(`The database already has ${n} bookings; demo data not added.`); await db.end(); return; }
  const staff = (await db.query("SELECT id FROM users WHERE email = 'staff@lablink.test'")).rows[0].id;
  for (const [eq, email, start, end, purpose, status, reason] of BOOKINGS) {
    const decided = status !== 'Pending';
    await db.query(
      `INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose, status, reject_reason, decided_by, decided_at, created_at)
       VALUES ($1, (SELECT id FROM users WHERE email = $2), $3, $4, $5, $6, $7, $8, $9, $10)`,
      [eq, email, start, end, purpose, status, reason || null, decided ? staff : null,
        decided ? new Date(start.getTime() - day) : null, new Date(start.getTime() - 2 * day)]);
  }
  console.log(`Added ${BOOKINGS.length} demo bookings.`);
  await db.end();
})().catch((err) => { console.error(err.message); process.exit(1); });
