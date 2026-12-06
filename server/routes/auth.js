const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { createLoginLimiter } = require('../middleware/login-limit');

const router = express.Router();
const limiter = createLoginLimiter();

// POST /api/login  { email, password }
router.post('/login', limiter.check, async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const fields = {};
    if (!email) fields.email = 'Enter your university email.';
    if (!password) fields.password = 'Enter your password.';
    if (Object.keys(fields).length) return res.status(400).json({ error: 'Please fill in both fields.', fields });

    const { rows } = await query('SELECT id, name, email, role, password_hash FROM users WHERE email = $1', [email]);
    const user = rows[0];
    // Same message whether the email or the password is wrong, so accounts can't be guessed.
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      limiter.failed(req);
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    limiter.succeeded(req);
    const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    req.session.regenerate((err) => { // new session id on login (prevents session fixation)
      if (err) return next(err);
      req.session.user = safeUser;
      res.json(safeUser);
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/logout
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('lablink.sid');
    res.status(204).end();
  });
});

// GET /api/me
router.get('/me', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Not logged in.' });
  res.json(req.session.user);
});

module.exports = router;
