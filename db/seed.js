// Creates the sample user accounts with hashed passwords.
// Run after schema.sql and seed.sql:  npm run seed
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { query, getPool } = require('../server/db');

async function seedUsers(q = query) {
  const users = [
    { name: 'Sample Student', email: 'student@lablink.test', role: 'student', password: process.env.SEED_STUDENT_PASSWORD },
    { name: 'Second Student', email: 'student2@lablink.test', role: 'student', password: process.env.SEED_STUDENT_PASSWORD },
    { name: 'Sample Staff', email: 'staff@lablink.test', role: 'staff', password: process.env.SEED_STAFF_PASSWORD }
  ];
  for (const u of users) {
    if (!u.password) throw new Error('Set SEED_STUDENT_PASSWORD and SEED_STAFF_PASSWORD in .env first.');
    const hash = await bcrypt.hash(u.password, 10);
    await q(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name, role = EXCLUDED.role`,
      [u.name, u.email, hash, u.role]
    );
  }
  return users.length;
}

if (require.main === module) {
  seedUsers()
    .then((n) => { console.log(`Seeded ${n} users.`); return getPool().end(); })
    .catch((err) => { console.error(err.message); process.exit(1); });
}

module.exports = { seedUsers };
