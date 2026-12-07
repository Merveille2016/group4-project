const express = require('express');
const TrackingEvent = require('../models/TrackingEvent');
const config = require('../config');
const { createRateLimiters } = require('../middleware/rateLimiters');
const { cleanBatch } = require('../services/tracking');

function createTrackingRouter({ rateLimits = config.rateLimits } = {}) {
  const router = express.Router();
  const limit = createRateLimiters(rateLimits);

  // The tracker posts plain text so the browser skips the CORS preflight
  // and the batch still goes out while the tab is closing
  router.post('/', limit.track, express.text({ limit: '32kb' }), async (req, res) => {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ message: 'The request body is not valid JSON' });
      }
    }

    const events = cleanBatch(body);
    if (!events) return res.status(400).json({ message: 'Invalid tracking batch' });

    const admin = req.session?.admin?.id;
    if (events.length > 0) {
      await TrackingEvent.insertMany(admin ? events.map((e) => ({ ...e, admin })) : events);
    }
    return res.status(204).end();
  });

  return router;
}

module.exports = { createTrackingRouter };
