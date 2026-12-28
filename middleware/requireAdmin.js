const User = require('../models/User');

// Requires the `auth` middleware to have run first (sets req.user from JWT).
// The JWT payload only carries the user id, so the role is looked up in the DB.
async function requireAdmin(req, res, next) {
  try {
    const userId = req.user && (req.user.id || req.user._id);
    const user = userId && (await User.findById(userId).select('role'));
    if (!user || String(user.role).toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

module.exports = requireAdmin;
