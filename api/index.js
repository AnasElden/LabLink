// Vercel entry point: the same Express app as server/index.js, run as one serverless function.
// vercel.json sends /api/*, /health to this function; Vercel serves public/ itself.
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const { createApp } = require('../server/app');
const { getPool } = require('../server/db');

// Sessions are stored in PostgreSQL, so a login works on whichever function instance answers.
const sessionStore = new PgStore({ pool: getPool(), tableName: 'sessions', createTableIfMissing: true });

module.exports = createApp({ sessionStore });
