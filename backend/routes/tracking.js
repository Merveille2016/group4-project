const express = require('express');
const TrackingEvent = require('../models/TrackingEvent');
const config = require('../config');
const { createRateLimiters } = require('../middleware/rateLimiters');
const { cleanBatch } = require('../services/tracking');

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

// The tracker posts plain text so the browser skips the CORS preflight
// and the batch still goes out while the tab is closing
function parseText(req, res, next) {
  if (typeof req.body !== 'string') return next();
  try {
    req.body = JSON.parse(req.body);
    return next();
  } catch {
    return res.status(400).json({ message: 'The request body is not valid JSON' });
  }
}

function createTrackingRouter({ rateLimits = config.rateLimits } = {}) {
  const router = express.Router();
  const limit = createRateLimiters(rateLimits);

  router.post('/', limit.track, express.text({ limit: '32kb' }), parseText, async (req, res) => {
    const body = req.body;
    const events = cleanBatch(body);
    if (!events) return res.status(400).json({ message: 'Invalid tracking batch' });

    const admin = req.session?.admin?.id;
    if (events.length > 0) {
      await TrackingEvent.insertMany(admin ? events.map((e) => ({ ...e, admin })) : events);
    }
    return res.status(204).end();
  });

  // Someone who takes back their consent: everything from their browser goes.
  // The id is random and only that browser knows it.
  router.post('/forget', limit.track, express.text({ limit: '1kb' }), parseText, async (req, res) => {
    const visitorId = req.body?.visitorId;
    if (typeof visitorId !== 'string' || !ID_PATTERN.test(visitorId)) {
      return res.status(400).json({ message: 'Invalid visitor id' });
    }
    await TrackingEvent.deleteMany({ visitorId });
    return res.status(204).end();
  });

  return router;
}

module.exports = { createTrackingRouter };
