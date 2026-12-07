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

const field = (name, durationMs, data = {}) => ({ durationMs, data: { field: name, inputs: 5, deletes: 0, ...data } });
const mismatch = { invalid: true, message: 'Passwords do not match.' };

// F1 signs up after fixing "Confirm password". F2 gives up there. F3 gets
// past the password but gives up at the code. F4 types in the home search.
async function seedFields(now = new Date()) {
  const event = makeEvent(now.getTime() - DAY_MS, new Date(now.getTime() + 90 * DAY_MS));

  await TrackingEvent.insertMany([
    event('F1', 0, 'field', '/signup', field('Full name', 3000)),
    event('F1', 4, 'field', '/signup', field('Email', 5000)),
    event('F1', 10, 'field', '/signup', field('Password', 6000)),
    event('F1', 17, 'field', '/signup', field('Confirm password', 9000, { deletes: 4, ...mismatch })),
    event('F1', 30, 'field', '/signup', field('Confirm password', 3000)),
    event('F1', 40, 'api_call', '/signup', call('/api/auth/register', 201)),

    event('F2', 100, 'field', '/signup', field('Full name', 2000)),
    event('F2', 103, 'field', '/signup', field('Email', 4000)),
    event('F2', 108, 'field', '/signup', field('Password', 5000)),
    event('F2', 114, 'field', '/signup', field('Confirm password', 12000, { deletes: 6, ...mismatch })),

    event('F3', 200, 'field', '/login', field('Email', 2000)),
    event('F3', 203, 'field', '/login', field('Password', 3000)),
    event('F3', 207, 'api_call', '/login', call('/api/auth/login', 200)),
    event('F3', 209, 'field', '/login', field('Code', 8000, { deletes: 2 })),
    event('F3', 215, 'api_call', '/login', call('/api/auth/2fa/verify', 400)),
    event('F3', 215, 'form_error', '/login', { data: { field: 'Code', message: 'That code is not right. Please try again.' } }),

    event('F4', 300, 'field', '/', field('Filter universities', 4000)),
  ]);
}

// Yesterday and the day before, at noon UTC so no visit crosses midnight.
// V1 opens ICTU twice on two days and UB once, V2 opens ICTU, V4 hits a bad link.
async function seedSchools(now = new Date()) {
  const yesterday = new Date(now.getTime() - DAY_MS);
  const noon = Date.UTC(yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate(), 12);
  const expiresAt = new Date(now.getTime() + 90 * DAY_MS);
  const event = makeEvent(noon, expiresAt);
  const earlier = makeEvent(noon - DAY_MS, expiresAt);
  const view = (title, durationMs, data = {}) => ({ durationMs, data: { title, ...data } });

  await TrackingEvent.insertMany([
    earlier('S3', 0, 'page_view', '/universities/ictu', { ...view('ICTU', 40000), visitorId: 'visitor-V1' }),
    event('S1', 0, 'page_view', '/universities/ictu', { ...view('ICTU', 30000), visitorId: 'visitor-V1' }),
    event('S1', 60, 'page_view', '/universities/ictu', { ...view('ICTU', 10000, { resumed: true }), visitorId: 'visitor-V1' }),
    event('S1', 80, 'page_view', '/universities/ub', { ...view('UB', 20000), visitorId: 'visitor-V1' }),
    event('S2', 0, 'page_view', '/universities/ictu', { ...view('ICTU', 60000), visitorId: 'visitor-V2' }),
    event('S4', 100, 'page_view', '/universities/nope', { ...view('School not found', 2000), visitorId: 'visitor-V4' }),
  ]);
}

module.exports = { seedVisits, seedSignups, seedFields, seedSchools, DAY_MS };
