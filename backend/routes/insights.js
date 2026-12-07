const express = require('express');
const config = require('../config');
const { protect } = require('../middleware/authMiddleware');
const insights = require('../services/insights');
const chat = require('../services/insightsChat');
const dailyStats = require('../services/dailyStats');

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
// The busiest report can also read the daily summaries, which go back further
const MAX_HISTORY_DAYS = 366;

function parseDays(value, max = MAX_DAYS) {
  if (value === undefined) return DEFAULT_DAYS;
  const days = Number(value);
  return Number.isInteger(days) && days >= 1 && days <= max ? days : null;
}

// Every logged in account is an admin for now; roles come later
function createInsightsRouter() {
  const router = express.Router();

  // The dashboard chat: suggested questions, and answers in plain sentences
  router.get('/questions', protect, (req, res) => res.json({ questions: chat.QUESTIONS }));

  router.post('/ask', protect, async (req, res) => {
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

  router.get('/:report', protect, async (req, res) => {
    if (!Object.hasOwn(REPORTS, req.params.report)) return res.status(404).json({ message: 'Unknown report' });

    const max = req.params.report === 'busiest' ? MAX_HISTORY_DAYS : MAX_DAYS;
    const days = parseDays(req.query.days, max);
    if (!days) return res.status(400).json({ message: `days must be a whole number from 1 to ${max}` });

    const range = insights.rangeFor(days);
    if (req.params.report === 'busiest' && days > config.tracking.retentionDays) {
      return res.json({ days, ...await dailyStats.history(range) });
    }
    const page = typeof req.query.page === 'string' ? req.query.page : undefined;
    const report = await REPORTS[req.params.report](range, { page });
    return res.json({ days, ...report });
  });

  return router;
}

module.exports = { createInsightsRouter };
