const insights = require('../../services/insights');
const mongoose = require('mongoose');
const TrackingEvent = require('../../models/TrackingEvent');
const { connectTestDb, clearTestDb, disconnectTestDb } = require('../helpers');
const { seedVisits, seedSignups, seedFields, seedSchools, DAY_MS } = require('../trackingFixture');

beforeAll(connectTestDb);
beforeEach(() => seedVisits(now));
afterEach(clearTestDb);
afterAll(disconnectTestDb);

const now = new Date();
const range = insights.rangeFor(7, now);

test('overview counts visits, visitors and logged in visits', async () => {
  const result = await insights.overview(range);
  expect(result).toMatchObject({ sessions: 4, visitors: 4, loggedInSessions: 1, pageViews: 6 });
  expect(result.medianSessionMs).toBeGreaterThanOrEqual(30000);
  expect(result.medianSessionMs).toBeLessThanOrEqual(45000);
});

test('overview of an empty range is all zeros', async () => {
  const result = await insights.overview(insights.rangeFor(1, new Date(now.getTime() - 10 * DAY_MS)));
  expect(result).toEqual({ sessions: 0, visitors: 0, loggedInSessions: 0, pageViews: 0, medianSessionMs: null });
});

test('page times group school pages and add up resumed time', async () => {
  const { pages } = await insights.pageTimes(range);
  const byPage = Object.fromEntries(pages.map((p) => [p.page, p]));

  expect(pages.map((p) => p.page)).toEqual(['/', '/login', insights.SCHOOL_PAGE]);
  expect(byPage['/']).toMatchObject({ sessions: 3, views: 3, totalMs: 45000, exits: 2, exitRate: 66.7 });
  expect(byPage['/login']).toMatchObject({ sessions: 2, views: 2, totalMs: 70000, exits: 1, exitRate: 50 });
  expect(byPage[insights.SCHOOL_PAGE]).toMatchObject({ sessions: 1, views: 1, medianMs: 60000, exits: 1 });
});

test('section times can be limited to one page', async () => {
  const { sections } = await insights.sectionTimes(range, { page: insights.SCHOOL_PAGE });
  expect(sections).toEqual([
    { page: insights.SCHOOL_PAGE, section: 'school-hero', sessions: 1, medianMs: 50000, totalMs: 50000 },
  ]);
  expect((await insights.sectionTimes(range)).sections).toHaveLength(2);
});

test('searches find popular and empty queries regardless of case', async () => {
  expect(await insights.searches(range)).toEqual({
    searches: 3,
    sessions: 2,
    noResults: 1,
    noResultRate: 33.3,
    topQueries: [{ query: 'nursing', searches: 2, noResults: 0 }, { query: 'zzz', searches: 1, noResults: 1 }],
    noResultQueries: [{ query: 'zzz', searches: 1 }],
  });
});

test('frustration counts clicks and failed submits', async () => {
  const result = await insights.frustration(range);
  expect(result).toMatchObject({
    sessionsAffected: 3,
    rageClicks: { events: 1, sessions: 1 },
    deadClicks: { events: 0, sessions: 0 },
    failedRequests: { events: 3, sessions: 2 },
  });
  expect(result.topClicks).toEqual([{ type: 'rage_click', page: '/', target: 'button "Search"', events: 1, sessions: 1 }]);
  expect(result.topFailedRequests).toEqual([{
    endpoint: '/api/auth/login', status: 400, message: 'Invalid email or password', events: 3, sessions: 2,
  }]);
});

test('problem pages put the most trouble per visit first', async () => {
  const { pages } = await insights.problemPages(range);
  expect(pages.map((p) => [p.page, p.issuesPerSession])).toEqual([
    ['/login', 1.5],
    ['/', 0.33],
    [insights.SCHOOL_PAGE, 0],
  ]);
  expect(pages[0]).toMatchObject({ failedRequests: 3, exitRate: 50 });
});

test('funnels follow each visit through the steps in order', async () => {
  const { funnels } = await insights.funnels(range);
  const steps = (id) => funnels.find((f) => f.id === id).steps;
  const counts = (id) => steps(id).map((s) => s.count);

  expect(counts('findSchool')).toEqual([3, 1]);
  expect(steps('findSchool')[1]).toMatchObject({ ofPrevious: 33.3, medianMsFromPrevious: 30000 });

  // A's first search had results, so it finishes two steps at once
  expect(counts('search')).toEqual([2, 2, 1]);
  expect(steps('search')[1].medianMsFromPrevious).toBe(1500);

  expect(counts('login')).toEqual([2, 2, 1]);
  expect(steps('login')[2]).toMatchObject({ ofPrevious: 50, ofStart: 50 });

  expect(counts('signup')).toEqual([0, 0, 0, 0, 0]);
  expect(steps('signup')[1].ofPrevious).toBe(0);
});

describe('signupTiming', () => {
  test('times the form per browser and the dashboard per account', async () => {
    await clearTestDb();
    await seedSignups(now);
    expect(await insights.signupTiming(range)).toEqual({
      form: { opened: 3, count: 2, medianMs: 65000, p90Ms: 90000 },
      emailLink: { count: 1, medianMs: 120000, p90Ms: 120000 },
      resends: 1,
      dashboard: { accounts: 2, count: 1, medianMs: 260000, p90Ms: 260000 },
    });
  });

  test('accounts made before the range are left out', async () => {
    await clearTestDb();
    await seedSignups(now);
    const { form, dashboard } = await insights.signupTiming({ since: new Date(now.getTime() - DAY_MS + 60000), until: now });
    expect(dashboard).toMatchObject({ accounts: 1, count: 0, medianMs: null });
    expect(form).toMatchObject({ opened: 0, count: 0 });
  });
});

test('a login page view sent after logging in is not the login itself', async () => {
  await clearTestDb();
  const admin = new mongoose.Types.ObjectId();
  const at = (s) => new Date(now.getTime() - 60000 + s * 1000);
  const base = { visitorId: 'visitor-x', sessionId: 'session-x', expiresAt: new Date(now.getTime() + DAY_MS) };
  await TrackingEvent.insertMany([
    { ...base, type: 'page_view', path: '/login', ts: at(0), durationMs: 30000, admin },
    { ...base, type: 'api_call', path: '/login', ts: at(10), data: { endpoint: '/api/auth/login', method: 'POST', status: 400 } },
  ]);
  const { funnels } = await insights.funnels(range);
  expect(funnels.find((f) => f.id === 'login').steps.map((s) => s.count)).toEqual([1, 1, 0]);
});

describe('fields', () => {
  test('finds the fields people struggle with and where they stop', async () => {
    await clearTestDb();
    await seedFields(now);
    const { forms } = await insights.fields(range);
    const form = (page) => forms.find((f) => f.page === page);

    expect(forms[0]).toMatchObject({ page: '/signup', sessions: 2, abandoned: 1 });
    expect(form('/signup').fields[0]).toEqual({
      field: 'Confirm password',
      focuses: 3,
      sessions: 2,
      medianMs: 9000,
      deletes: 10,
      errors: 2,
      topErrors: [{ message: 'Passwords do not match.', count: 2 }],
      abandoned: 1,
    });
    expect(form('/login')).toMatchObject({ sessions: 1, abandoned: 1 });
    expect(form('/login').fields[0]).toMatchObject({ field: 'Code', errors: 1, abandoned: 1 });
    // The home search sends nothing to the server, so nobody "abandons" it
    expect(form('/')).toMatchObject({ sessions: 1, abandoned: 0 });
  });

  test('an empty range has no forms', async () => {
    await clearTestDb();
    expect(await insights.fields(range)).toEqual({ forms: [] });
  });
});

describe('schools', () => {
  test('counts visitors per school and the average a day', async () => {
    await clearTestDb();
    await seedSchools(now);
    expect(await insights.schools(range)).toEqual({
      visitors: 3,
      schools: [
        { slug: 'ictu', title: 'ICTU', notFound: false, views: 3, visits: 3, visitors: 2, visitorDays: 3, perDay: 0.4, medianMs: 40000, totalMs: 140000, avgPerVisitorMs: 70000 },
        { slug: 'ub', title: 'UB', notFound: false, views: 1, visits: 1, visitors: 1, visitorDays: 1, perDay: 0.1, medianMs: 20000, totalMs: 20000, avgPerVisitorMs: 20000 },
        { slug: 'nope', title: 'School not found', notFound: true, views: 1, visits: 1, visitors: 1, visitorDays: 1, perDay: 0.1, medianMs: 2000, totalMs: 2000, avgPerVisitorMs: 2000 },
      ],
    });
  });

  test('days are counted in Cameroon time', async () => {
    await clearTestDb();
    // 23:30 and 00:30 UTC on either side of midnight are both the same day in Douala
    await TrackingEvent.insertMany(['2026-12-01T23:30:00Z', '2026-12-02T00:30:00Z'].map((time) => ({
      visitorId: 'visitor-late', sessionId: `session-${time.slice(11, 13)}`, type: 'page_view', path: '/universities/ictu',
      ts: new Date(time), durationMs: 1000, data: {}, expiresAt: new Date(now.getTime() + DAY_MS),
    })));
    const { schools } = await insights.schools(
      { since: new Date('2026-11-25T00:00:00Z'), until: new Date('2026-12-02T00:00:00Z') },
      { timeZone: 'Africa/Douala' },
    );
    expect(schools[0]).toMatchObject({ visitorDays: 1, views: 1 });
    const utc = await insights.schools({ since: new Date('2026-11-25T00:00:00Z'), until: new Date('2026-12-03T00:00:00Z') }, { timeZone: 'UTC' });
    expect(utc.schools[0]).toMatchObject({ visitorDays: 2 });
  });

  test('visits from the day before are left out of a shorter range', async () => {
    await clearTestDb();
    await seedSchools(now);
    const { schools } = await insights.schools({ since: new Date(now.getTime() - 1.5 * DAY_MS), until: now });
    expect(schools.find((s) => s.slug === 'ictu')).toMatchObject({ views: 2, visitors: 2, perDay: 1 });
  });
});

describe('busiest', () => {
  // Times are UTC; Douala is an hour ahead, so 23:30 UTC on the 2nd is the 3rd there
  const at = (sessionId, visitorId, time, type = 'page_view', path = '/') => ({
    sessionId, visitorId, type, path, ts: new Date(time), durationMs: type === 'page_view' ? 1000 : undefined, data: {},
    expiresAt: new Date(now.getTime() + DAY_MS),
  });
  const seed = () => TrackingEvent.insertMany([
    at('session-b1', 'visitor-x', '2026-12-02T17:30:00Z'),
    at('session-b1', 'visitor-x', '2026-12-02T17:31:00Z', 'search'),
    at('session-b2', 'visitor-y', '2026-12-02T18:10:00Z', 'page_view', '/universities/ictu'),
    at('session-b3', 'visitor-x', '2026-12-02T17:50:00Z'),
    at('session-b4', 'visitor-z', '2026-12-02T23:30:00Z'),
    at('session-b5', 'visitor-z', '2026-12-05T09:00:00Z'),
  ]);

  test('counts visits by local day, hour and weekday', async () => {
    await clearTestDb();
    await seed();
    const result = await insights.busiest(
      { since: new Date('2026-11-30T23:00:00Z'), until: new Date('2026-12-08T23:00:00Z') },
      { timeZone: 'Africa/Douala' },
    );
    const day = (start) => result.series.find((b) => b.start === start);

    expect(result.bucket).toBe('day');
    expect(result.series[0].start).toBe('2026-12-01');
    expect(day('2026-12-01')).toEqual({ start: '2026-12-01', visits: 0, visitors: 0, schoolViews: 0, searches: 0 });
    expect(day('2026-12-02')).toEqual({ start: '2026-12-02', visits: 3, visitors: 2, schoolViews: 1, searches: 1 });
    expect(day('2026-12-03')).toMatchObject({ visits: 1 });
    expect(result.busiest).toEqual({ start: '2026-12-02', visits: 3 });
    expect(result.hours[18]).toBe(2);
    expect(result.hours[0]).toBe(1);
    expect(result).toMatchObject({ busiestHour: 18, busiestWeekday: 'Wed' });
    expect(result.weekdays).toEqual([0, 0, 3, 1, 0, 1, 0]);
  });

  test('long ranges are grouped by week, starting on Monday', async () => {
    await clearTestDb();
    await seed();
    const result = await insights.busiest(
      { since: new Date('2026-11-01T23:00:00Z'), until: new Date('2026-12-10T23:00:00Z') },
      { timeZone: 'Africa/Douala' },
    );
    expect(result.bucket).toBe('week');
    expect(result.series.find((b) => b.start === '2026-11-30')).toMatchObject({ visits: 5, visitors: 3 });
  });

  test('an empty range has no busiest time', async () => {
    await clearTestDb();
    const result = await insights.busiest(range);
    expect(result).toMatchObject({ busiest: null, busiestHour: null, busiestWeekday: null });
    expect(result.series.length).toBe(8);
  });
});
