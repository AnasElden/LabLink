// Checks that real PostgreSQL itself refuses bad booking rows (the last line of defence behind the API).
// Every insert runs inside a transaction that is rolled back, so nothing is saved.
//   node tests/pg/constraints-check.js
require('dotenv').config({ quiet: true });
const { Client } = require('pg');
const { databaseUrl } = require('../../server/db');

const cases = [
  ['valid row (control)', { start: 24, end: 26, purpose: 'Constraint control row', status: 'Pending' }, true],
  ['end before start', { start: 26, end: 24, purpose: 'End before start row', status: 'Pending' }, false],
  ['longer than 7 days', { start: 24, end: 24 + 7 * 24 + 1, purpose: 'Eight day booking row', status: 'Pending' }, false],
  ['purpose 9 characters', { start: 24, end: 26, purpose: 'x'.repeat(9), status: 'Pending' }, false],
  ['purpose 301 characters', { start: 24, end: 26, purpose: 'x'.repeat(301), status: 'Pending' }, false],
  ['unknown status', { start: 24, end: 26, purpose: 'Unknown status row', status: 'Booked' }, false],
  ['equipment that does not exist', { start: 24, end: 26, purpose: 'Missing equipment row', status: 'Pending', eq: 99999 }, false]
];

(async () => {
  const db = new Client({ connectionString: databaseUrl() });
  await db.connect();
  console.log(`[${new Date().toISOString()}] PostgreSQL ${(await db.query('SHOW server_version')).rows[0].server_version}: direct INSERTs, each rolled back\n`);
  let bad = 0;
  for (const [name, c, shouldPass] of cases) {
    const h = (x) => new Date(Date.now() + x * 3600e3);
    await db.query('BEGIN');
    let outcome;
    try {
      await db.query(`INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose, status)
        VALUES ($1, (SELECT id FROM users WHERE email = 'student@lablink.test'), $2, $3, $4, $5)`, [c.eq || 1, h(c.start), h(c.end), c.purpose, c.status]);
      outcome = 'accepted';
    } catch (err) {
      outcome = `refused (${err.constraint || err.code}: ${err.message.split('\n')[0]})`;
    }
    await db.query('ROLLBACK');
    const ok = (outcome === 'accepted') === shouldPass;
    if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(30)} ${outcome}`);
  }
  await db.end();
  console.log(`\n${bad ? `FAILED: ${bad}` : 'RESULT: the database refuses every invalid row'}`);
  process.exit(bad ? 1 : 0);
})().catch((err) => { console.error(err.message); process.exit(2); });
