const request = require('supertest');
const mongoose = require('mongoose');
const University = require('../../models/University');
const migration = require('../../migrations/004-universities');
const seed = require('../../data/universities.seed.json');
const {
  connectTestDb, clearTestDb, disconnectTestDb, buildApp, createAdmin, DEFAULT_PASSWORD,
} = require('../helpers');

beforeAll(async () => {
  await connectTestDb();
  await University.init();
});
afterEach(clearTestDb);
afterAll(disconnectTestDb);

async function loggedInAgent() {
  const ctx = buildApp();
  const admin = await createAdmin();
  await ctx.agent.post('/api/auth/login').send({ email: admin.email, password: DEFAULT_PASSWORD }).expect(200);
  return ctx;
}

const school = (fields = {}) => ({
  short: 'TEST-U',
  name: 'Test University',
  city: 'Yaoundé',
  region: 'Centre',
  website: 'https://test.example',
  departments: [{ name: 'Computing', courses: ['Software Engineering', '  ', 'Networks'] }],
  ...fields,
});

describe('public reads', () => {
  test('lists schools in the order they were added, without Mongo internals', async () => {
    await University.create({ slug: 'a', short: 'A', name: 'A school', city: 'Buea' });
    await University.create({ slug: 'b', short: 'B', name: 'B school', city: 'Douala' });
    const { app } = buildApp();

    const res = await request(app).get('/api/universities').expect(200);
    expect(res.body.universities.map((u) => u.slug)).toEqual(['a', 'b']);
    expect(res.body.universities[0]).not.toHaveProperty('_id');
    expect(res.body.universities[0]).not.toHaveProperty('__v');
  });

  test('gets one school by slug, 404 when missing', async () => {
    await University.create({ slug: 'a', short: 'A', name: 'A school', city: 'Buea' });
    const { app } = buildApp();
    expect((await request(app).get('/api/universities/a').expect(200)).body.university.name).toBe('A school');
    await request(app).get('/api/universities/nope').expect(404);
  });
});

describe('changes need a login', () => {
  test('create, update and delete are 401 without a session', async () => {
    await University.create({ slug: 'a', short: 'A', name: 'A school', city: 'Buea' });
    const { app } = buildApp();
    await request(app).post('/api/universities').send(school()).expect(401);
    await request(app).put('/api/universities/a').send(school()).expect(401);
    await request(app).delete('/api/universities/a').expect(401);
    expect(await University.countDocuments()).toBe(1);
  });
});

describe('POST /api/universities', () => {
  test('creates a school, makes the slug from the short name and drops blank courses', async () => {
    const { agent } = await loggedInAgent();
    const res = await agent.post('/api/universities').send(school()).expect(201);
    expect(res.body.university).toMatchObject({
      slug: 'test-u',
      short: 'TEST-U',
      altName: null,
      departments: [{ name: 'Computing', courses: ['Software Engineering', 'Networks'] }],
    });
    expect(await University.exists({ slug: 'test-u' })).toBeTruthy();
  });

  test('rejects missing required fields and bad websites', async () => {
    const { agent } = await loggedInAgent();
    expect((await agent.post('/api/universities').send(school({ name: '  ' })).expect(400)).body.message).toMatch(/Name is required/);
    expect((await agent.post('/api/universities').send(school({ website: 'javascript:alert(1)' })).expect(400)).body.message).toMatch(/http/);
    expect((await agent.post('/api/universities').send(school({ departments: [{ courses: [] }] })).expect(400)).body.message).toMatch(/needs a name/);
    expect(await University.countDocuments()).toBe(0);
  });

  test('a duplicate slug is 409', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/universities').send(school()).expect(201);
    const res = await agent.post('/api/universities').send(school({ name: 'Other' })).expect(409);
    expect(res.body.message).toMatch(/URL name/);
  });
});

describe('PUT /api/universities/:slug', () => {
  test('updates the school, including renaming the slug', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/universities').send(school()).expect(201);

    const res = await agent.put('/api/universities/test-u').send(school({ slug: 'renamed', city: 'Douala', departments: [] })).expect(200);
    expect(res.body.university).toMatchObject({ slug: 'renamed', city: 'Douala', departments: [] });
    expect(await University.exists({ slug: 'test-u' })).toBeNull();
  });

  test('clears websiteNote when a website is set', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/universities').send(school({ website: '', websiteNote: 'Site down' })).expect(201);
    const res = await agent.put('/api/universities/test-u').send(school({ websiteNote: 'Site down' })).expect(200);
    expect(res.body.university.websiteNote).toBeNull();
  });

  test('404 for an unknown school, 409 when taking another slug', async () => {
    const { agent } = await loggedInAgent();
    await agent.put('/api/universities/nope').send(school()).expect(404);
    await agent.post('/api/universities').send(school()).expect(201);
    await agent.post('/api/universities').send(school({ short: 'OTHER' })).expect(201);
    await agent.put('/api/universities/other').send(school({ slug: 'test-u' })).expect(409);
  });
});

describe('DELETE /api/universities/:slug', () => {
  test('removes the school', async () => {
    const { agent } = await loggedInAgent();
    await agent.post('/api/universities').send(school()).expect(201);
    await agent.delete('/api/universities/test-u').expect(200);
    await agent.delete('/api/universities/test-u').expect(404);
    expect(await University.countDocuments()).toBe(0);
  });
});

describe('004-universities migration', () => {
  test('seeds an empty collection and leaves an edited one alone', async () => {
    const { db } = mongoose.connection;
    await migration.up(db);
    expect(await University.countDocuments()).toBe(seed.length);
    const first = await University.findOne().sort({ createdAt: 1 });
    expect(first.slug).toBe(seed[0].slug);

    await University.deleteOne({ slug: seed[0].slug });
    await migration.up(db);
    expect(await University.countDocuments()).toBe(seed.length - 1);
  });
});
