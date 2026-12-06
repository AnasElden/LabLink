// TEST ONLY: runs the real LabLink app on pg-mem (in-memory PostgreSQL emulator) for
// browser checks on a machine without PostgreSQL. Data is lost when it stops, so this
// does NOT meet the persistence requirement. Use `npm start` with PostgreSQL for that.
// Run: node tests/mem-server.js
const fs = require('fs');
const path = require('path');
const { newDb } = require('pg-mem');
const db = require('../server/db');
const { createApp } = require('../server/app');
const { seedUsers } = require('../db/seed');

process.env.SEED_STUDENT_PASSWORD = process.env.SEED_STUDENT_PASSWORD || 'test-student-pass';
process.env.SEED_STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD || 'test-staff-pass';

(async () => {
  const mem = newDb();
  mem.public.registerFunction({ name: 'now', returns: 'timestamptz', implementation: () => new Date(), impure: true });
  mem.public.registerFunction({ name: 'char_length', args: ['varchar'], returns: 'int', implementation: (s) => s.length });
  const { Pool } = mem.adapters.createPg();
  db.setPool(new Pool());
  const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8')
    .replace(/,\s*CHECK \(end_time - start_time <= INTERVAL '7 days'\)/, '');
  await db.query(schema);
  await db.query(fs.readFileSync(path.join(__dirname, '..', 'db', 'seed.sql'), 'utf8'));
  await seedUsers();
  const port = process.env.PORT || 3001;
  createApp({ sessionSecret: 'mem-server-only' }).listen(port, () => console.log(`TEST server (in-memory) on http://localhost:${port}`));
})();
