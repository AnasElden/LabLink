// TEST ONLY: runs the real LabLink app on pg-mem (in-memory PostgreSQL emulator) for
// browser checks on a machine without PostgreSQL. Data is lost when it stops, so this
// does NOT meet the persistence requirement. Use `npm start` with PostgreSQL for that.
// Run: node tests/mem-server.js
const { createApp } = require('../server/app');
const { useMemoryDatabase } = require('./mem-db');

process.env.SEED_STUDENT_PASSWORD = process.env.SEED_STUDENT_PASSWORD || 'test-student-pass';
process.env.SEED_STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD || 'test-staff-pass';

(async () => {
  await useMemoryDatabase();
  const port = process.env.PORT || 3001;
  createApp({ sessionSecret: 'mem-server-only' }).listen(port, () => console.log(`TEST server (in-memory) on http://localhost:${port}`));
})();
