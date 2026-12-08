const mongoose = require('mongoose');

// One thing a visitor did on the site, sent by the frontend tracker
const trackingEventSchema = new mongoose.Schema({
  visitorId: { type: String, required: true },
  sessionId: { type: String, required: true },
  // Set when the visitor was logged in
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
  type: { type: String, required: true },
  path: { type: String, required: true },
  ts: { type: Date, required: true },
  durationMs: Number,
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });

trackingEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
trackingEventSchema.index({ ts: 1 });
trackingEventSchema.index({ sessionId: 1, ts: 1 });
trackingEventSchema.index({ type: 1, ts: 1 });

module.exports = mongoose.model('TrackingEvent', trackingEventSchema);
