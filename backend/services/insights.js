const config = require('../config');
const Admin = require('../models/Admin');
const TrackingEvent = require('../models/TrackingEvent');

const DAY_MS = 24 * 60 * 60 * 1000;
const TOP = 10;

// Every school has its own URL, so school pages are reported together
const SCHOOL_PAGE = '/universities/:slug';
const pageOf = (path) => (path.startsWith('/universities/') ? SCHOOL_PAGE : path);
const pageExpr = { $cond: [{ $regexMatch: { input: '$path', regex: '^/universities/' } }, SCHOOL_PAGE, '$path'] };
const pageFilter = (page) => (page === SCHOOL_PAGE ? { path: /^\/universities\// } : { path: page });

// Coming back to a hidden tab sends a "resumed" page_view, which adds time but isn't a new view
const isNewView = { $and: [{ $eq: ['$type', 'page_view'] }, { $ne: ['$data.resumed', true] }] };
const medianOf = (input) => ({ $median: { input, method: 'approximate' } });
const FAILED_CALL = { type: 'api_call', $or: [{ 'data.status': { $gte: 400 } }, { 'data.status': 0 }] };

function rangeFor(days, now = new Date()) {
  return { since: new Date(now.getTime() - days * DAY_MS), until: now };
}

const inRange = ({ since, until }) => ({ ts: { $gte: since, $lt: until } });
const percent = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const roundMs = (ms) => (ms == null ? null : Math.round(ms));

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Nearest rank, so "9 in 10 took at most X" is a time someone really took
function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil((p / 100) * sorted.length) - 1];
}

const spread = (values) => ({ count: values.length, medianMs: roundMs(median(values)), p90Ms: roundMs(percentile(values, 90)) });

async function overview(range) {
  const [totals] = await TrackingEvent.aggregate([
    { $match: inRange(range) },
    {
      $group: {
        _id: '$sessionId',
        visitorId: { $first: '$visitorId' },
        loggedIn: { $max: { $cond: [{ $ifNull: ['$admin', false] }, 1, 0] } },
        pageViews: { $sum: { $cond: [isNewView, 1, 0] } },
        durationMs: { $sum: { $cond: [{ $eq: ['$type', 'page_view'] }, '$durationMs', 0] } },
      },
    },
    {
      $group: {
        _id: null,
        sessions: { $sum: 1 },
        visitors: { $addToSet: '$visitorId' },
        loggedInSessions: { $sum: '$loggedIn' },
        pageViews: { $sum: '$pageViews' },
        medianSessionMs: medianOf('$durationMs'),
      },
    },
  ]);

  return {
    sessions: totals?.sessions || 0,
    visitors: totals?.visitors.length || 0,
    loggedInSessions: totals?.loggedInSessions || 0,
    pageViews: totals?.pageViews || 0,
    medianSessionMs: roundMs(totals?.medianSessionMs),
  };
}

// Time per page is summed within a visit first, so one person reading
// a page in two stretches counts as one visit with the total time
async function pageTimes(range) {
  const [pages, exits] = await Promise.all([
    TrackingEvent.aggregate([
      { $match: { ...inRange(range), type: 'page_view' } },
      {
        $group: {
          _id: { session: '$sessionId', page: pageExpr },
          ms: { $sum: '$durationMs' },
          views: { $sum: { $cond: [isNewView, 1, 0] } },
        },
      },
      {
        $group: {
          _id: '$_id.page',
          sessions: { $sum: 1 },
          views: { $sum: '$views' },
          medianMs: medianOf('$ms'),
          totalMs: { $sum: '$ms' },
        },
      },
      { $sort: { sessions: -1, _id: 1 } },
    ]),
    // The last page of a visit is where the person left the site
    TrackingEvent.aggregate([
      { $match: { ...inRange(range), type: 'page_view' } },
      { $sort: { ts: 1 } },
      { $group: { _id: '$sessionId', page: { $last: pageExpr } } },
      { $group: { _id: '$page', exits: { $sum: 1 } } },
    ]),
  ]);

  const exitsByPage = new Map(exits.map((e) => [e._id, e.exits]));
  return {
    pages: pages.map((p) => {
      const pageExits = exitsByPage.get(p._id) || 0;
      return {
        page: p._id,
        sessions: p.sessions,
        views: p.views,
        medianMs: roundMs(p.medianMs),
        totalMs: p.totalMs,
        exits: pageExits,
        exitRate: percent(pageExits, p.sessions),
      };
    }),
  };
}

async function sectionTimes(range, { page } = {}) {
  const rows = await TrackingEvent.aggregate([
    { $match: { ...inRange(range), type: 'section_view', ...(page ? pageFilter(page) : {}) } },
    {
      $group: {
        _id: { session: '$sessionId', page: pageExpr, section: '$data.section' },
        ms: { $sum: '$durationMs' },
      },
    },
    {
      $group: {
        _id: { page: '$_id.page', section: '$_id.section' },
        sessions: { $sum: 1 },
        medianMs: medianOf('$ms'),
        totalMs: { $sum: '$ms' },
      },
    },
    { $sort: { '_id.page': 1, totalMs: -1 } },
  ]);

  return {
    sections: rows.map((r) => ({
      page: r._id.page,
      section: r._id.section,
      sessions: r.sessions,
      medianMs: roundMs(r.medianMs),
      totalMs: r.totalMs,
    })),
  };
}

async function searches(range) {
  const lowerQuery = { $toLower: '$data.query' };
  const [result] = await TrackingEvent.aggregate([
    { $match: { ...inRange(range), type: 'search' } },
    {
      $facet: {
        totals: [{
          $group: {
            _id: null,
            searches: { $sum: 1 },
            noResults: { $sum: { $cond: [{ $eq: ['$data.results', 0] }, 1, 0] } },
            sessions: { $addToSet: '$sessionId' },
          },
        }],
        topQueries: [
          { $match: { 'data.query': { $type: 'string' } } },
          {
            $group: {
              _id: lowerQuery,
              searches: { $sum: 1 },
              noResults: { $sum: { $cond: [{ $eq: ['$data.results', 0] }, 1, 0] } },
            },
          },
          { $sort: { searches: -1, _id: 1 } },
          { $limit: TOP },
        ],
        noResultQueries: [
          { $match: { 'data.query': { $type: 'string' }, 'data.results': 0 } },
          { $group: { _id: lowerQuery, searches: { $sum: 1 } } },
          { $sort: { searches: -1, _id: 1 } },
          { $limit: TOP },
        ],
      },
    },
  ]);

  const totals = result.totals[0];
  return {
    searches: totals?.searches || 0,
    sessions: totals?.sessions.length || 0,
    noResults: totals?.noResults || 0,
    noResultRate: percent(totals?.noResults || 0, totals?.searches || 0),
    topQueries: result.topQueries.map((q) => ({ query: q._id, searches: q.searches, noResults: q.noResults })),
    noResultQueries: result.noResultQueries.map((q) => ({ query: q._id, searches: q.searches })),
  };
}

async function frustration(range) {
  const [result] = await TrackingEvent.aggregate([
    {
      $match: {
        ...inRange(range),
        $or: [{ type: { $in: ['rage_click', 'dead_click', 'js_error'] } }, FAILED_CALL],
      },
    },
    {
      $facet: {
        byType: [
          { $group: { _id: '$type', events: { $sum: 1 }, sessions: { $addToSet: '$sessionId' } } },
          { $project: { events: 1, sessions: { $size: '$sessions' } } },
        ],
        sessions: [{ $group: { _id: '$sessionId' } }, { $count: 'count' }],
        clicks: [
          { $match: { type: { $in: ['rage_click', 'dead_click'] } } },
          {
            $group: {
              _id: { type: '$type', page: pageExpr, target: '$data.target' },
              events: { $sum: 1 },
              sessions: { $addToSet: '$sessionId' },
            },
          },
          { $project: { events: 1, sessions: { $size: '$sessions' } } },
          { $sort: { sessions: -1, events: -1 } },
          { $limit: TOP },
        ],
        errors: [
          { $match: { type: 'js_error' } },
          { $group: { _id: { page: pageExpr, message: '$data.message' }, events: { $sum: 1 } } },
          { $sort: { events: -1 } },
          { $limit: TOP },
        ],
        failedRequests: [
          { $match: { type: 'api_call' } },
          {
            $group: {
              _id: { endpoint: '$data.endpoint', status: '$data.status', message: '$data.message' },
              events: { $sum: 1 },
              sessions: { $addToSet: '$sessionId' },
            },
          },
          { $project: { events: 1, sessions: { $size: '$sessions' } } },
          { $sort: { events: -1 } },
          { $limit: TOP },
        ],
      },
    },
  ]);

  const byType = Object.fromEntries(result.byType.map((t) => [t._id, { events: t.events, sessions: t.sessions }]));
  const empty = { events: 0, sessions: 0 };
  return {
    sessionsAffected: result.sessions[0]?.count || 0,
    rageClicks: byType.rage_click || empty,
    deadClicks: byType.dead_click || empty,
    jsErrors: byType.js_error || empty,
    failedRequests: byType.api_call || empty,
    topClicks: result.clicks.map((c) => ({ ...c._id, events: c.events, sessions: c.sessions })),
    topErrors: result.errors.map((e) => ({ ...e._id, events: e.events })),
    topFailedRequests: result.failedRequests.map((r) => ({ ...r._id, events: r.events, sessions: r.sessions })),
  };
}

// Pages ranked by trouble per visit: odd clicks, errors and failed submits
async function problemPages(range) {
  const [{ pages }, issues] = await Promise.all([
    pageTimes(range),
    TrackingEvent.aggregate([
      {
        $match: {
          ...inRange(range),
          $or: [{ type: { $in: ['rage_click', 'dead_click', 'js_error'] } }, FAILED_CALL],
        },
      },
      { $group: { _id: { page: pageExpr, type: '$type' }, events: { $sum: 1 } } },
    ]),
  ]);

  const counts = new Map();
  issues.forEach(({ _id, events }) => {
    counts.set(_id.page, { ...counts.get(_id.page), [_id.type]: events });
  });

  const rows = pages.map((p) => {
    const c = counts.get(p.page) || {};
    const issueCount = (c.rage_click || 0) + (c.dead_click || 0) + (c.js_error || 0) + (c.api_call || 0);
    return {
      page: p.page,
      sessions: p.sessions,
      medianMs: p.medianMs,
      exitRate: p.exitRate,
      rageClicks: c.rage_click || 0,
      deadClicks: c.dead_click || 0,
      jsErrors: c.js_error || 0,
      failedRequests: c.api_call || 0,
      issuesPerSession: Math.round((issueCount / p.sessions) * 100) / 100,
    };
  });
  rows.sort((a, b) => b.issuesPerSession - a.issuesPerSession || b.exitRate - a.exitRate || b.sessions - a.sessions);
  return { pages: rows };
}

const isPage = (page) => (e) => e.type === 'page_view' && !e.data?.resumed && pageOf(e.path) === page;
const isCall = (endpoint, { ok = false } = {}) => (e) => e.type === 'api_call'
  && e.data?.endpoint === endpoint
  && (!ok || (e.data.status >= 200 && e.data.status < 300));
// A page view is sent when the page is left, so the login page itself would
// carry the account. The successful login request marks the moment instead.
const LOGIN_CALLS = ['/api/auth/login', '/api/auth/2fa/verify', '/api/auth/2fa/recover'];
const isLoggedIn = (e) => Boolean(e.admin) && e.type === 'api_call' && LOGIN_CALLS.includes(e.data?.endpoint)
  && e.data.status >= 200 && e.data.status < 300;

// Steps have to happen in order. Signup and password reset are followed per
// browser, since the email link often opens in a new tab.
const FUNNELS = [
  {
    id: 'findSchool',
    title: 'Find a school',
    by: 'sessionId',
    steps: [
      { name: 'Opened the home page', match: isPage('/') },
      { name: 'Opened a school page', match: isPage(SCHOOL_PAGE) },
    ],
  },
  {
    id: 'search',
    title: 'Search for a school',
    by: 'sessionId',
    steps: [
      { name: 'Searched', match: (e) => e.type === 'search' },
      { name: 'Got results', match: (e) => e.type === 'search' && e.data?.results > 0 },
      { name: 'Opened a school page', match: isPage(SCHOOL_PAGE) },
    ],
  },
  {
    id: 'login',
    title: 'Log in',
    by: 'sessionId',
    steps: [
      { name: 'Opened the login page', match: isPage('/login') },
      { name: 'Submitted the form', match: isCall('/api/auth/login') },
      { name: 'Logged in', match: isLoggedIn },
    ],
  },
  {
    id: 'signup',
    title: 'Sign up',
    by: 'visitorId',
    steps: [
      { name: 'Opened the sign up page', match: isPage('/signup') },
      { name: 'Submitted the form', match: isCall('/api/auth/register') },
      { name: 'Account created', match: isCall('/api/auth/register', { ok: true }) },
      { name: 'Verified the email', match: isCall('/api/auth/verify-email', { ok: true }) },
      { name: 'Logged in', match: isLoggedIn },
    ],
  },
  {
    id: 'passwordReset',
    title: 'Reset a password',
    by: 'visitorId',
    steps: [
      { name: 'Opened forgot password', match: isPage('/forgot-password') },
      { name: 'Asked for a link', match: isCall('/api/auth/forgot-password', { ok: true }) },
      { name: 'Set a new password', match: isCall('/api/auth/reset-password', { ok: true }) },
    ],
  },
];

// Page views are stamped with when the page was opened, so a time sorted
// stream is the order things happened in
// For each funnel, the time each visit (or visitor) finished each step
async function followFunnels(range) {
  const progress = FUNNELS.map(() => new Map());
  const cursor = TrackingEvent.find(inRange(range))
    .sort({ ts: 1 })
    .select('sessionId visitorId admin type path ts data')
    .lean()
    .cursor();

  for await (const event of cursor) {
    FUNNELS.forEach((funnel, i) => {
      const key = event[funnel.by];
      const times = progress[i].get(key) || [];
      const before = times.length;
      // One event can finish several steps, like a first search that has results
      while (times.length < funnel.steps.length && funnel.steps[times.length].match(event)) {
        times.push(event.ts.getTime());
      }
      if (times.length > before) progress[i].set(key, times);
    });
  }
  return progress;
}

async function funnels(range) {
  const progress = await followFunnels(range);
  return {
    funnels: FUNNELS.map((funnel, i) => {
      const journeys = [...progress[i].values()];
      const started = journeys.length;
      return {
        id: funnel.id,
        title: funnel.title,
        by: funnel.by === 'visitorId' ? 'visitor' : 'visit',
        steps: funnel.steps.map((step, s) => {
          const reached = journeys.filter((t) => t.length > s);
          const previous = s === 0 ? started : journeys.filter((t) => t.length > s - 1).length;
          return {
            name: step.name,
            count: reached.length,
            ofPrevious: percent(reached.length, previous),
            ofStart: percent(reached.length, started),
            medianMsFromPrevious: s === 0 ? null : roundMs(median(reached.map((t) => t[s] - t[s - 1]))),
          };
        }),
      };
    }),
  };
}

const okCall = (e) => e.data.status >= 200 && e.data.status < 300;

// The form and the email link are followed per browser. Reaching the
// dashboard follows the account, which the server adds to events once
// someone is logged in, so it still counts when the link opens on a phone.
async function signupTiming(range) {
  const events = await TrackingEvent.find({
    ...inRange(range),
    $or: [
      { type: 'page_view', path: '/signup', 'data.resumed': { $ne: true } },
      { type: 'api_call', 'data.endpoint': { $in: ['/api/auth/register', '/api/auth/verify-email', '/api/auth/resend-verification'] } },
    ],
  }).sort({ ts: 1 }).select('visitorId type ts data').lean();

  const browsers = new Map();
  let resends = 0;
  events.forEach((e) => {
    const b = browsers.get(e.visitorId) || {};
    browsers.set(e.visitorId, b);
    if (e.type === 'page_view') {
      b.opened ??= e.ts.getTime();
    } else if (e.data.endpoint === '/api/auth/resend-verification') {
      if (okCall(e)) resends += 1;
    } else if (e.data.endpoint === '/api/auth/register') {
      if (okCall(e)) b.created ??= e.ts.getTime();
    } else if (okCall(e) && b.created != null) {
      b.verified ??= e.ts.getTime();
    }
  });
  const list = [...browsers.values()];
  const opened = list.filter((b) => b.opened != null);

  const accounts = await Admin.find({ createdAt: { $gte: range.since, $lt: range.until } }).select('createdAt').lean();
  const firstVisits = accounts.length === 0 ? [] : await TrackingEvent.aggregate([
    { $match: { admin: { $in: accounts.map((a) => a._id) }, type: 'page_view', path: '/dashboard', ts: { $gte: range.since } } },
    { $group: { _id: '$admin', ts: { $min: '$ts' } } },
  ]);
  const createdAt = new Map(accounts.map((a) => [String(a._id), a.createdAt.getTime()]));
  const toDashboard = firstVisits
    .map((v) => v.ts.getTime() - createdAt.get(String(v._id)))
    .filter((ms) => ms >= 0);

  return {
    form: {
      opened: opened.length,
      ...spread(opened.filter((b) => b.created > b.opened).map((b) => b.created - b.opened)),
    },
    emailLink: spread(list.filter((b) => b.verified != null).map((b) => b.verified - b.created)),
    resends,
    dashboard: { accounts: accounts.length, ...spread(toDashboard) },
  };
}

const topCounts = (counts) => [...counts]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 3)
  .map(([message, count]) => ({ message, count }));
const sum = (values) => values.reduce((total, n) => total + n, 0);

// A field event is stamped with when the field was entered, so a submit made
// from inside it comes after it in time. Leaving without a successful submit
// only counts on pages whose forms send something, so the home search doesn't.
async function fields(range) {
  const events = await TrackingEvent.find({ ...inRange(range), type: { $in: ['field', 'form_error', 'api_call'] } })
    .sort({ ts: 1 })
    .select('sessionId type path ts durationMs data')
    .lean();

  const stats = new Map();
  const visits = new Map();
  const formPages = new Set();
  const statFor = (page, field) => {
    const key = `${page}\n${field}`;
    if (!stats.has(key)) {
      stats.set(key, { page, field, times: [], sessions: new Set(), deletes: 0, errors: new Map(), abandoned: 0 });
    }
    return stats.get(key);
  };

  events.forEach((e) => {
    const visit = visits.get(`${e.sessionId}\n${e.path}`);
    if (e.type === 'api_call') {
      formPages.add(e.path);
      if (visit && okCall(e)) visit.submitted = true;
      return;
    }
    if (!e.data.field) return;
    const stat = statFor(e.path, e.data.field);
    const message = e.type === 'form_error' ? e.data.message : e.data.invalid && e.data.message;
    if (message) stat.errors.set(message, (stat.errors.get(message) || 0) + 1);
    if (e.type !== 'field') return;

    stat.times.push(e.durationMs);
    stat.sessions.add(e.sessionId);
    stat.deletes += e.data.deletes || 0;
    // Typing again after a submit, like the code step after the password, starts over
    visits.set(`${e.sessionId}\n${e.path}`, { page: e.path, lastField: e.data.field, submitted: false });
  });

  const visitsByPage = new Map();
  visits.forEach((visit) => {
    const page = visitsByPage.get(visit.page) || { sessions: 0, abandoned: 0 };
    visitsByPage.set(visit.page, page);
    page.sessions += 1;
    if (!visit.submitted && formPages.has(visit.page)) {
      page.abandoned += 1;
      statFor(visit.page, visit.lastField).abandoned += 1;
    }
  });

  const forms = new Map();
  stats.forEach((s) => {
    if (!forms.has(s.page)) forms.set(s.page, { page: s.page, ...(visitsByPage.get(s.page) || { sessions: 0, abandoned: 0 }), fields: [] });
    forms.get(s.page).fields.push({
      field: s.field,
      focuses: s.times.length,
      sessions: s.sessions.size,
      medianMs: roundMs(median(s.times)),
      deletes: s.deletes,
      errors: sum([...s.errors.values()]),
      topErrors: topCounts(s.errors),
      abandoned: s.abandoned,
    });
  });

  // The fields that lose people or show errors come first
  const trouble = (a, b) => b.abandoned - a.abandoned || b.errors - a.errors || b.medianMs - a.medianMs;
  return {
    forms: [...forms.values()]
      .map((form) => ({ ...form, fields: form.fields.sort(trouble) }))
      .sort((a, b) => b.sessions - a.sessions),
  };
}

// School pages send the school's short name from the page title, so the
// reports can name schools without the backend knowing the school list
async function schools(range, { timeZone = config.tracking.timeZone } = {}) {
  const events = await TrackingEvent.find({ ...inRange(range), type: 'page_view', path: /^\/universities\// })
    .sort({ ts: 1 })
    .select('visitorId sessionId path ts durationMs data')
    .lean();
  const days = Math.max(1, Math.round((range.until - range.since) / DAY_MS));
  const clock = localClock(timeZone);

  const bySchool = new Map();
  const everyone = new Set();
  events.forEach((e) => {
    const slug = e.path.slice('/universities/'.length);
    if (!bySchool.has(slug)) {
      bySchool.set(slug, { slug, title: null, views: 0, visits: new Map(), visitors: new Set(), visitorDays: new Set() });
    }
    const s = bySchool.get(slug);
    // Empty data is not stored, so older views may have none
    if (e.data?.title) s.title = e.data.title;
    if (!e.data?.resumed) s.views += 1;
    s.visits.set(e.sessionId, (s.visits.get(e.sessionId) || 0) + e.durationMs);
    s.visitors.add(e.visitorId);
    // Days are Cameroon days, like the busiest periods charts
    s.visitorDays.add(`${e.visitorId} ${clock(e.ts).day}`);
    everyone.add(e.visitorId);
  });

  return {
    visitors: everyone.size,
    schools: [...bySchool.values()]
      .map((s) => ({
        slug: s.slug,
        title: s.title,
        notFound: s.title === 'School not found',
        views: s.views,
        visits: s.visits.size,
        visitors: s.visitors.size,
        // Each person counts once per day they came; the average spreads that over the period
        visitorDays: s.visitorDays.size,
        perDay: Math.round((s.visitorDays.size / days) * 10) / 10,
        medianMs: roundMs(median([...s.visits.values()])),
        // All the time spent on this school's page, and that shared out per person
        totalMs: roundMs([...s.visits.values()].reduce((sum, ms) => sum + ms, 0)),
        avgPerVisitorMs: roundMs([...s.visits.values()].reduce((sum, ms) => sum + ms, 0) / s.visitors.size),
      }))
      .sort((a, b) => b.visitors - a.visitors || b.views - a.views),
  };
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Splits a time into the local day, hour and weekday the reports count by
function localClock(timeZone) {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short',
  });
  return (date) => {
    const parts = Object.fromEntries(format.formatToParts(date).map((p) => [p.type, p.value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: WEEKDAYS.indexOf(parts.weekday) };
  };
}

// The Monday of the week a "YYYY-MM-DD" day falls in
function weekOf(day) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

// A visit counts on the day and hour it started. Over a month, days are
// grouped into weeks so the chart stays readable.
async function busiest(range, { timeZone = config.tracking.timeZone } = {}) {
  const clock = localClock(timeZone);
  const days = Math.max(1, Math.round((range.until - range.since) / DAY_MS));
  const bucket = days > 31 ? 'week' : 'day';
  const bucketOf = (day) => (bucket === 'week' ? weekOf(day) : day);

  // Every bucket in the range, so quiet days show as zero
  const buckets = new Map();
  for (let t = range.since.getTime(); t <= range.until.getTime(); t += DAY_MS / 4) {
    const key = bucketOf(clock(new Date(t)).day);
    if (!buckets.has(key)) buckets.set(key, { start: key, visits: 0, visitors: new Set(), schoolViews: 0, searches: 0 });
  }
  const hours = Array(24).fill(0);
  const weekdays = Array(7).fill(0);

  const [visits, events] = await Promise.all([
    TrackingEvent.aggregate([
      { $match: inRange(range) },
      { $group: { _id: '$sessionId', start: { $min: '$ts' }, visitorId: { $first: '$visitorId' } } },
    ]),
    TrackingEvent.find({
      ...inRange(range),
      $or: [{ type: 'search' }, { type: 'page_view', path: /^\/universities\//, 'data.resumed': { $ne: true } }],
    }).select('type ts').lean(),
  ]);

  visits.forEach((v) => {
    const local = clock(v.start);
    const b = buckets.get(bucketOf(local.day));
    if (b) {
      b.visits += 1;
      b.visitors.add(v.visitorId);
    }
    hours[local.hour] += 1;
    weekdays[local.weekday] += 1;
  });
  events.forEach((e) => {
    const b = buckets.get(bucketOf(clock(e.ts).day));
    if (b) b[e.type === 'search' ? 'searches' : 'schoolViews'] += 1;
  });

  const series = [...buckets.values()].map((b) => ({ ...b, visitors: b.visitors.size }));
  return { timeZone, bucket, ...peaks(series, hours, weekdays) };
}

function peaks(series, hours, weekdays) {
  const top = series.reduce((best, b) => (b.visits > (best?.visits || 0) ? b : best), null);
  const busiestOf = (counts) => (Math.max(...counts) > 0 ? counts.indexOf(Math.max(...counts)) : null);
  return {
    series,
    busiest: top && { start: top.start, visits: top.visits },
    hours,
    busiestHour: busiestOf(hours),
    weekdays,
    busiestWeekday: busiestOf(weekdays) === null ? null : WEEKDAYS[busiestOf(weekdays)],
  };
}

module.exports = {
  SCHOOL_PAGE, rangeFor, overview, pageTimes, sectionTimes, searches, frustration, problemPages, funnels, signupTiming,
  fields, schools, busiest, peaks, localClock, weekOf, FUNNELS, followFunnels, FAILED_CALL, inRange,
};
