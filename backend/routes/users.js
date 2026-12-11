const express = require('express');
const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const { protect, requireAdmin } = require('../middleware/authMiddleware');

const PAGE_SIZE = 10;
const ROLES = ['user', 'admin'];

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toPerson = (admin, me) => ({
  id: String(admin._id),
  name: admin.name || null,
  email: admin.email,
  role: admin.role,
  emailVerified: Boolean(admin.emailVerified),
  createdAt: admin.createdAt,
  isYou: String(admin._id) === me,
});

// Admins see every account and can move people between user and admin
function createUsersRouter() {
  const router = express.Router();
  router.use(protect, requireAdmin);

  router.get('/', async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const skip = req.query.skip === undefined ? 0 : Number(req.query.skip);
    if (!Number.isInteger(skip) || skip < 0) return res.status(400).json({ message: 'skip must be a whole number' });

    const pattern = new RegExp(escapeRegex(search), 'i');
    const filter = search ? { $or: [{ name: pattern }, { email: pattern }] } : {};
    const [total, admins] = await Promise.all([
      Admin.countDocuments(filter),
      Admin.find(filter).sort({ createdAt: -1 }).skip(skip).limit(PAGE_SIZE)
        .select('name email role emailVerified createdAt')
        .lean(),
    ]);
    return res.json({ total, users: admins.map((a) => toPerson(a, req.user.id)) });
  });

  router.put('/:id/role', async (req, res) => {
    const { role } = req.body || {};
    if (!ROLES.includes(role)) return res.status(400).json({ message: 'The role must be user or admin' });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Account not found' });

    const admin = await Admin.findById(req.params.id).select('name email role emailVerified createdAt');
    if (!admin) return res.status(404).json({ message: 'Account not found' });

    if (role !== 'admin' && admin.role === 'admin') {
      if (String(admin._id) === req.user.id) {
        return res.status(400).json({ message: 'You can’t remove your own admin role. Ask another admin to do it.' });
      }
      if (await Admin.countDocuments({ role: 'admin' }) <= 1) {
        return res.status(400).json({ message: 'There has to be at least one admin.' });
      }
    }

    admin.role = role;
    await admin.save();
    return res.json({ user: toPerson(admin, req.user.id) });
  });

  return router;
}

module.exports = { createUsersRouter, PAGE_SIZE };
