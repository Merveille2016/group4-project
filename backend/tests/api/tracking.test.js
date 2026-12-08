const request = require('supertest');
const TrackingEvent = require('../../models/TrackingEvent');
const {
  connectTestDb, clearTestDb, disconnectTestDb, buildApp, createAdmin, DEFAULT_PASSWORD,
} = require('../helpers');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

const batch = (events) => ({ visitorId: 'visitor-0001', sessionId: 'session-0001', events });
const pageView = { type: 'page_view', path: '/', durationMs: 4000 };

// sendBeacon posts the JSON as text/plain
const sendBeacon = (agent, body) => agent.post('/api/track')
  .set('Content-Type', 'text/plain;charset=UTF-8')
  .send(typeof body === 'string' ? body : JSON.stringify(body));

describe('POST /api/track', () => {
  test('saves an anonymous batch sent as plain text', async () => {
    const { agent } = buildApp();
    await sendBeacon(agent, batch([pageView, { type: 'search', path: '/', data: { query: 'Buea', results: 3 } }])).expect(204);

    const saved = await TrackingEvent.find().sort({ type: 1 }).lean();
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ type: 'page_view', path: '/', durationMs: 4000, sessionId: 'session-0001' });
    expect(saved[0].admin).toBeUndefined();
    expect(saved[1].data).toEqual({ query: 'Buea', results: 3 });
  });

  test('also accepts a JSON body', async () => {
    const { agent } = buildApp();
    await agent.post('/api/track').send(batch([pageView])).expect(204);
    expect(await TrackingEvent.countDocuments()).toBe(1);
  });

  test('links events to the logged in account', async () => {
    const { agent } = buildApp();
    const admin = await createAdmin();
    await agent.post('/api/auth/login').send({ email: admin.email, password: DEFAULT_PASSWORD }).expect(200);

    await sendBeacon(agent, batch([pageView])).expect(204);
    const [saved] = await TrackingEvent.find().lean();
    expect(saved.admin.toString()).toBe(admin.id);
  });

  test('a batch of only unknown events saves nothing but still succeeds', async () => {
    const { agent } = buildApp();
    await sendBeacon(agent, batch([{ type: 'nope', path: '/' }])).expect(204);
    expect(await TrackingEvent.countDocuments()).toBe(0);
  });

  test('rejects broken JSON and malformed batches', async () => {
    const { agent } = buildApp();
    await sendBeacon(agent, '{not json').expect(400);
    await sendBeacon(agent, { events: [pageView] }).expect(400);
    await agent.post('/api/track').expect(400);
    expect(await TrackingEvent.countDocuments()).toBe(0);
  });

  test('rejects bodies over 32kb', async () => {
    const { agent } = buildApp();
    await sendBeacon(agent, 'x'.repeat(33 * 1024)).expect(413);
  });

  test('is rate limited per network', async () => {
    const { app } = buildApp({ rateLimits: { track: { windowMinutes: 1, max: 2 } } });
    await sendBeacon(request(app), batch([pageView])).expect(204);
    await sendBeacon(request(app), batch([pageView])).expect(204);
    await sendBeacon(request(app), batch([pageView])).expect(429);
  });
});

describe('POST /api/track/forget', () => {
  test('deletes everything from that browser and nothing else', async () => {
    const { agent } = buildApp();
    await sendBeacon(agent, batch([pageView])).expect(204);
    await sendBeacon(agent, { ...batch([pageView]), visitorId: 'visitor-0002' }).expect(204);

    await agent.post('/api/track/forget').set('Content-Type', 'text/plain').send(JSON.stringify({ visitorId: 'visitor-0001' })).expect(204);
    const left = await TrackingEvent.find().lean();
    expect(left.map((e) => e.visitorId)).toEqual(['visitor-0002']);
  });

  test('rejects a missing or odd id', async () => {
    const { agent } = buildApp();
    await agent.post('/api/track/forget').set('Content-Type', 'text/plain').send('{}').expect(400);
    await agent.post('/api/track/forget').set('Content-Type', 'text/plain').send(JSON.stringify({ visitorId: { $ne: null } })).expect(400);
    await agent.post('/api/track/forget').set('Content-Type', 'text/plain').send('not json').expect(400);
  });
});
