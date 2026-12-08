const express = require('express');
const University = require('../models/University');
const { protect, requireAdmin } = require('../middleware/authMiddleware');
const { parseUniversity } = require('../services/universityInput');

const NOT_FOUND = 'School not found';
const DUPLICATE = 'Another school already uses this URL name. Pick a different one.';
const REASON_MAX = 300;

// Older documents have no suspended field, so match "not true" rather than "false"
const ACTIVE = { suspended: { $ne: true } };

const isDuplicateKey = (err) => err?.code === 11000;

// Changes whenever a school is added, edited, suspended or removed, so open
// pages can check cheaply whether their list is out of date
async function listVersion() {
  const [stats] = await University.aggregate([{ $group: { _id: null, count: { $sum: 1 }, last: { $max: '$updatedAt' } } }]);
  return stats ? `${stats.count}-${stats.last?.getTime() ?? 0}` : '0-0';
}

// ?includeSuspended=true is for the dashboard, so it needs an admin
const wantsSuspended = (req) => req.query.includeSuspended === 'true';
const protectIfSuspended = (req, res, next) => (wantsSuspended(req)
  ? protect(req, res, () => requireAdmin(req, res, next))
  : next());

function createUniversitiesRouter() {
  const router = express.Router();

  // Public: the landing page reads the list from here
  router.get('/', protectIfSuspended, async (req, res) => {
    const filter = wantsSuspended(req) ? {} : ACTIVE;
    const [universities, version] = await Promise.all([University.find(filter).sort({ createdAt: 1, _id: 1 }), listVersion()]);
    res.json({ universities, version });
  });

  // Asked every few seconds by every open page, so it only returns the version
  router.get('/version', async (req, res) => {
    res.json({ version: await listVersion() });
  });

  router.get('/:slug', protectIfSuspended, async (req, res) => {
    const filter = wantsSuspended(req) ? { slug: req.params.slug } : { slug: req.params.slug, ...ACTIVE };
    const university = await University.findOne(filter);
    if (!university) return res.status(404).json({ message: NOT_FOUND });
    return res.json({ university });
  });

  router.post('/', protect, requireAdmin, async (req, res) => {
    const { data, error } = parseUniversity(req.body);
    if (error) return res.status(400).json({ message: error });

    try {
      const university = await University.create(data);
      return res.status(201).json({ university });
    } catch (err) {
      if (isDuplicateKey(err)) return res.status(409).json({ message: DUPLICATE });
      throw err;
    }
  });

  // Editing keeps the suspended state: parseUniversity never sets those fields
  router.put('/:slug', protect, requireAdmin, async (req, res) => {
    const { data, error } = parseUniversity(req.body);
    if (error) return res.status(400).json({ message: error });

    try {
      const university = await University.findOneAndUpdate(
        { slug: req.params.slug },
        data,
        { returnDocument: 'after', runValidators: true },
      );
      if (!university) return res.status(404).json({ message: NOT_FOUND });
      return res.json({ university });
    } catch (err) {
      if (isDuplicateKey(err)) return res.status(409).json({ message: DUPLICATE });
      throw err;
    }
  });

  router.post('/:slug/suspend', protect, requireAdmin, async (req, res) => {
    const raw = req.body?.reason;
    if (raw !== undefined && raw !== null && typeof raw !== 'string') {
      return res.status(400).json({ message: 'reason must be text' });
    }
    const reason = raw?.trim() || null;
    if (reason && reason.length > REASON_MAX) {
      return res.status(400).json({ message: `reason must be ${REASON_MAX} characters or fewer` });
    }

    const university = await University.findOne({ slug: req.params.slug });
    if (!university) return res.status(404).json({ message: NOT_FOUND });
    if (university.suspended) return res.status(409).json({ message: `${university.short} is already suspended` });

    university.set({ suspended: true, suspendedAt: new Date(), suspendedReason: reason });
    await university.save();
    return res.json({ university });
  });

  router.post('/:slug/reactivate', protect, requireAdmin, async (req, res) => {
    const university = await University.findOne({ slug: req.params.slug });
    if (!university) return res.status(404).json({ message: NOT_FOUND });
    if (!university.suspended) return res.status(409).json({ message: `${university.short} is not suspended` });

    university.set({ suspended: false, suspendedAt: null, suspendedReason: null });
    await university.save();
    return res.json({ university });
  });

  router.delete('/:slug', protect, requireAdmin, async (req, res) => {
    const university = await University.findOneAndDelete({ slug: req.params.slug });
    if (!university) return res.status(404).json({ message: NOT_FOUND });
    return res.json({ message: `${university.short} was removed` });
  });

  return router;
}

module.exports = { createUniversitiesRouter };
