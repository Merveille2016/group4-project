const Admin = require('../models/Admin');

// Old sessions stop working once tokenVersion has moved on
const protect = async (req, res, next) => {
  const account = req.session?.admin;
  if (!account) {
    return res.status(401).json({ message: 'Not authorized, please log in' });
  }

  const admin = await Admin.findById(account.id).select('tokenVersion role');
  if (!admin || admin.tokenVersion !== account.tokenVersion) {
    const message = admin ? 'Your session has ended. Please log in again.' : 'This account no longer exists';
    return req.session.destroy(() => res.status(401).json({ message }));
  }

  // The role is read fresh, so a promotion or demotion applies straight away
  if (account.role !== admin.role) req.session.admin = { ...account, role: admin.role };
  req.user = { ...account, role: admin.role };
  next();
};

// Use after protect
const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ message: 'Only admins can do this' });
  return next();
};

module.exports = { protect, requireAdmin };
