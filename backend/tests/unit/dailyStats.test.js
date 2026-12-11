const DailyStat = require('../../models/DailyStat');
const TrackingEvent = require('../../models/TrackingEvent');
const dailyStats = require('../../services/dailyStats');
const { connectTestDb, clearTestDb, disconnectTestDb } = require('../helpers');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

const TZ = 'Africa/Douala';
const now = new Date('2026-12-06T10:00:00Z');

// Times are UTC; Douala is an hour ahead
const at = (sessionId, visitorId, time, type = 'page_view', path = '/', data = {}) => ({
  sessionId, visitorId, type, path, ts: new Date(time), durationMs: type === 'page_view' ? 1000 : undefined, data,
  expiresAt: new Date(Date.now() + 60 * 60 * 1000),
});

const seed = () => TrackingEvent.insertMany([
  at('session-a', 'visitor-x', '2026-12-02T17:30:00Z'),
  at('session-a', 'visitor-x', '2026-12-02T17:31:00Z', 'search'),
  at('session-b', 'visitor-y', '2026-12-02T18:10:00Z', 'page_view', '/universities/ictu', { title: 'ICTU' }),
  at('session-c', 'visitor-x', '2026-12-02T17:50:00Z'),
  at('session-d', 'visitor-z', '2026-12-02T23:30:00Z'),
  at('session-e', 'visitor-z', '2026-12-05T09:00:00Z'),
]);

test('a local day starts at the zone\'s midnight', () => {
  expect(dailyStats.localMidnight('2026-12-03', TZ)).toEqual(new Date('2026-12-02T23:00:00Z'));
  expect(dailyStats.localMidnight('2026-12-03', 'UTC')).toEqual(new Date('2026-12-03T00:00:00Z'));
});

test('statsForDay sums up one local day', async () => {
  await seed();
  const stat = await dailyStats.statsForDay('2026-12-02', TZ);
  expect(stat).toMatchObject({ day: '2026-12-02', visits: 3, visitors: 2, schoolViews: 1, searches: 1 });
  expect(stat.hours[18]).toBe(2);
  expect(stat.hours[19]).toBe(1);
  expect(stat.hours[0]).toBe(0);
  expect(stat.schools).toEqual([{ slug: 'ictu', title: 'ICTU', views: 1, visitors: 1 }]);
  // 23:30 UTC on the 2nd is already the 3rd in Douala
  expect(await dailyStats.statsForDay('2026-12-03', TZ)).toMatchObject({ visits: 1 });
});

test('refresh fills in finished days and leaves old summaries alone', async () => {
  await seed();
  expect(await dailyStats.refreshDailyStats(now, { timeZone: TZ }))
    .toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  expect(await DailyStat.findOne({ day: '2026-12-04' }).lean()).toMatchObject({ visits: 0 });

  // Once the old raw events are gone, their summary must not be redone
  await DailyStat.updateOne({ day: '2026-12-02' }, { visits: 99 });
  await TrackingEvent.deleteMany({ ts: { $lt: new Date('2026-12-04T00:00:00Z') } });
  expect(await dailyStats.refreshDailyStats(now, { timeZone: TZ })).toEqual(['2026-12-05']);
  expect(await DailyStat.findOne({ day: '2026-12-02' }).lean()).toMatchObject({ visits: 99 });
});

test('refresh does nothing before any visit is tracked', async () => {
  expect(await dailyStats.refreshDailyStats(now, { timeZone: TZ })).toEqual([]);
});

test('history builds months from the summaries', async () => {
  const hours = (h, n) => Object.assign(Array(24).fill(0), { [h]: n });
  await DailyStat.insertMany([
    { day: '2026-01-15', visits: 5, visitors: 4, schoolViews: 2, searches: 1, hours: hours(9, 5) },
    { day: '2026-06-10', visits: 2, visitors: 2, schoolViews: 1, searches: 0, hours: hours(14, 2) },
    { day: '2026-06-20', visits: 4, visitors: 3, schoolViews: 3, searches: 2, hours: hours(14, 4) },
  ]);
  const result = await dailyStats.history({ since: new Date('2025-12-15T00:00:00Z'), until: now }, { timeZone: TZ });

  expect(result).toMatchObject({ bucket: 'month', fromSummaries: true, busiestHour: 14, busiest: { start: '2026-06-01', visits: 6 } });
  expect(result.series).toHaveLength(13);
  expect(result.series.find((b) => b.start === '2026-01-01')).toEqual({
    start: '2026-01-01', visits: 5, visitors: null, schoolViews: 2, searches: 1,
  });
  // Thursday 15 Jan, Wednesday 10 Jun, Saturday 20 Jun
  expect(result.weekdays).toEqual([0, 0, 2, 5, 0, 4, 0]);
});

test('schoolHistory averages visitors per school a day from the summaries', async () => {
  await DailyStat.insertMany([
    { day: '2026-06-10', schools: [{ slug: 'ictu', title: 'ICTU', views: 5, visitors: 3 }, { slug: 'ub', title: 'UB', views: 2, visitors: 2 }] },
    { day: '2026-09-01', schools: [{ slug: 'ictu', title: 'ICTU', views: 4, visitors: 4 }] },
    { day: '2026-09-02', schools: [{ slug: 'nope', title: 'School not found', views: 1, visitors: 1 }] },
  ]);
  const result = await dailyStats.schoolHistory({ since: new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000), until: now }, { timeZone: TZ });

  expect(result).toMatchObject({ visitors: null, fromSummaries: true });
  expect(result.schools[0]).toEqual({
    slug: 'ictu', title: 'ICTU', notFound: false, views: 9, visits: null, visitors: null, visitorDays: 7, perDay: 0, medianMs: null, totalMs: null, avgPerVisitorMs: null,
  });
  expect(result.schools.find((s) => s.slug === 'nope').notFound).toBe(true);
  // 7 visitor days over a year rounds to 0; 4 of them in a 10 day range is 0.4
  const recent = await dailyStats.schoolHistory(
    { since: new Date('2026-08-27T12:00:00Z'), until: new Date('2026-09-06T12:00:00Z') },
    { timeZone: TZ },
  );
  expect(recent.schools.find((s) => s.slug === 'ictu').perDay).toBe(0.4);
});
