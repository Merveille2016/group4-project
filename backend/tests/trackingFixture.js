const mongoose = require('mongoose');
const Admin = require('../models/Admin');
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

const call = (endpoint, status) => ({ data: { endpoint, method: 'POST', status } });

// Three sign ups a day before `now`:
// P finishes the form in 40s, opens the email link 2m later and reaches the
// dashboard from another browser 4m 20s after the account was made.
// Q gets an error, finishes in 90s, asks for the email again and stops. R just looks.
async function seedSignups(now = new Date()) {
  const start = now.getTime() - DAY_MS;
  const event = makeEvent(start, new Date(now.getTime() + 90 * DAY_MS));
  const p = new mongoose.Types.ObjectId();

  await Admin.collection.insertMany([
    { _id: p, email: 'p@uniguide.cm', password: 'x', createdAt: new Date(start + 40000) },
    { email: 'q@uniguide.cm', password: 'x', createdAt: new Date(start + 90000) },
  ]);
  await TrackingEvent.insertMany([
    event('P', 0, 'page_view', '/signup', { durationMs: 40000 }),
    event('P', 40, 'api_call', '/signup', call('/api/auth/register', 201)),
    event('P', 160, 'api_call', '/verify-email', call('/api/auth/verify-email', 200)),
    event('P2', 300, 'page_view', '/dashboard', { durationMs: 5000, admin: p }),

    event('Q', 0, 'page_view', '/signup', { durationMs: 90000 }),
    event('Q', 30, 'api_call', '/signup', call('/api/auth/register', 409)),
    event('Q', 90, 'api_call', '/signup', call('/api/auth/register', 201)),
    event('Q', 200, 'api_call', '/login', call('/api/auth/resend-verification', 200)),

    event('R', 0, 'page_view', '/signup', { durationMs: 8000 }),
  ]);
}

module.exports = { seedVisits, seedSignups, DAY_MS };
