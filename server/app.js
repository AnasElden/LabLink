// Builds the Express app (kept apart from index.js so tests can use it without listening on a port).
const path = require('path');
const express = require('express');
const session = require('express-session');

const authRoutes = require('./routes/auth');
const equipmentRoutes = require('./routes/equipment');
const bookingRoutes = require('./routes/bookings');
const { createDemoRouter } = require('./demo');

function createApp({ sessionSecret = process.env.SESSION_SECRET, sessionStore, demo } = {}) {
  if (!sessionSecret) throw new Error('SESSION_SECRET is not set. Copy .env.example to .env and fill it in.');

  const app = express();
  const production = process.env.NODE_ENV === 'production';
  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1); // hosts terminate HTTPS at a proxy in front of the app

  // Basic security headers.
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    next();
  });

  // Health check for the hosting platform.
  const startedAt = new Date().toISOString();
  app.get('/health', (req, res) => res.json({ ok: true, startedAt, ...(!production && { pid: process.pid }) }));

  app.use(express.json({ limit: '10kb' }));

  app.use(session({
    name: 'lablink.sid',
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: production, maxAge: 8 * 3600 * 1000 }
  }));

  // Changing requests must declare a JSON body. A plain HTML form from another site cannot, which blocks
  // simple CSRF. DELETE (which a form cannot send) and logout may carry no Content-Type at all;
  // if they do send one, it must be JSON as well.
  app.use('/api', (req, res, next) => {
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return next();
    const declared = Boolean(req.headers['content-type']);
    const json = declared && Boolean(req.is('application/json'));
    const mayBeEmpty = req.method === 'DELETE' || req.path === '/logout';
    if (json || (mayBeEmpty && !declared)) return next();
    return res.status(415).json({ error: 'Send the request body as application/json.' });
  });

  app.use('/api', createDemoRouter(demo)); // one-click demo accounts; does nothing unless DEMO_MODE=true
  app.use('/api', authRoutes);
  app.use('/api/equipment', equipmentRoutes);
  app.use('/api/bookings', bookingRoutes);

  app.use('/api', (req, res) => res.status(404).json({ error: 'No such API route.' }));

  app.use(express.static(path.join(__dirname, '..', 'public')));
  // Three.js for the 3D hero, served from the installed package (no CDN needed).
  app.use('/vendor/three', express.static(path.join(__dirname, '..', 'node_modules', 'three', 'build')));
  app.use('/vendor/three-addons', express.static(path.join(__dirname, '..', 'node_modules', 'three', 'examples', 'jsm')));

  // Controlled errors: bad JSON is the client's fault (400); anything else is logged and hidden (500).
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}

module.exports = { createApp };
