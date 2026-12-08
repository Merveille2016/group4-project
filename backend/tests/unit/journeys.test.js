const Admin = require('../../models/Admin');
const TrackingEvent = require('../../models/TrackingEvent');
const insights = require('../../services/insights');
const journeys = require('../../services/journeys');
const { connectTestDb, clearTestDb, disconnectTestDb } = require('../helpers');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

const now = new Date();
const range = insights.rangeFor(7, now);
const minutesAgo = (m) => new Date(now.getTime() - m * 60000);
const call = (endpoint, status, message) => ({ data: { endpoint, method: 'POST', status, message } });

// Jane fails to sign up anonymously, then logs in from the same browser.
// Someone else rage clicks on the home page, and a third person just looks.
async function seed() {
  const { insertedId: jane } = await Admin.collection.insertOne({ email: 'jane@uniguide.cm', name: 'Jane Doe', password: 'x' });
  const event = (sessionId, visitorId, minutes, type, path, fields = {}) => ({
    sessionId, visitorId, type, path, ts: minutesAgo(minutes), data: {}, expiresAt: new Date(now.getTime() + 3600000), ...fields,
  });
  await TrackingEvent.insertMany([
    event('session-anon1', 'visitor-v1', 50, 'page_view', '/signup', { durationMs: 30000 }),
    event('session-anon1', 'visitor-v1', 49, 'api_call', '/signup', call('/api/auth/register', 409, 'Email already in use')),
    event('session-login', 'visitor-v1', 41, 'page_view', '/login', { durationMs: 20000 }),
    event('session-login', 'visitor-v1', 40, 'api_call', '/login', { ...call('/api/auth/login', 200), admin: jane }),
    event('session-login', 'visitor-v1', 39, 'page_view', '/', { durationMs: 5000, admin: jane }),
    event('session-other', 'visitor-v2', 30, 'page_view', '/', { durationMs: 8000 }),
    event('session-other', 'visitor-v2', 29, 'rage_click', '/', { data: { target: 'button "Search"' } }),
    event('session-other', 'visitor-v2', 28, 'search', '/', { data: { query: 'astronomy', results: 0 } }),
    event('session-calm1', 'visitor-v3', 20, 'page_view', '/', { durationMs: 4000 }),
  ]);
}

test('lists the visits that had trouble, newest first, with who it was', async () => {
  await seed();
  const result = await journeys.visits(range);
  expect(result.total).toBe(2);
  expect(result.visits.map((v) => v.sessionId)).toEqual(['session-other', 'session-anon1']);

  const [other, anon] = result.visits;
  expect(other).toMatchObject({ person: null, issues: 2, pages: 1, problems: { rageClicks: 1, emptySearches: 1 } });
  expect(anon).toMatchObject({
    visitorId: 'visitor-v1',
    person: { email: 'jane@uniguide.cm', name: 'Jane Doe', matchedBy: 'browser' },
    issues: 1,
    lastPath: '/signup',
    problems: { failedCalls: 1 },
  });
  expect(anon.durationMs).toBe(60000);
});

test('"all" includes calm visits, and logged in visits are matched by the visit itself', async () => {
  await seed();
  const result = await journeys.visits(range, { filter: 'all' });
  expect(result.total).toBe(4);
  expect(result.visits.find((v) => v.sessionId === 'session-login').person).toMatchObject({ matchedBy: 'visit' });
  expect(result.visits.find((v) => v.sessionId === 'session-calm1').person).toBeNull();
});

test('lists the people who stopped before a funnel step', async () => {
  await seed();
  // Jane opened sign up and submitted, but no account was created: she stopped before step 3
  const result = await journeys.visits(range, { funnel: 'signup', stoppedAt: 2 });
  expect(result.visits.map((v) => v.sessionId).sort()).toEqual(['session-anon1', 'session-login']);
  expect((await journeys.visits(range, { funnel: 'signup', stoppedAt: 3 })).total).toBe(0);
  expect(await journeys.visits(range, { funnel: 'signup', stoppedAt: 6 })).toBeNull();
  expect(await journeys.visits(range, { funnel: 'signup' })).toBeNull();
});

test('lists the people who finished a funnel or got at least as far as a step', async () => {
  await seed();
  // Jane's login visit finished all three login steps
  expect((await journeys.visits(range, { funnel: 'login', stoppedAt: 3 })).visits.map((v) => v.sessionId)).toEqual(['session-login']);
  expect((await journeys.visits(range, { funnel: 'signup', reached: 2 })).total).toBe(2);
  expect((await journeys.visits(range, { funnel: 'signup', reached: 3 })).total).toBe(0);
  expect(await journeys.visits(range, { funnel: 'signup', reached: 0 })).toBeNull();
  expect(await journeys.visits(range, { funnel: 'nope', stoppedAt: 1 })).toBeNull();
});

test('a visit has its full timeline', async () => {
  await seed();
  const result = await journeys.visit('session-anon1');
  expect(result).toMatchObject({ sessionId: 'session-anon1', person: { email: 'jane@uniguide.cm' } });
  expect(result.events.map((e) => e.type)).toEqual(['page_view', 'api_call']);
  expect(result.events[1].data).toMatchObject({ status: 409, message: 'Email already in use' });
  expect(await journeys.visit('session-missing')).toBeNull();
  expect(await journeys.visit('bad id!')).toBeNull();
});

test('skip moves on to the next batch of visits', async () => {
  await seed();
  const all = await journeys.visits(range, { filter: 'all' });
  const rest = await journeys.visits(range, { filter: 'all', skip: 2 });
  expect(rest.total).toBe(4);
  expect(rest.visits.map((v) => v.sessionId)).toEqual(all.visits.slice(2).map((v) => v.sessionId));
  const page = await journeys.visits(range, { filter: 'all', skip: 1, limit: 2 });
  expect(page.total).toBe(4);
  expect(page.visits.map((v) => v.sessionId)).toEqual(all.visits.slice(1, 3).map((v) => v.sessionId));
});

test('lists the visits that opened a school page', async () => {
  await seed();
  await TrackingEvent.insertMany(['session-calm1', 'session-login'].map((sessionId) => ({
    sessionId, visitorId: 'visitor-any', type: 'page_view', path: '/universities/ictu', ts: minutesAgo(10), durationMs: 2000, data: {},
    expiresAt: new Date(now.getTime() + 3600000),
  })));
  const result = await journeys.visits(range, { school: 'ictu' });
  // Every visit to the school, not only the ones with trouble
  expect(result.visits.map((v) => v.sessionId).sort()).toEqual(['session-calm1', 'session-login']);
  expect(result.visits[0].school).toEqual({ firstOpened: minutesAgo(10), views: 1 });
  expect((await journeys.visits(range, { filter: 'all' })).visits[0]).not.toHaveProperty('school');
  expect((await journeys.visits(range, { school: 'nowhere' })).total).toBe(0);
});

test('time spent: overall, per feature and per person', async () => {
  await seed();
  await TrackingEvent.create({
    sessionId: 'session-other', visitorId: 'visitor-v2', type: 'page_view', path: '/universities/ictu',
    ts: minutesAgo(28), durationMs: 6000, data: {}, expiresAt: new Date(now.getTime() + 3600000),
  });
  const result = await journeys.timeSpent(range);

  // Visits: 30s, 25s, 14s and 4s; people: Jane 55s, visitor two 14s, visitor three 4s
  expect(result.totals).toEqual({
    visits: 4,
    visitors: 3,
    totalMs: 73000,
    avgPerVisitMs: 18250,
    medianPerVisitMs: 19500,
    avgPerVisitorMs: 24333,
    medianPerVisitorMs: 14000,
  });
  expect(result.features.map((f) => [f.id, f.totalMs, f.visitors])).toEqual([
    ['signup', 30000, 1], ['login', 20000, 1], ['home', 17000, 3], ['schools', 6000, 1],
  ]);
  expect(result.features.find((f) => f.id === 'home')).toMatchObject({ visits: 3, avgPerVisitMs: 5667, avgPerVisitorMs: 5667 });

  expect(result.people.total).toBe(3);
  expect(result.people.rows[0]).toMatchObject({
    visitorId: 'visitor-v1', person: { email: 'jane@uniguide.cm' }, totalMs: 55000, visits: 2, avgPerVisitMs: 27500, schoolMs: 0,
  });
  expect(result.people.rows[1]).toMatchObject({ visitorId: 'visitor-v2', totalMs: 14000, schoolMs: 6000, person: null });
  expect((await journeys.timeSpent(range, { skip: 2 })).people.rows.map((r) => r.visitorId)).toEqual(['visitor-v3']);
});

test('one person\'s visits', async () => {
  await seed();
  const result = await journeys.visits(range, { visitor: 'visitor-v1' });
  expect(result.visits.map((v) => v.sessionId).sort()).toEqual(['session-anon1', 'session-login']);
});
