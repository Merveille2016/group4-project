const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  courses: { type: [{ type: String, trim: true, maxlength: 300 }], default: [] },
}, { _id: false });

const universitySchema = new mongoose.Schema({
  // Used in the page URL (/universities/<slug>)
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9]+(-[a-z0-9]+)*$/ },
  short: { type: String, required: true, trim: true, maxlength: 30 },
  name: { type: String, required: true, trim: true, maxlength: 200 },
  altName: { type: String, trim: true, maxlength: 200, default: null },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  region: { type: String, trim: true, maxlength: 100, default: null },
  location: { type: String, trim: true, maxlength: 300, default: null },
  branches: { type: String, trim: true, maxlength: 500, default: null },
  // null when the school has no working site; websiteNote says why
  website: { type: String, trim: true, maxlength: 300, default: null },
  websiteNote: { type: String, trim: true, maxlength: 200, default: null },
  phone: { type: String, trim: true, maxlength: 200, default: null },
  departments: { type: [departmentSchema], default: [] },
  // A suspended school is hidden from the public site but kept so it can be restored
  suspended: { type: Boolean, default: false },
  suspendedAt: { type: Date, default: null },
  suspendedReason: { type: String, trim: true, maxlength: 300, default: null },
}, {
  timestamps: true,
  toJSON: {
    versionKey: false,
    transform(doc, ret) {
      delete ret._id;
      return ret;
    },
  },
});

module.exports = mongoose.model('University', universitySchema);
