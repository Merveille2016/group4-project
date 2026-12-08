const Admin = require('../models/Admin');
const TrackingEvent = require('../models/TrackingEvent');
const insights = require('./insights');

const LIST_LIMIT = 50;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

const countWhen = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
const isType = (type) => ({ $eq: ['$type', type] });
const failedCall = {
  $and: [isType('api_call'), { $or: [{ $gte: ['$data.status', 400] }, { $eq: ['$data.status', 0] }] }],
};
const formError = { $or: [isType('form_error'), { $and: [isType('field'), { $eq: ['$data.invalid', true] }] }] };

// Who a visit belongs to: the account logged in during it, or else an
// account the same browser logged in as at some other time
async function peopleFor(visits) {
  const anonymous = visits.filter((v) => !v.admin).map((v) => v.visitorId);
  const fromBrowser = anonymous.length === 0 ? [] : await TrackingEvent.aggregate([
    { $match: { visitorId: { $in: anonymous }, admin: { $exists: true, $ne: null } } },
    { $sort: { ts: -1 } },
    { $group: { _id: '$visitorId', admin: { $first: '$admin' } } },
  ]);
  const browserAdmin = new Map(fromBrowser.map((b) => [b._id, b.admin]));

  const ids = [...new Set([...visits.map((v) => v.admin), ...browserAdmin.values()].filter(Boolean).map(String))];
  const admins = await Admin.find({ _id: { $in: ids } }).select('email name').lean();
  const byId = new Map(admins.map((a) => [String(a._id), a]));

  return visits.map((v) => {
    const admin = v.admin || browserAdmin.get(v.visitorId);
    const account = admin && byId.get(String(admin));
    if (!account) return null;
    return { email: account.email, name: account.name || null, matchedBy: v.admin ? 'visit' : 'browser' };
  });
}

const isStep = (n, funnel) => Number.isInteger(n) && n >= 1 && n <= funnel.steps.length;

// The visits or visitors in a funnel, as an event filter. stoppedAt is how
// many steps they finished before stopping (all of them means they finished);
// reached keeps everyone who got at least that far.
async function funnelFilter(range, funnelId, { stoppedAt, reached }) {
  const index = insights.FUNNELS.findIndex((f) => f.id === funnelId);
  const funnel = insights.FUNNELS[index];
  if (!funnel) return null;
  let keep;
  if (isStep(stoppedAt, funnel)) keep = (times) => times.length === stoppedAt;
  else if (isStep(reached, funnel)) keep = (times) => times.length >= reached;
  else return null;
  const progress = (await insights.followFunnels(range))[index];
  const keys = [...progress].filter(([, times]) => keep(times)).map(([key]) => key);
  return { [funnel.by]: { $in: keys } };
}

// Recent visits, newest first. "trouble" keeps the ones where something
// went wrong, including searches that found nothing; a funnel and step keep
// the people who stopped there, finished, or got that far.
// skip lets the page load the next batch after the first one; school keeps
// the visits that opened that school's page
async function visits(range, { filter = 'trouble', funnel, stoppedAt, reached, school, visitor, skip = 0, limit = LIST_LIMIT } = {}) {
  const match = insights.inRange(range);
  if (funnel) {
    const people = await funnelFilter(range, funnel, { stoppedAt, reached });
    if (!people) return null;
    Object.assign(match, people);
  }
  const schoolPath = school && `/universities/${school}`;
  if (school) {
    const sessions = await TrackingEvent.distinct('sessionId', { ...insights.inRange(range), type: 'page_view', path: schoolPath });
    match.sessionId = { $in: sessions };
  }
  const onSchool = { $and: [isType('page_view'), { $eq: ['$path', schoolPath] }] };
  // One person's visits, from the time spent list
  if (visitor) match.visitorId = visitor;

  const rows = await TrackingEvent.aggregate([
    { $match: match },
    { $sort: { ts: 1 } },
    {
      $group: {
        _id: '$sessionId',
        visitorId: { $first: '$visitorId' },
        admin: { $max: '$admin' },
        start: { $min: '$ts' },
        end: { $max: { $add: ['$ts', { $ifNull: ['$durationMs', 0] }] } },
        lastPath: { $last: '$path' },
        pages: countWhen({ $and: [isType('page_view'), { $ne: ['$data.resumed', true] }] }),
        failedCalls: countWhen(failedCall),
        formErrors: countWhen(formError),
        rageClicks: countWhen(isType('rage_click')),
        deadClicks: countWhen(isType('dead_click')),
        jsErrors: countWhen(isType('js_error')),
        emptySearches: countWhen({ $and: [isType('search'), { $eq: ['$data.results', 0] }] }),
        // When a visit started is not always the day the school was opened
        ...(school && {
          schoolViews: countWhen({ $and: [onSchool, { $ne: ['$data.resumed', true] }] }),
          schoolFirst: { $min: { $cond: [onSchool, '$ts', null] } },
        }),
      },
    },
    {
      $addFields: { issues: { $add: ['$failedCalls', '$formErrors', '$rageClicks', '$deadClicks', '$jsErrors', '$emptySearches'] } },
    },
    ...(filter === 'trouble' && !funnel && !school && !visitor ? [{ $match: { issues: { $gt: 0 } } }] : []),
    { $sort: { start: -1 } },
    { $facet: { total: [{ $count: 'n' }], rows: [{ $skip: skip }, { $limit: limit }] } },
  ]);
  const [{ total, rows: list }] = rows;
  const people = await peopleFor(list);

  return {
    total: total[0]?.n || 0,
    visits: list.map((v, i) => ({
      sessionId: v._id,
      visitorId: v.visitorId,
      person: people[i],
      start: v.start,
      durationMs: Math.max(0, v.end - v.start),
      lastPath: v.lastPath,
      pages: v.pages,
      issues: v.issues,
      problems: {
        failedCalls: v.failedCalls,
        formErrors: v.formErrors,
        rageClicks: v.rageClicks,
        deadClicks: v.deadClicks,
        jsErrors: v.jsErrors,
        emptySearches: v.emptySearches,
      },
      ...(school && { school: { firstOpened: v.schoolFirst, views: v.schoolViews } }),
    })),
  };
}

// Everything that happened in one visit, in order
async function visit(sessionId) {
  if (typeof sessionId !== 'string' || !ID_PATTERN.test(sessionId)) return null;
  const events = await TrackingEvent.find({ sessionId })
    .sort({ ts: 1 })
    .select('visitorId admin type path ts durationMs data')
    .lean();
  if (events.length === 0) return null;

  const admin = events.find((e) => e.admin)?.admin;
  const [person] = await peopleFor([{ visitorId: events[0].visitorId, admin }]);
  return {
    sessionId,
    visitorId: events[0].visitorId,
    person,
    events: events.map(({ type, path, ts, durationMs, data }) => ({ type, path, ts, durationMs, data })),
  };
}

const PEOPLE_PER_PAGE = 10;

// Pages grouped into the features people use; the first match wins
const featureOf = {
  $switch: {
    branches: [
      { case: { $eq: ['$path', '/'] }, then: 'home' },
      { case: { $regexMatch: { input: '$path', regex: '^/universities/' } }, then: 'schools' },
      { case: { $in: ['$path', ['/signup', '/verify-email']] }, then: 'signup' },
      { case: { $eq: ['$path', '/login'] }, then: 'login' },
      { case: { $in: ['$path', ['/forgot-password', '/reset-password']] }, then: 'reset' },
      { case: { $eq: ['$path', '/account'] }, then: 'account' },
      { case: { $regexMatch: { input: '$path', regex: '^/dashboard' } }, then: 'dashboard' },
    ],
    default: 'other',
  },
};

const average = (total, count) => (count ? Math.round(total / count) : null);
const medianOf = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
};

// How long people spent on the site in a period: overall, per feature and
// per person. Only time on screen counts, and it stops after a quiet spell.
async function timeSpent(range, { skip = 0 } = {}) {
  const views = { ...insights.inRange(range), type: 'page_view' };
  const [perVisit, perVisitor, perFeature] = await Promise.all([
    TrackingEvent.aggregate([
      { $match: views },
      { $group: { _id: '$sessionId', ms: { $sum: '$durationMs' } } },
    ]),
    TrackingEvent.aggregate([
      { $match: views },
      {
        $group: {
          _id: '$visitorId',
          ms: { $sum: '$durationMs' },
          schoolMs: { $sum: { $cond: [{ $regexMatch: { input: '$path', regex: '^/universities/' } }, '$durationMs', 0] } },
          visits: { $addToSet: '$sessionId' },
          admin: { $max: '$admin' },
        },
      },
      { $sort: { ms: -1, _id: 1 } },
    ]),
    TrackingEvent.aggregate([
      { $match: views },
      {
        $group: {
          _id: featureOf,
          ms: { $sum: '$durationMs' },
          visits: { $addToSet: '$sessionId' },
          visitors: { $addToSet: '$visitorId' },
        },
      },
      { $sort: { ms: -1 } },
    ]),
  ]);

  const totalMs = perVisit.reduce((sum, v) => sum + v.ms, 0);
  const page = perVisitor.slice(skip, skip + PEOPLE_PER_PAGE);
  const people = await peopleFor(page.map((v) => ({ visitorId: v._id, admin: v.admin })));

  return {
    totals: {
      visits: perVisit.length,
      visitors: perVisitor.length,
      totalMs,
      avgPerVisitMs: average(totalMs, perVisit.length),
      medianPerVisitMs: medianOf(perVisit.map((v) => v.ms)),
      avgPerVisitorMs: average(totalMs, perVisitor.length),
      medianPerVisitorMs: medianOf(perVisitor.map((v) => v.ms)),
    },
    features: perFeature.map((f) => ({
      id: f._id,
      totalMs: f.ms,
      visits: f.visits.length,
      visitors: f.visitors.length,
      avgPerVisitMs: average(f.ms, f.visits.length),
      avgPerVisitorMs: average(f.ms, f.visitors.length),
    })),
    people: {
      total: perVisitor.length,
      rows: page.map((v, i) => ({
        visitorId: v._id,
        person: people[i],
        totalMs: v.ms,
        visits: v.visits.length,
        avgPerVisitMs: average(v.ms, v.visits.length),
        schoolMs: v.schoolMs,
      })),
    },
  };
}

module.exports = { visits, visit, timeSpent, LIST_LIMIT, PEOPLE_PER_PAGE };
