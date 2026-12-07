const mongoose = require('mongoose');
const TrackingEvent = require('../models/TrackingEvent');

const DAY_MS = 24 * 60 * 60 * 1000;

function makeEvent(start, expiresAt) {
  return (session, seconds, type, path, fields = {}) => ({
    visitorId: `visitor-${session}`,
    sessionId: `session-${session}`,
    ts: new Date(start + seconds * 1000),
    type,
    path,
    data: {},
    expiresAt,
    ...fields,
  });
}

const loginCall = (status, message) => ({ data: { endpoint: '/api/auth/login', method: 'POST', status, message } });

// Four visits a day before `now`:
// A: home, searches, opens a school. B: searches badly and leaves angry.
// C: fails to log in twice then manages. D: fails once and gives up.
async function seedVisits(now = new Date()) {
  const admin = new mongoose.Types.ObjectId();
  const event = makeEvent(now.getTime() - DAY_MS, new Date(now.getTime() + 90 * DAY_MS));

  await TrackingEvent.insertMany([
    event('A', 0, 'page_view', '/', { durationMs: 30000 }),
    event('A', 1, 'section_view', '/', { durationMs: 20000, data: { section: 'home' } }),
    event('A', 10, 'search', '/', { data: { query: 'nursing', results: 3 } }),
    event('A', 30, 'page_view', '/universities/ictu', { durationMs: 60000, data: { from: '/' } }),
    event('A', 31, 'section_view', '/universities/ictu', { durationMs: 50000, data: { section: 'school-hero' } }),

    event('B', 0, 'page_view', '/', { durationMs: 10000 }),
    event('B', 2, 'search', '/', { data: { query: 'zzz', results: 0 } }),
    event('B', 5, 'search', '/', { data: { query: 'Nursing', results: 3 } }),
    event('B', 7, 'rage_click', '/', { data: { target: 'button "Search"' } }),

    event('C', 0, 'page_view', '/login', { durationMs: 40000 }),
    event('C', 10, 'api_call', '/login', loginCall(400, 'Invalid email or password')),
    event('C', 20, 'api_call', '/login', loginCall(400, 'Invalid email or password')),
    event('C', 30, 'api_call', '/login', { ...loginCall(200), admin }),
    event('C', 40, 'page_view', '/', { durationMs: 5000, admin, data: { from: '/login' } }),

    event('D', 0, 'page_view', '/login', { durationMs: 20000 }),
    event('D', 15, 'api_call', '/login', loginCall(400, 'Invalid email or password')),
    event('D', 60, 'page_view', '/login', { durationMs: 10000, data: { resumed: true } }),

    // Outside a 7 day range
    { ...event('E', 0, 'page_view', '/', { durationMs: 1000 }), ts: new Date(now.getTime() - 30 * DAY_MS) },
  ]);
}

module.exports = { seedVisits, DAY_MS };
