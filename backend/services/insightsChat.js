const insights = require('./insights');
const journeys = require('./journeys');

const DEFAULT_DAYS = 7;
const MAX_DAYS = 90;
// Below this many visits a percentage says more about luck than about the site
const MIN_SAMPLE = 3;

const PAGE_NAMES = {
  '/': 'the home page',
  '/login': 'the login page',
  '/signup': 'the sign up page',
  '/forgot-password': 'the forgot password page',
  '/reset-password': 'the reset password page',
  '/verify-email': 'the verify email page',
  '/dashboard': 'the dashboard',
  [insights.SCHOOL_PAGE]: 'the school pages',
};

const SECTION_NAMES = {
  home: 'the top banner and search',
  'quick-access': 'the quick links',
  universities: 'the school list',
  programmes: 'the programmes',
  about: 'the about section',
  'school-hero': 'the school header',
  'auth-card': 'the form',
};

const pageName = (page) => PAGE_NAMES[page] || page;
const sectionName = (section) => SECTION_NAMES[section] || `the "${section}" section`;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

function duration(ms) {
  if (ms == null) return 'an unknown time';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return seconds % 60 ? `${minutes}m ${seconds % 60}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  return hours % 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : `${Math.floor(hours / 24)}d`;
}

const WEEKDAY_NAMES = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
const dayLabel = (day) => new Date(`${day}T12:00:00Z`)
  .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const hourLabel = (hour) => `${String(hour).padStart(2, '0')}:00`;

const period = (days) => (days === 1 ? 'the last day' : `the last ${days} days`);
const noVisits = (days) => [`No visits were recorded in ${period(days)} yet.`];

// "8 visits opened the login page. 6 of them (75%) submitted the form, 12s later on average."
function funnelLines(funnel, unit) {
  const [first, ...rest] = funnel.steps;
  if (first.count === 0) return null;
  const lines = [`${plural(first.count, unit)} ${lower(first.name)}.`];
  rest.forEach((step, i) => {
    const previous = funnel.steps[i];
    if (previous.count === 0) return;
    const timing = step.count > 0 && step.medianMsFromPrevious ? `, ${duration(step.medianMsFromPrevious)} later (median)` : '';
    lines.push(`${capital(lower(step.name))}: ${step.count} of ${previous.count} (${step.ofPrevious}%)${timing}.`);
  });
  return lines;
}

// The step where the biggest share of people gave up, if enough people got that far
function biggestDrop(funnels) {
  let worst = null;
  funnels.forEach((funnel) => {
    funnel.steps.slice(1).forEach((step, i) => {
      const previous = funnel.steps[i];
      if (previous.count < MIN_SAMPLE) return;
      const lost = 100 - step.ofPrevious;
      if (lost > 0 && (!worst || lost > worst.lost)) worst = { funnel, step, previous, lost };
    });
  });
  return worst;
}

function clickLabel(click) {
  const kind = click.type === 'rage_click' ? 'Rage clicks' : 'Clicks that did nothing';
  return `${kind} on ${click.target || 'an element'} on ${pageName(click.page)} (${plural(click.sessions, 'visit')})`;
}

const INTENTS = [
  {
    id: 'stuck',
    label: 'Where do users get stuck?',
    keywords: ['stuck', 'struggl', 'difficult', 'problem', 'trouble', 'hard', 'confus', 'frustrat', 'issue', 'pain'],
    async answer(range, days) {
      const [{ pages }, frustration, { funnels }] = await Promise.all([
        insights.problemPages(range), insights.frustration(range), insights.funnels(range),
      ]);
      if (pages.length === 0) return noVisits(days);

      const lines = [];
      const troubled = pages.filter((p) => p.issuesPerSession > 0).slice(0, 3);
      if (troubled.length === 0) {
        lines.push('No clear trouble spots: no rage clicks, dead clicks, errors or failed form submits.');
      }
      troubled.forEach((p, i) => {
        const parts = [
          p.failedRequests && plural(p.failedRequests, 'failed submit'),
          p.rageClicks && plural(p.rageClicks, 'rage click'),
          p.deadClicks && plural(p.deadClicks, 'click that did nothing', 'clicks that did nothing'),
          p.jsErrors && plural(p.jsErrors, 'error'),
        ].filter(Boolean);
        const lead = i === 0 ? `${capital(pageName(p.page))} has the most trouble` : `Next is ${pageName(p.page)}`;
        const exits = p.exitRate > 0 ? `, and ${p.exitRate}% of those visits ended there` : '';
        lines.push(`${lead}: ${parts.join(', ')} across ${plural(p.sessions, 'visit')}${exits}.`);
      });

      if (frustration.topClicks[0]) lines.push(`${clickLabel(frustration.topClicks[0])}.`);

      const drop = biggestDrop(funnels);
      if (drop) {
        lines.push(`The biggest drop is in "${drop.funnel.title}": only ${drop.step.ofPrevious}% of the ${drop.previous.count} who got to "${lower(drop.previous.name)}" went on to "${lower(drop.step.name)}".`);
      }
      return lines;
    },
  },
  {
    id: 'overview',
    label: 'How is the site doing?',
    keywords: ['overview', 'summary', 'doing', 'traffic', 'visitor', 'visits', 'how many', 'stats', 'general'],
    async answer(range, days) {
      const o = await insights.overview(range);
      if (o.sessions === 0) return noVisits(days);
      const loggedIn = Math.round((o.loggedInSessions / o.sessions) * 100);
      return [
        `In ${period(days)}: ${plural(o.sessions, 'visit')} from ${plural(o.visitors, 'visitor')}, with ${plural(o.pageViews, 'page view')}.`,
        `A typical visit lasts ${duration(o.medianSessionMs)}.`,
        `${plural(o.loggedInSessions, 'visit')} (${loggedIn}%) included a login.`,
      ];
    },
  },
  {
    id: 'login',
    topic: true,
    label: 'How is the login going?',
    keywords: ['login', 'log in', 'logging in', 'sign in', 'signin', 'sign-in'],
    async answer(range, days) {
      const [{ funnels }, frustration] = await Promise.all([insights.funnels(range), insights.frustration(range)]);
      const funnel = funnels.find((f) => f.id === 'login');
      const lines = funnelLines(funnel, 'visit');
      if (!lines) return [`Nobody opened the login page in ${period(days)}.`];

      const [, submitted, loggedIn] = funnel.steps;
      const gaveUp = submitted.count - loggedIn.count;
      if (gaveUp > 0) lines.push(`${plural(gaveUp, 'visit')} submitted the form but never got in.`);
      frustration.topFailedRequests
        .filter((r) => r.endpoint.startsWith('/api/auth/login') || r.endpoint.startsWith('/api/auth/2fa'))
        .slice(0, 3)
        .forEach((r) => lines.push(`"${r.message || `Error ${r.status}`}" was shown ${plural(r.events, 'time')} in ${plural(r.sessions, 'visit')}.`));
      return lines;
    },
  },
  {
    id: 'signup',
    topic: true,
    label: 'How is sign up going?',
    keywords: ['sign up', 'signup', 'sign-up', 'register', 'registration', 'new account', 'verif'],
    async answer(range, days) {
      const [{ funnels }, frustration] = await Promise.all([insights.funnels(range), insights.frustration(range)]);
      const lines = funnelLines(funnels.find((f) => f.id === 'signup'), 'visitor');
      if (!lines) return [`Nobody opened the sign up page in ${period(days)}.`];
      frustration.topFailedRequests
        .filter((r) => r.endpoint === '/api/auth/register' || r.endpoint === '/api/auth/verify-email')
        .slice(0, 3)
        .forEach((r) => lines.push(`"${r.message || `Error ${r.status}`}" was shown ${plural(r.events, 'time')}.`));
      return lines;
    },
  },
  {
    id: 'signupTime',
    topic: true,
    label: 'How long does sign up take?',
    // Longer than plain "sign up", so these beat the sign up flow question
    keywords: ['sign up take', 'signup take', 'to sign up', 'registration take', 'register take', 'sign up time', 'signup time', 'time to sign'],
    async answer(range, days) {
      const { form, emailLink, resends, dashboard } = await insights.signupTiming(range);
      if (form.opened === 0 && dashboard.accounts === 0) return [`Nobody started signing up in ${period(days)}.`];
      const lines = [];
      if (form.count > 0) {
        lines.push(`${form.count} of ${plural(form.opened, 'visitor')} who opened the sign up page finished the form. It took ${duration(form.medianMs)} (median), and 9 in 10 were done within ${duration(form.p90Ms)}.`);
      } else if (form.opened > 0) {
        lines.push(`${plural(form.opened, 'visitor')} opened the sign up page, but nobody finished the form.`);
      }
      if (emailLink.count > 0) {
        lines.push(`Opening the email link took ${duration(emailLink.medianMs)} after signing up (median, same browser only).`);
      }
      if (resends > 0) lines.push(`People asked for the email again ${plural(resends, 'time')}.`);
      if (dashboard.accounts > 0) {
        lines.push(dashboard.count > 0
          ? `${dashboard.count} of ${plural(dashboard.accounts, 'new account')} reached the dashboard, ${duration(dashboard.medianMs)} after creating the account (median); 9 in 10 within ${duration(dashboard.p90Ms)}.`
          : `None of the ${plural(dashboard.accounts, 'new account')} reached the dashboard yet.`);
      }
      return lines;
    },
  },
  {
    id: 'fields',
    topic: true,
    label: 'Which form fields give people trouble?',
    keywords: ['field', 'input', 'typing', 'confirm password', 'otp', 'form field', 'filling in', 'fill in'],
    async answer(range, days) {
      const { forms } = await insights.fields(range);
      if (forms.length === 0) return [`Nobody filled in a form in ${period(days)}.`];
      const worst = forms
        .flatMap((form) => form.fields.map((field) => ({ ...field, page: form.page })))
        .filter((f) => f.abandoned > 0 || f.errors > 0)
        .sort((a, b) => b.abandoned - a.abandoned || b.errors - a.errors)
        .slice(0, 3);
      if (worst.length === 0) {
        const slowest = forms.flatMap((form) => form.fields.map((field) => ({ ...field, page: form.page })))
          .sort((a, b) => b.medianMs - a.medianMs)[0];
        return [`No field made anyone give up or showed an error. The slowest is "${slowest.field}" on ${pageName(slowest.page)} (${duration(slowest.medianMs)} median).`];
      }
      return worst.map((f) => {
        const parts = [];
        if (f.abandoned > 0) parts.push(`${plural(f.abandoned, 'visit')} stopped there`);
        if (f.topErrors.length > 0) parts.push(`"${f.topErrors[0].message}" showed ${plural(f.topErrors[0].count, 'time')}`);
        if (f.deletes > 0) parts.push(`${plural(f.deletes, 'correction')}`);
        if (f.medianMs != null) parts.push(`${duration(f.medianMs)} spent in it (median)`);
        return `"${f.field}" on ${pageName(f.page)}: ${parts.join(', ')}.`;
      });
    },
  },
  {
    id: 'schools',
    topic: true,
    label: 'Which schools get the most visitors?',
    keywords: ['which school', 'popular school', 'per school', 'each school', 'top school', 'schools get', 'visited school'],
    async answer(range, days) {
      const { visitors, schools } = await insights.schools(range);
      const real = schools.filter((s) => !s.notFound);
      if (real.length === 0) return [`Nobody opened a school page in ${period(days)}.`];
      const top = real.slice(0, 5)
        .map((s) => `${s.title || s.slug} (${plural(s.visitors, 'visitor')}, about ${s.perDay} a day, ${duration(s.medianMs)} per visit)`);
      const lines = [
        `${plural(visitors, 'visitor')} looked at ${plural(real.length, 'school')} in ${period(days)}.`,
        `Most visited: ${top.join('; ')}.`,
      ];
      const missing = schools.filter((s) => s.notFound).reduce((n, s) => n + s.views, 0);
      if (missing > 0) lines.push(`${plural(missing, 'view')} landed on a school page that doesn't exist.`);
      return lines;
    },
  },
  {
    id: 'busiest',
    topic: true,
    label: 'When is the site busiest?',
    keywords: ['busiest', 'busy', 'peak', 'what time', 'which day', 'trend', 'over time', 'daily', 'weekly', 'season', 'most active'],
    async answer(range, days) {
      const r = await insights.busiest(range);
      const total = r.series.reduce((n, b) => n + b.visits, 0);
      if (total === 0) return noVisits(days);

      const lines = [];
      if (r.series.length > 1) {
        const average = Math.round((total / r.series.length) * 10) / 10;
        const when = r.bucket === 'week' ? `week was the one starting ${dayLabel(r.busiest.start)}` : `day was ${dayLabel(r.busiest.start)}`;
        lines.push(`The busiest ${when}, with ${plural(r.busiest.visits, 'visit')} (about ${average} a ${r.bucket} on average).`);
      }
      const weekday = days >= 7 ? `, and ${WEEKDAY_NAMES[r.busiestWeekday]} is the busiest day of the week` : '';
      lines.push(`Most visits start between ${hourLabel(r.busiestHour)} and ${hourLabel((r.busiestHour + 1) % 24)}${weekday} (${r.timeZone} time).`);

      // Compare the two halves of the period to see which way it is going
      if (r.series.length >= 4 && total >= MIN_SAMPLE * 2) {
        const half = Math.floor(r.series.length / 2);
        const first = r.series.slice(0, half).reduce((n, b) => n + b.visits, 0);
        const second = r.series.slice(-half).reduce((n, b) => n + b.visits, 0);
        const change = first ? Math.round(((second - first) / first) * 100) : null;
        if (change === null) lines.push('All the visits came in the second half of the period.');
        else if (Math.abs(change) < 10) lines.push('Visits stayed about the same through the period.');
        else lines.push(`Visits went ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% in the second half of the period.`);
      }
      return lines;
    },
  },
  {
    id: 'search',
    topic: true,
    label: 'What are people searching for?',
    keywords: ['search', 'query', 'queries', 'look for', 'looking for', 'result', 'nothing found', 'typed'],
    async answer(range, days) {
      const [s, { funnels }] = await Promise.all([insights.searches(range), insights.funnels(range)]);
      if (s.searches === 0) return [`Nobody searched in ${period(days)}.`];

      const lines = [`${plural(s.searches, 'search', 'searches')} in ${plural(s.sessions, 'visit')}. ${s.noResults} (${s.noResultRate}%) found nothing.`];
      if (s.topQueries.length) lines.push(`Most searched: ${s.topQueries.slice(0, 5).map((q) => `"${q.query}" (${q.searches})`).join(', ')}.`);
      if (s.noResultQueries.length) lines.push(`Found nothing for: ${s.noResultQueries.slice(0, 5).map((q) => `"${q.query}" (${q.searches})`).join(', ')}.`);

      const [, gotResults, opened] = funnels.find((f) => f.id === 'search').steps;
      if (gotResults.count > 0) lines.push(`${opened.ofPrevious}% of visits that got results went on to open a school page.`);
      return lines;
    },
  },
  {
    id: 'findSchool',
    topic: true,
    label: 'Do people find the schools?',
    keywords: ['find', 'school', 'universit', 'browse', 'institut'],
    async answer(range, days) {
      const [{ funnels }, { pages }] = await Promise.all([insights.funnels(range), insights.pageTimes(range)]);
      const funnel = funnels.find((f) => f.id === 'findSchool');
      const lines = funnelLines(funnel, 'visit');
      if (!lines) return [`Nobody opened the home page in ${period(days)}.`];
      const schools = pages.find((p) => p.page === insights.SCHOOL_PAGE);
      if (schools) lines.push(`On a school page people spend ${duration(schools.medianMs)} per visit (median).`);
      return lines;
    },
  },
  {
    id: 'time',
    label: 'Where do people spend the most time?',
    keywords: ['time', 'spend', 'spent', 'longest', 'section', 'pages', 'most viewed', 'popular', 'position'],
    async answer(range, days) {
      const [{ pages }, { sections }, { totals }] = await Promise.all([
        insights.pageTimes(range), insights.sectionTimes(range), journeys.timeSpent(range),
      ]);
      if (pages.length === 0) return noVisits(days);

      const top = [...pages].sort((a, b) => b.totalMs - a.totalMs).slice(0, 4);
      const lines = [
        `In ${period(days)}, visitors spent ${duration(totals.totalMs)} on the site: about ${duration(totals.avgPerVisitorMs)} per person and ${duration(totals.avgPerVisitMs)} per visit.`,
      ];
      lines.push(`Most time goes to ${top.map((p) => `${pageName(p.page)} (${duration(p.medianMs)} per visit, ${plural(p.sessions, 'visit')})`).join('; ')}.`);
      top.slice(0, 2).forEach((p) => {
        const parts = sections.filter((s) => s.page === p.page).slice(0, 3);
        if (parts.length > 1) {
          lines.push(`On ${pageName(p.page)}, the most time is spent on ${parts.map((s) => `${sectionName(s.section)} (${duration(s.medianMs)})`).join(', ')}.`);
        }
      });
      return lines;
    },
  },
  {
    id: 'leaving',
    label: 'Where do people leave the site?',
    keywords: ['leave', 'leaving', 'exit', 'drop', 'quit', 'abandon', 'bounce', 'give up', 'gave up'],
    async answer(range, days) {
      const { pages } = await insights.pageTimes(range);
      if (pages.length === 0) return noVisits(days);
      const top = pages.filter((p) => p.exits > 0).sort((a, b) => b.exits - a.exits).slice(0, 3);
      return [
        `Most visits end on ${top.map((p) => `${pageName(p.page)} (${plural(p.exits, 'visit')}, ${p.exitRate}% of its visits)`).join('; ')}.`,
        'A high share on a page where people should carry on, like login or sign up, means they gave up there.',
      ];
    },
  },
  {
    id: 'errors',
    label: 'Any errors or broken buttons?',
    keywords: ['error', 'broken', 'bug', 'crash', 'rage', 'dead', 'click', 'button', 'not working', 'fail'],
    async answer(range, days) {
      const [f, o] = await Promise.all([insights.frustration(range), insights.overview(range)]);
      if (o.sessions === 0) return noVisits(days);
      if (f.sessionsAffected === 0) return [`No errors, rage clicks, dead clicks or failed submits in ${period(days)}.`];

      const lines = [
        `${plural(f.sessionsAffected, 'visit')} hit a problem: ${plural(f.rageClicks.events, 'rage click')}, `
          + `${plural(f.deadClicks.events, 'click that did nothing', 'clicks that did nothing')}, `
          + `${plural(f.jsErrors.events, 'page error')} and ${plural(f.failedRequests.events, 'failed submit')}.`,
      ];
      f.topClicks.slice(0, 2).forEach((c) => lines.push(`${clickLabel(c)}.`));
      f.topErrors.slice(0, 2).forEach((e) => lines.push(`Error on ${pageName(e.page)}: "${e.message}" (${plural(e.events, 'time')}).`));
      return lines;
    },
  },
  {
    id: 'passwordReset',
    topic: true,
    label: 'Do password resets work?',
    keywords: ['reset', 'forgot', 'forgotten', 'new password'],
    async answer(range, days) {
      const { funnels } = await insights.funnels(range);
      return funnelLines(funnels.find((f) => f.id === 'passwordReset'), 'visitor')
        || [`Nobody opened the forgot password page in ${period(days)}.`];
    },
  },
];

const QUESTIONS = INTENTS.map(({ id, label }) => ({ id, label }));

// Longer keyword matches count for more, so "sign up" beats "sign".
// A question naming a flow (login, search...) is about that flow, even
// when it also says "problem" or "how many".
function matchIntent(question) {
  const text = question.toLowerCase();
  let best = null;
  let bestScore = 0;
  INTENTS.forEach((intent) => {
    const matched = intent.keywords.reduce((sum, k) => (text.includes(k) ? sum + k.length : sum), 0);
    const score = matched && intent.topic ? matched + 1000 : matched;
    if (score > bestScore) {
      best = intent;
      bestScore = score;
    }
  });
  return best;
}

// "last 30 days", "today", "this week", "this month"
function daysFrom(question) {
  const text = question.toLowerCase();
  const match = text.match(/(\d+)\s*days?/);
  if (match) return Math.min(Math.max(Number(match[1]), 1), MAX_DAYS);
  if (/\btoday\b|\b24 hours\b/.test(text)) return 1;
  if (/\bweek\b/.test(text)) return 7;
  if (/\bmonth\b/.test(text)) return 30;
  return null;
}

const HELP = [
  "I didn't catch that. I can answer questions like:",
  ...QUESTIONS.map((q) => `• ${q.label}`),
  'You can add a period, like "in the last 30 days".',
];

async function ask({ question = '', intent: intentId, days: requestedDays } = {}) {
  const intent = intentId ? INTENTS.find((i) => i.id === intentId) : matchIntent(question);
  const days = daysFrom(question) || requestedDays || DEFAULT_DAYS;
  if (!intent) return { intent: null, days, lines: HELP };

  const lines = await intent.answer(insights.rangeFor(days), days);
  return { intent: intent.id, title: intent.label, days, lines };
}

module.exports = { ask, matchIntent, daysFrom, duration, QUESTIONS };
