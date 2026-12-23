// Sample bookings around today. Demo mode gives them to every visitor (server/demo.js).
// To add them to a freshly set-up database:  npm run db:demo
// Refuses if the database already has bookings, so it never mixes with real data.
const DAY = 864e5;

// The rows for the bookings table. `users` are rows with id and email.
function sampleBookings(users, now = new Date()) {
  const at = (days, hour) => { const d = new Date(now.getTime() + days * DAY); d.setHours(hour, 0, 0, 0); return d; };
  const idOf = Object.fromEntries(users.map((u) => [u.email, u.id]));
  // [equipment id, student email, start, end, purpose, status, reject reason]
  return [
    [3, 'student@lablink.test', at(-1, 9), at(1, 17), 'Measuring PWM output of the motor driver board for the robotics lab', 'Approved'],
    [1, 'student2@lablink.test', at(-6, 10), at(-4, 16), 'Arduino traffic light assignment for Embedded Systems', 'Returned'],
    [2, 'student@lablink.test', at(2, 10), at(2, 14), 'Graduation project: soil moisture logger prototype', 'Pending'],
    [5, 'student2@lablink.test', at(3, 9), at(3, 12), 'Distance sensing for the obstacle-avoiding car', 'Pending'],
    [7, 'student@lablink.test', at(5, 13), at(5, 18), 'Photos of circuit builds for the course portfolio', 'Pending'],
    [8, 'student2@lablink.test', at(4, 9), at(6, 17), 'Running the simulation software for the networks project', 'Rejected', 'Laptops are reserved for the midterm exam that week'],
    [6, 'student@lablink.test', at(-3, 11), at(-3, 15), 'Temperature readings for the HVAC control lab', 'Approved'] /* never returned: overdue */,
    [2, 'student2@lablink.test', at(8, 9), at(9, 17), 'Testing the sensor shield for the weather station', 'Approved']
  ].map(([item, email, start, end, purpose, status, reason], i) => {
    const decided = status !== 'Pending';
    // Asked for two days before the slot and decided a day later, but never in the future.
    const created = new Date(Math.min(start.getTime() - 2 * DAY, now.getTime() - 2 * DAY));
    return {
      id: i + 1, equipment_id: item, student_id: idOf[email], start_time: start, end_time: end, purpose, status,
      reject_reason: reason || null, decided_by: decided ? idOf['staff@lablink.test'] : null,
      decided_at: decided ? new Date(created.getTime() + DAY) : null, created_at: created
    };
  });
}

async function addDemoBookings(client) {
  const users = await client.query('SELECT id, email FROM users');
  const bookings = sampleBookings(users.rows);
  for (const b of bookings) {
    await client.query(
      `INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose, status, reject_reason, decided_by, decided_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [b.equipment_id, b.student_id, b.start_time, b.end_time, b.purpose, b.status, b.reject_reason, b.decided_by, b.decided_at, b.created_at]);
  }
  return bookings.length;
}

module.exports = { addDemoBookings, sampleBookings };

if (require.main === module) {
  require('dotenv').config({ quiet: true });
  const { Client } = require('pg');
  const { databaseUrl } = require('../server/db');
  (async () => {
    const db = new Client({ connectionString: databaseUrl() });
    await db.connect();
    const { n } = (await db.query('SELECT count(*)::int AS n FROM bookings')).rows[0];
    if (n > 0) console.log(`The database already has ${n} bookings; demo data not added.`);
    else console.log(`Added ${await addDemoBookings(db)} demo bookings.`);
    await db.end();
  })().catch((err) => { console.error(err.message); process.exit(1); });
}
