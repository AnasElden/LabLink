// Slows down password guessing: after MAX_FAILS wrong passwords for the same email from the same
// IP address within WINDOW_MS, further login attempts get 429 until the window has passed.
// A successful login clears the counter. Kept in memory: fine for one server process;
// with several instances this would move to PostgreSQL or Redis (see docs/security.md).
const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;

function createLoginLimiter({ maxFails = MAX_FAILS, windowMs = WINDOW_MS, now = () => Date.now() } = {}) {
  const fails = new Map(); // key -> { count, first }

  const keyOf = (req) => `${req.ip}|${typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''}`;

  function current(key) {
    const entry = fails.get(key);
    if (entry && now() - entry.first > windowMs) { fails.delete(key); return null; }
    return entry || null;
  }

  return {
    // Middleware: refuse before the password is even checked.
    check(req, res, next) {
      const entry = current(keyOf(req));
      if (entry && entry.count >= maxFails) {
        const retry = Math.ceil((entry.first + windowMs - now()) / 1000);
        res.set('Retry-After', String(retry));
        return res.status(429).json({ error: `Too many failed attempts. Try again in ${Math.ceil(retry / 60)} minute(s).` });
      }
      next();
    },
    failed(req) {
      const key = keyOf(req);
      const entry = current(key);
      if (entry) entry.count++;
      else fails.set(key, { count: 1, first: now() });
      if (fails.size > 10000) fails.delete(fails.keys().next().value); // bound memory
    },
    succeeded(req) { fails.delete(keyOf(req)); }
  };
}

module.exports = { createLoginLimiter, MAX_FAILS, WINDOW_MS };
