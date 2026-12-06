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

module.exports = { requireLogin, requireRole };
