const config = require('../config');

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DURATION_MS = 6 * 60 * 60 * 1000;

const text = (max) => (value) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined);
const count = (max) => (value) => (Number.isInteger(value) && value >= 0 && value <= max ? value : undefined);
const flag = (value) => (value === true ? true : undefined);
// Query strings and hashes are dropped so nothing typed into a URL is kept
const sitePath = (value) => (typeof value === 'string' && value.startsWith('/') ? value.split(/[?#]/)[0].slice(0, 200) : undefined);
const apiPath = (value) => {
  const path = sitePath(value);
  return path?.startsWith('/api/') ? path : undefined;
};

// The data fields each event type may carry; anything else is dropped
const EVENT_FIELDS = {
  page_view: { from: sitePath, resumed: flag, title: text(80) },
  section_view: { section: text(60) },
  search: { query: text(100), field: text(60), region: text(20), results: count(10000) },
  rage_click: { target: text(120) },
  dead_click: { target: text(120) },
  api_call: { endpoint: apiPath, method: text(10), status: count(599), message: text(150) },
  js_error: { message: text(200) },
  // Fields are named by their label; what people type is never sent
  field: { field: text(80), inputs: count(100000), deletes: count(100000), invalid: flag, message: text(200) },
  form_error: { field: text(80), message: text(200) },
};
const TIMED = new Set(['page_view', 'section_view', 'field']);
const REQUIRED = { section_view: 'section', field: 'field', form_error: 'message' };

// Client clocks can be wrong, so far off times are replaced with the server's
function eventTime(value, now) {
  const time = new Date(value);
  const ms = time.getTime();
  if (!Number.isFinite(ms) || ms < now.getTime() - DAY_MS || ms > now.getTime() + 5 * 60 * 1000) return now;
  return time;
}

function cleanEvent(event, now) {
  if (!event || typeof event !== 'object' || !Object.hasOwn(EVENT_FIELDS, event.type)) return null;
  const path = sitePath(event.path);
  if (!path) return null;

  const data = {};
  Object.entries(EVENT_FIELDS[event.type]).forEach(([key, clean]) => {
    const value = clean(event.data?.[key]);
    if (value !== undefined) data[key] = value;
  });
  if (REQUIRED[event.type] && !data[REQUIRED[event.type]]) return null;

  const doc = { type: event.type, path, ts: eventTime(event.ts, now), data };
  if (TIMED.has(event.type)) {
    const durationMs = count(MAX_DURATION_MS)(Math.round(event.durationMs));
    if (durationMs === undefined) return null;
    doc.durationMs = durationMs;
  }
  return doc;
}

// Returns the documents to save, or null when the batch itself is malformed.
// Bad events inside a good batch are skipped rather than failing the rest.
function cleanBatch(body, now = new Date()) {
  if (!body || typeof body !== 'object') return null;
  const { visitorId, sessionId, events } = body;
  if (typeof visitorId !== 'string' || !ID_PATTERN.test(visitorId)) return null;
  if (typeof sessionId !== 'string' || !ID_PATTERN.test(sessionId)) return null;
  if (!Array.isArray(events) || events.length === 0 || events.length > config.tracking.maxBatch) return null;

  const expiresAt = new Date(now.getTime() + config.tracking.retentionDays * DAY_MS);
  return events
    .map((event) => cleanEvent(event, now))
    .filter(Boolean)
    .map((doc) => ({ ...doc, visitorId, sessionId, expiresAt }));
}

module.exports = { cleanBatch };
