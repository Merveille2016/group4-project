const request = require('supertest');
const Admin = require('../../models/Admin');
const TrackingEvent = require('../../models/TrackingEvent');
const {
  connectTestDb, clearTestDb, disconnectTestDb, buildApp, createAdmin, DEFAULT_PASSWORD,
} = require('../helpers');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

async function loggedIn() {
  const { agent } = buildApp();
  const admin = await createAdmin();
  await agent.post('/api/auth/login').send({ email: admin.email, password: DEFAULT_PASSWORD }).expect(200);
  return agent;
}

const pageView = (path, sessionId) => ({
  visitorId: 'visitor-0001', sessionId, type: 'page_view', path, ts: new Date(), durationMs: 1000, data: {},
  expiresAt: new Date(Date.now() + 60000),
});

describe('GET /api/admin/insights/:report', () => {
  test('needs a login', async () => {
    const { app } = buildApp();
    await request(app).get('/api/admin/insights/overview').expect(401);
  });

  test('returns a report for the last 7 days by default', async () => {
    const agent = await loggedIn();
    await TrackingEvent.insertMany([pageView('/', 'session-1'), pageView('/login', 'session-2')]);

    const res = await agent.get('/api/admin/insights/overview').expect(200);
    expect(res.body).toMatchObject({ days: 7, sessions: 2, pageViews: 2 });
  });

  test('every report answers', async () => {
    const agent = await loggedIn();
    for (const report of ['overview', 'pages', 'sections', 'searches', 'frustration', 'problem-pages', 'funnels', 'signup-timing', 'fields', 'schools', 'busiest']) {
      const res = await agent.get(`/api/admin/insights/${report}?days=30`).expect(200);
      expect(res.body.days).toBe(30);
    }
  });

  test('the busiest report can go back a year using the daily summaries', async () => {
    const agent = await loggedIn();
    const res = await agent.get('/api/admin/insights/busiest?days=365').expect(200);
    expect(res.body).toMatchObject({ days: 365, bucket: 'month', fromSummaries: true });
    await agent.get('/api/admin/insights/busiest?days=367').expect(400);
    await agent.get('/api/admin/insights/funnels?days=365').expect(400);
    const schools = await agent.get('/api/admin/insights/schools?days=365').expect(200);
    expect(schools.body).toMatchObject({ days: 365, fromSummaries: true });
  });

  test('sections can be filtered by page', async () => {
    const agent = await loggedIn();
    const section = (path, name) => ({ ...pageView(path, 'session-1'), type: 'section_view', data: { section: name } });
    await TrackingEvent.insertMany([section('/', 'home'), section('/login', 'auth-card')]);

    const res = await agent.get('/api/admin/insights/sections').query({ page: '/login' }).expect(200);
    expect(res.body.sections.map((s) => s.section)).toEqual(['auth-card']);
  });

  test('the chat lists its questions and answers them', async () => {
    const agent = await loggedIn();
    await TrackingEvent.insertMany([pageView('/', 'session-1')]);

    const { body } = await agent.get('/api/admin/insights/questions').expect(200);
    expect(body.questions[0]).toEqual({ id: 'stuck', label: 'Where do users get stuck?' });

    const byIntent = await agent.post('/api/admin/insights/ask').send({ intent: 'overview', days: 30 }).expect(200);
    expect(byIntent.body).toMatchObject({ intent: 'overview', days: 30 });
    expect(byIntent.body.lines[0]).toBe('In the last 30 days: 1 visit from 1 visitor, with 1 page view.');

    const byText = await agent.post('/api/admin/insights/ask').send({ question: 'where do people leave?' }).expect(200);
    expect(byText.body.intent).toBe('leaving');
  });

  test('the chat needs a login and a sensible question', async () => {
    const { app } = buildApp();
    await request(app).post('/api/admin/insights/ask').send({ question: 'hi' }).expect(401);

    const agent = await loggedIn();
    const ask = (body) => agent.post('/api/admin/insights/ask').send(body);
    await ask({}).expect(400);
    await ask({ question: '   ' }).expect(400);
    await ask({ question: 'x'.repeat(301) }).expect(400);
    await ask({ question: { $ne: '' } }).expect(400);
    await ask({ intent: 'toString' }).expect(400);
    await ask({ intent: 'overview', days: 0 }).expect(400);
  });

  test('rejects bad day counts and unknown reports', async () => {
    const agent = await loggedIn();
    await agent.get('/api/admin/insights/overview?days=0').expect(400);
    await agent.get('/api/admin/insights/overview?days=91').expect(400);
    await agent.get('/api/admin/insights/overview?days=abc').expect(400);
    await agent.get('/api/admin/insights/constructor').expect(404);
  });
});

describe('visits', () => {
  test('need a login', async () => {
    const { app } = buildApp();
    await request(app).get('/api/admin/insights/visits').expect(401);
    await request(app).get('/api/admin/insights/visits/session-1234').expect(401);
  });

  test('list visits and open one', async () => {
    const agent = await loggedIn();
    await TrackingEvent.insertMany([pageView('/', 'session-1234')]);

    const trouble = await agent.get('/api/admin/insights/visits').expect(200);
    expect(trouble.body).toMatchObject({ days: 7, filter: 'trouble', total: 0, visits: [] });
    const all = await agent.get('/api/admin/insights/visits?filter=all').expect(200);
    expect(all.body.visits.map((v) => v.sessionId)).toEqual(['session-1234']);

    const one = await agent.get('/api/admin/insights/visits/session-1234').expect(200);
    expect(one.body.events).toHaveLength(1);
    await agent.get('/api/admin/insights/visits/session-none').expect(404);
  });

  test('reject an unknown funnel step', async () => {
    const agent = await loggedIn();
    await agent.get('/api/admin/insights/visits?funnel=login&stoppedAt=9').expect(400);
    await agent.get('/api/admin/insights/visits?days=500').expect(400);
    await agent.get('/api/admin/insights/visits?skip=-1').expect(400);
    await agent.get('/api/admin/insights/visits?limit=0').expect(400);
    await agent.get('/api/admin/insights/visits?limit=51').expect(400);
    await agent.get('/api/admin/insights/visits?limit=5').expect(200);
    await agent.get('/api/admin/insights/visits?visitor=bad!').expect(400);
    const time = await agent.get('/api/admin/insights/time?days=30').expect(200);
    expect(time.body).toMatchObject({ days: 30, totals: { visits: 0 }, features: [], people: { total: 0, rows: [] } });
    await agent.get('/api/admin/insights/time?skip=-2').expect(400);
    await agent.get('/api/admin/insights/visits?school=../../x').expect(400);
    await agent.get('/api/admin/insights/visits?school=ictu').expect(200);
  });
});

describe('roles', () => {
  test('a regular user cannot see visitor data', async () => {
    const { agent } = buildApp();
    const user = await createAdmin({ email: 'user@uniguide.cm', role: 'user' });
    await agent.post('/api/auth/login').send({ email: user.email, password: DEFAULT_PASSWORD }).expect(200);

    const res = await agent.get('/api/admin/insights/overview').expect(403);
    expect(res.body.message).toBe('Only admins can do this');
    await agent.get('/api/admin/insights/visits').expect(403);
    await agent.post('/api/admin/insights/ask').send({ intent: 'overview' }).expect(403);
    await agent.get('/api/admin/secret-dashboard').expect(403);
    // Their own account still works
    await agent.get('/api/auth/me').expect(200);
  });

  test('a promotion applies without logging in again', async () => {
    const { agent } = buildApp();
    const user = await createAdmin({ email: 'user@uniguide.cm', role: 'user' });
    await agent.post('/api/auth/login').send({ email: user.email, password: DEFAULT_PASSWORD }).expect(200);
    await agent.get('/api/admin/insights/overview').expect(403);

    await Admin.updateOne({ _id: user._id }, { role: 'admin' });
    await agent.get('/api/admin/insights/overview').expect(200);
    expect((await agent.get('/api/auth/me').expect(200)).body.admin.role).toBe('admin');

    await Admin.updateOne({ _id: user._id }, { role: 'user' });
    await agent.get('/api/admin/insights/overview').expect(403);
  });
});
