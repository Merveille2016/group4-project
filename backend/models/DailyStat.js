const mongoose = require('mongoose');

// A summary of one local day. Unlike the raw events these never expire,
// so patterns across a whole year stay visible.
const dailyStatSchema = new mongoose.Schema({
  day: { type: String, required: true },
  visits: { type: Number, default: 0 },
  visitors: { type: Number, default: 0 },
  schoolViews: { type: Number, default: 0 },
  searches: { type: Number, default: 0 },
  // Visits started in each hour of the day
  hours: { type: [Number], default: () => Array(24).fill(0) },
  schools: [{ _id: false, slug: String, title: String, views: Number, visitors: Number }],
}, { versionKey: false, timestamps: { createdAt: false, updatedAt: true } });

dailyStatSchema.index({ day: 1 }, { unique: true });

module.exports = mongoose.model('DailyStat', dailyStatSchema);
