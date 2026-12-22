// Sample bookings, and the reset that demo mode uses to put them back (server/demo.js).
// To add only the bookings to a freshly set-up database:  npm run db:demo
// Refuses if the database already has bookings, so it never mixes with real data.
const DAY = 864e5;

// Realistic bookings around `now`, so a demo always has something current to show.
// [equipment id, student email, start, end, purpose, status, reject reason]
function sampleBookings(now) {
  const at = (days, hour, min = 0) => { const d = new Date(now.getTime() + days * DAY); d.setHours(hour, min, 0, 0); return d; };
  return [
    [3, 'student@lablink.test', at(-1, 9), at(1, 17), 'Measuring PWM output of the motor driver board for the robotics lab', 'Approved'],
    [1, 'student2@lablink.test', at(-6, 10), at(-4, 16), 'Arduino traffic light assignment for Embedded Systems', 'Returned'],
    [2, 'student@lablink.test', at(2, 10), at(2, 14), 'Graduation project: soil moisture logger prototype', 'Pending'],
    [5, 'student2@lablink.test', at(3, 9), at(3, 12), 'Distance sensing for the obstacle-avoiding car', 'Pending'],
    [7, 'student@lablink.test', at(5, 13), at(5, 18), 'Photos of circuit builds for the course portfolio', 'Pending'],
    [8, 'student2@lablink.test', at(4, 9), at(6, 17), 'Running the simulation software for the networks project', 'Rejected', 'Laptops are reserved for the midterm exam that week'],
    [6, 'student@lablink.test', at(-3, 11), at(-3, 15), 'Temperature readings for the HVAC control lab', 'Returned'],
    [2, 'student2@lablink.test', at(8, 9), at(9, 17), 'Testing the sensor shield for the weather station', 'Approved']
  ];
}

async function addDemoBookings(client, now = new Date()) {
  const users = await client.query('SELECT id, email FROM users');
  const idOf = Object.fromEntries(users.rows.map((u) => [u.email, u.id]));
  const bookings = sampleBookings(now);
  for (const [item, email, start, end, purpose, status, reason] of bookings) {
    const decided = status !== 'Pending';
    // Asked for two days before the slot and decided a day later, but never in the future.
    const created = new Date(Math.min(start.getTime() - 2 * DAY, now.getTime() - 2 * DAY));
    await client.query(
      `INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose, status, reject_reason, decided_by, decided_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [item, idOf[email], start, end, purpose, status, reason || null, decided ? idOf['staff@lablink.test'] : null,
        decided ? new Date(created.getTime() + DAY) : null, created]);
  }
  return bookings.length;
}

// Mark a database as a demo: remember its catalog and add the sample bookings.
// Demo mode deletes every booking at each reset, so a database that already has some is refused.
async function prepareDemo(client, now = new Date()) {
  const { n } = (await client.query('SELECT count(*)::int AS n FROM bookings')).rows[0];
  if (n > 0) {
    throw new Error(`DEMO_MODE is on, but this database already has ${n} booking(s) and a demo deletes them at every reset. `
      + 'Set DEMO_DATABASE to a new name to give the demo its own database, or erase this one with: npm run db:setup -- --reset');
  }
  const catalog = await client.query('SELECT id, name, category, lab_location, description, under_maintenance FROM equipment ORDER BY id');
  await client.query(`CREATE TABLE demo_state (
    id       INT PRIMARY KEY CHECK (id = 1), -- one row
    catalog  JSONB NOT NULL,                 -- the equipment to put back
    reset_at TIMESTAMPTZ NOT NULL,           -- when the data was last put back
    used_at  TIMESTAMPTZ                     -- when a visitor last used it (NULL: not since the reset)
  )`);
  await client.query('INSERT INTO demo_state (id, catalog, reset_at) VALUES (1, $1, $2)', [JSON.stringify(catalog.rows), now]);
  return addDemoBookings(client, now);
}

// Put a demo database back to how prepareDemo left it. Call it inside a transaction.
// Accounts are kept, so visitors stay logged in. Items keep their ids, so links keep working.
async function resetDemo(client, now = new Date()) {
  // The same row lock a new booking takes, so one that is being saved finishes first.
  await client.query('SELECT id FROM equipment ORDER BY id FOR UPDATE');
  await client.query('DELETE FROM bookings');
  await client.query('DELETE FROM equipment');
  const { catalog } = (await client.query('SELECT catalog FROM demo_state WHERE id = 1')).rows[0];
  for (const e of catalog) {
    await client.query(
      `INSERT INTO equipment (id, name, category, lab_location, description, under_maintenance) VALUES ($1, $2, $3, $4, $5, $6)`,
      [e.id, e.name, e.category, e.lab_location, e.description, e.under_maintenance]);
  }
  await addDemoBookings(client, now);
  await client.query('UPDATE demo_state SET reset_at = $1, used_at = NULL WHERE id = 1', [now]);
}

module.exports = { addDemoBookings, prepareDemo, resetDemo };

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
