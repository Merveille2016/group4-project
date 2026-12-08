const config = require('../config');
const DailyStat = require('../models/DailyStat');
const TrackingEvent = require('../models/TrackingEvent');
const insights = require('./insights');

const DAY_MS = 24 * 60 * 60 * 1000;
// Late events (sent on someone's next visit) can still land in these days
const RECHECK_DAYS = 2;

const nextDay = (day) => new Date(Date.parse(`${day}T12:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

// When a local day starts, found from the zone's offset at UTC midnight
function localMidnight(day, timeZone) {
  const utc = new Date(`${day}T00:00:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(utc).map((p) => [p.type, p.value]));
  const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  return new Date(utc.getTime() - (shown - utc.getTime()));
}

async function statsForDay(day, timeZone = config.tracking.timeZone) {
  const since = localMidnight(day, timeZone);
  const range = { since, until: new Date(localMidnight(nextDay(day), timeZone).getTime() - 1) };
  const [busy, { schools }] = await Promise.all([insights.busiest(range, { timeZone }), insights.schools(range)]);
  const totals = busy.series.find((b) => b.start === day) || { visits: 0, visitors: 0, schoolViews: 0, searches: 0 };
  return {
    day,
    visits: totals.visits,
    visitors: totals.visitors,
    schoolViews: totals.schoolViews,
    searches: totals.searches,
    hours: busy.hours,
    schools: schools.map(({ slug, title, views, visitors }) => ({ slug, title, views, visitors })),
  };
}

// Summarises every finished day that has no summary yet, and redoes the
// last couple of days. Older days are never redone, because their raw
// events may already have expired.
async function refreshDailyStats(now = new Date(), { timeZone = config.tracking.timeZone } = {}) {
  const first = await TrackingEvent.findOne().sort({ ts: 1 }).select('ts').lean();
  if (!first) return [];

  const clock = insights.localClock(timeZone);
  const today = clock(now).day;
  const recheckFrom = clock(new Date(now.getTime() - RECHECK_DAYS * DAY_MS)).day;
  const start = clock(first.ts).day;
  const done = new Set((await DailyStat.find({ day: { $gte: start } }).select('day').lean()).map((s) => s.day));

  const written = [];
  for (let day = start; day < today; day = nextDay(day)) {
    if (done.has(day) && day < recheckFrom) continue;
    await DailyStat.updateOne({ day }, { $set: await statsForDay(day, timeZone) }, { upsert: true });
    written.push(day);
  }
  return written;
}

// Runs when the server starts and then every hour
function startDailyStats({ every = 60 * 60 * 1000 } = {}) {
  const run = () => refreshDailyStats().catch((err) => console.error('Could not update the daily stats:', err.message));
  run();
  setInterval(run, every).unref();
}

// For ranges longer than the raw events are kept: the summaries, plus
// today worked out live. Unique visitors can't be added up across days,
// so they are left out here.
async function history(range, { timeZone = config.tracking.timeZone } = {}) {
  const clock = insights.localClock(timeZone);
  const days = Math.max(1, Math.round((range.until - range.since) / DAY_MS));
  const bucket = days > 186 ? 'month' : 'week';
  const bucketOf = (day) => (bucket === 'month' ? `${day.slice(0, 7)}-01` : insights.weekOf(day));
  const first = clock(range.since).day;
  const today = clock(range.until).day;

  const buckets = new Map();
  for (let day = first; day <= today; day = nextDay(day)) {
    const key = bucketOf(day);
    if (!buckets.has(key)) buckets.set(key, { start: key, visits: 0, visitors: null, schoolViews: 0, searches: 0 });
  }

  const stats = await DailyStat.find({ day: { $gte: first, $lt: today } }).lean();
  stats.push(await statsForDay(today, timeZone));

  const hours = Array(24).fill(0);
  const weekdays = Array(7).fill(0);
  stats.forEach((s) => {
    const b = buckets.get(bucketOf(s.day));
    if (!b) return;
    b.visits += s.visits;
    b.schoolViews += s.schoolViews;
    b.searches += s.searches;
    s.hours.forEach((n, h) => { hours[h] += n; });
    weekdays[(new Date(`${s.day}T12:00:00Z`).getUTCDay() + 6) % 7] += s.visits;
  });

  return { timeZone, bucket, fromSummaries: true, ...insights.peaks([...buckets.values()], hours, weekdays) };
}

// Visitors per school over a long range, from the daily summaries plus
// today. A person counts once per day they came, so "a day" is the average
// visitors per day; unique visitors and time per visit aren't kept.
async function schoolHistory(range, { timeZone = config.tracking.timeZone } = {}) {
  const clock = insights.localClock(timeZone);
  const days = Math.max(1, Math.round((range.until - range.since) / DAY_MS));
  const today = clock(range.until).day;
  const stats = await DailyStat.find({ day: { $gte: clock(range.since).day, $lt: today } }).select('day schools').lean();
  stats.push(await statsForDay(today, timeZone));

  const bySchool = new Map();
  stats.forEach((s) => s.schools.forEach((school) => {
    const total = bySchool.get(school.slug) || { slug: school.slug, title: null, views: 0, visitorDays: 0 };
    bySchool.set(school.slug, total);
    total.title = school.title || total.title;
    total.views += school.views;
    total.visitorDays += school.visitors;
  }));

  return {
    visitors: null,
    fromSummaries: true,
    schools: [...bySchool.values()]
      .map((s) => ({
        slug: s.slug,
        title: s.title,
        notFound: s.title === 'School not found',
        views: s.views,
        visits: null,
        visitors: null,
        visitorDays: s.visitorDays,
        perDay: Math.round((s.visitorDays / days) * 10) / 10,
        medianMs: null,
        totalMs: null,
        avgPerVisitorMs: null,
      }))
      .sort((a, b) => b.perDay - a.perDay || b.views - a.views),
  };
}

module.exports = { statsForDay, refreshDailyStats, startDailyStats, history, schoolHistory, localMidnight };
