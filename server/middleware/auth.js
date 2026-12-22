// Access checks run on the server for every protected request.

function requireLogin(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Please log in first.' });
  }
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'Please log in first.' });
    }
    if (req.session.user.role !== role) {
      return res.status(403).json({ error: `Only ${role === 'staff' ? 'lab staff' : 'students'} can do this.` });
    }
    next();
  };
}

// Log a user in and answer with their details. Only these safe fields are kept: never the password hash.
// `demo` is given for one-click logins only (server/demo.js).
function startSession(req, res, next, user, demo) {
  const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role, ...(demo && { demo: true }) };
  req.session.regenerate((err) => { // new session id on login (prevents session fixation)
    if (err) return next(err);
    req.session.user = safeUser;
    if (demo) {
      req.session.cookie.maxAge = demo.maxAge;
      if (demo.sandbox) req.session.sandbox = demo.sandbox;
    }
    res.json(safeUser);
  });
}

module.exports = { requireLogin, requireRole, startSession };
