const request = require('supertest');
const Admin = require('../../models/Admin');
const {
  connectTestDb, clearTestDb, disconnectTestDb, buildApp, createAdmin, DEFAULT_PASSWORD,
} = require('../helpers');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

async function loggedInAs(fields) {
  const { agent } = buildApp();
  const account = await createAdmin(fields);
  await agent.post('/api/auth/login').send({ email: account.email, password: DEFAULT_PASSWORD }).expect(200);
  return { agent, account };
}

test('only admins can list people or change roles', async () => {
  const { app } = buildApp();
  await request(app).get('/api/admin/users').expect(401);
  const { agent } = await loggedInAs({ email: 'user@uniguide.cm', role: 'user' });
  await agent.get('/api/admin/users').expect(403);
  const other = await createAdmin({ email: 'other@uniguide.cm', role: 'user' });
  await agent.put(`/api/admin/users/${other._id}/role`).send({ role: 'admin' }).expect(403);
});

test('lists people newest first, ten at a time, and searches by name or email', async () => {
  const { agent } = await loggedInAs({ email: 'boss@uniguide.cm', name: 'The Boss' });
  for (let i = 0; i < 11; i++) {
    await Admin.collection.insertOne({
      email: `student${i}@uniguide.cm`, name: `Student ${i}`, password: 'x', role: 'user', createdAt: new Date(Date.now() - (i + 1) * 60000),
    });
  }

  const first = await agent.get('/api/admin/users').expect(200);
  expect(first.body.total).toBe(12);
  expect(first.body.users).toHaveLength(10);
  expect(first.body.users[0]).toMatchObject({ email: 'boss@uniguide.cm', role: 'admin', isYou: true });
  expect(first.body.users[0]).not.toHaveProperty('password');
  const rest = await agent.get('/api/admin/users?skip=10').expect(200);
  expect(rest.body.users.map((u) => u.email)).toEqual(['student9@uniguide.cm', 'student10@uniguide.cm']);

  const found = await agent.get('/api/admin/users?search=STUDENT 1').expect(200);
  expect(found.body.users.map((u) => u.email).sort()).toEqual(['student10@uniguide.cm', 'student1@uniguide.cm']);
  // Search text is matched as text, not as a pattern
  expect((await agent.get('/api/admin/users?search=.*').expect(200)).body.total).toBe(0);
  await agent.get('/api/admin/users?skip=-1').expect(400);
});

test('an admin can promote and demote other people', async () => {
  const { agent } = await loggedInAs({ email: 'boss@uniguide.cm' });
  const student = await createAdmin({ email: 'student@uniguide.cm', role: 'user' });

  const promoted = await agent.put(`/api/admin/users/${student._id}/role`).send({ role: 'admin' }).expect(200);
  expect(promoted.body.user).toMatchObject({ email: 'student@uniguide.cm', role: 'admin', isYou: false });
  expect((await Admin.findById(student._id)).role).toBe('admin');

  await agent.put(`/api/admin/users/${student._id}/role`).send({ role: 'user' }).expect(200);
  expect((await Admin.findById(student._id)).role).toBe('user');
});

test('nobody can remove their own admin role or the last admin', async () => {
  const { agent, account } = await loggedInAs({ email: 'boss@uniguide.cm' });
  const res = await agent.put(`/api/admin/users/${account._id}/role`).send({ role: 'user' }).expect(400);
  expect(res.body.message).toMatch(/your own admin role/);

  // With a second admin, the first can still not demote themselves but can demote the other
  const second = await createAdmin({ email: 'second@uniguide.cm' });
  await agent.put(`/api/admin/users/${second._id}/role`).send({ role: 'user' }).expect(200);
  expect(await Admin.countDocuments({ role: 'admin' })).toBe(1);
});

test('rejects unknown roles and accounts', async () => {
  const { agent } = await loggedInAs({ email: 'boss@uniguide.cm' });
  const student = await createAdmin({ email: 'student@uniguide.cm', role: 'user' });
  await agent.put(`/api/admin/users/${student._id}/role`).send({ role: 'owner' }).expect(400);
  await agent.put('/api/admin/users/not-an-id/role').send({ role: 'admin' }).expect(404);
  await agent.put('/api/admin/users/64b7f0000000000000000000/role').send({ role: 'admin' }).expect(404);
});
