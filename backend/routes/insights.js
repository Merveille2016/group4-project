const express = require('express');
const config = require('../config');
const { protect, requireAdmin } = require('../middleware/authMiddleware');
const insights = require('../services/insights');
const chat = require('../services/insightsChat');
const dailyStats = require('../services/dailyStats');
const journeys = require('../services/journeys');

const REPORTS = {
  overview: insights.overview,
  pages: insights.pageTimes,
  sections: insights.sectionTimes,
  searches: insights.searches,
  frustration: insights.frustration,
  'problem-pages': insights.problemPages,
  funnels: insights.funnels,
  'signup-timing': insights.signupTiming,
  fields: insights.fields,
  schools: insights.schools,
  busiest: insights.busiest,
};

const DEFAULT_DAYS = 7;
const MAX_DAYS = 90;
// These reports can also read the daily summaries, which go back further
const MAX_HISTORY_DAYS = 366;
const HISTORY = { busiest: dailyStats.history, schools: dailyStats.schoolHistory };

function parseDays(value, max = MAX_DAYS) {
  if (value === undefined) return DEFAULT_DAYS;
  const days = Number(value);
  return Number.isInteger(days) && days >= 1 && days <= max ? days : null;
}

// Visitor data, names and emails included, is for admins only
function createInsightsRouter() {
  const router = express.Router();
  router.use(protect, requireAdmin);

  // The dashboard chat: suggested questions, and answers in plain sentences
  router.get('/questions', (req, res) => res.json({ questions: chat.QUESTIONS }));

  router.post('/ask', async (req, res) => {
    const { question = '', intent, days } = req.body || {};
    if (typeof question !== 'string' || question.length > 300) {
      return res.status(400).json({ message: 'The question must be text of at most 300 characters' });
    }
    if (intent !== undefined && !chat.QUESTIONS.some((q) => q.id === intent)) {
      return res.status(400).json({ message: 'Unknown question' });
    }
    if (!question.trim() && intent === undefined) return res.status(400).json({ message: 'Ask a question' });
    if (days !== undefined && parseDays(days) === null) {
      return res.status(400).json({ message: `days must be a whole number from 1 to ${MAX_DAYS}` });
    }
    return res.json(await chat.ask({ question, intent, days: days === undefined ? undefined : parseDays(days) }));
  });

  // Visits one by one: who it was, what went wrong, and the full timeline
  // Time spent on the site, per feature and per person (ten people a page)
  router.get('/time', async (req, res) => {
    const days = parseDays(req.query.days);
    if (!days) return res.status(400).json({ message: `days must be a whole number from 1 to ${MAX_DAYS}` });
    const skip = req.query.skip === undefined ? 0 : Number(req.query.skip);
    if (!Number.isInteger(skip) || skip < 0) return res.status(400).json({ message: 'skip must be a whole number' });
    return res.json({ days, ...await journeys.timeSpent(insights.rangeFor(days), { skip }) });
  });

  router.get('/visits', async (req, res) => {
    const days = parseDays(req.query.days);
    if (!days) return res.status(400).json({ message: `days must be a whole number from 1 to ${MAX_DAYS}` });
    const filter = req.query.filter === 'all' ? 'all' : 'trouble';
    const funnel = typeof req.query.funnel === 'string' ? req.query.funnel : undefined;
    const school = typeof req.query.school === 'string' ? req.query.school : undefined;
    const visitor = typeof req.query.visitor === 'string' ? req.query.visitor : undefined;
    if (visitor !== undefined && !/^[A-Za-z0-9_-]{8,64}$/.test(visitor)) return res.status(400).json({ message: 'Unknown visitor' });
    if (school !== undefined && !/^[a-z0-9-]{1,80}$/i.test(school)) return res.status(400).json({ message: 'Unknown school' });
    const skip = req.query.skip === undefined ? 0 : Number(req.query.skip);
    if (!Number.isInteger(skip) || skip < 0) return res.status(400).json({ message: 'skip must be a whole number' });
    // One page of the list at a time
    const limit = req.query.limit === undefined ? journeys.LIST_LIMIT : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > journeys.LIST_LIMIT) {
      return res.status(400).json({ message: `limit must be a whole number from 1 to ${journeys.LIST_LIMIT}` });
    }
    const result = await journeys.visits(insights.rangeFor(days), {
      filter, funnel, stoppedAt: Number(req.query.stoppedAt), reached: Number(req.query.reached), school, visitor, skip, limit,
    });
    if (!result) return res.status(400).json({ message: 'Unknown funnel step' });
    return res.json({ days, filter, ...result });
  });

  router.get('/visits/:sessionId', async (req, res) => {
    const result = await journeys.visit(req.params.sessionId);
    if (!result) return res.status(404).json({ message: 'Visit not found' });
    return res.json(result);
  });

  router.get('/:report', async (req, res) => {
    if (!Object.hasOwn(REPORTS, req.params.report)) return res.status(404).json({ message: 'Unknown report' });

    const max = Object.hasOwn(HISTORY, req.params.report) ? MAX_HISTORY_DAYS : MAX_DAYS;
    const days = parseDays(req.query.days, max);
    if (!days) return res.status(400).json({ message: `days must be a whole number from 1 to ${max}` });

    const range = insights.rangeFor(days);
    if (Object.hasOwn(HISTORY, req.params.report) && days > config.tracking.retentionDays) {
      return res.json({ days, ...await HISTORY[req.params.report](range) });
    }
    const page = typeof req.query.page === 'string' ? req.query.page : undefined;
    const report = await REPORTS[req.params.report](range, { page });
    return res.json({ days, ...report });
  });

  return router;
}

module.exports = { createInsightsRouter };
