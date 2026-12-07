const express = require('express');
const University = require('../models/University');
const { protect } = require('../middleware/authMiddleware');
const { parseUniversity } = require('../services/universityInput');

const NOT_FOUND = 'School not found';
const DUPLICATE = 'Another school already uses this URL name. Pick a different one.';

const isDuplicateKey = (err) => err?.code === 11000;

function createUniversitiesRouter() {
  const router = express.Router();

  // Public: the landing page reads the list from here
  router.get('/', async (req, res) => {
    const universities = await University.find().sort({ createdAt: 1, _id: 1 });
    res.json({ universities });
  });

  router.get('/:slug', async (req, res) => {
    const university = await University.findOne({ slug: req.params.slug });
    if (!university) return res.status(404).json({ message: NOT_FOUND });
    return res.json({ university });
  });

  router.post('/', protect, async (req, res) => {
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

  router.put('/:slug', protect, async (req, res) => {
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

  router.delete('/:slug', protect, async (req, res) => {
    const university = await University.findOneAndDelete({ slug: req.params.slug });
    if (!university) return res.status(404).json({ message: NOT_FOUND });
    return res.json({ message: `${university.short} was removed` });
  });

  return router;
}

module.exports = { createUniversitiesRouter };
