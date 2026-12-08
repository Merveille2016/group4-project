const request = require('supertest');
const Admin = require('../../models/Admin');
const EmailVerificationToken = require('../../models/EmailVerificationToken');
const {
  connectTestDb, clearTestDb, disconnectTestDb, buildApp, createAdmin, DEFAULT_PASSWORD, SESSION_COOKIE, getCookie,
} = require('../helpers');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

const RESEND_SENT = 'If that account still needs verifying, a new link has been sent.';
const newUser = { name: 'Jane Doe', email: 'jane@uniguide.cm', password: DEFAULT_PASSWORD };
const register = (app) => request(app).post('/api/auth/register').send(newUser);
const login = (app, email = newUser.email) => request(app).post('/api/auth/login').send({ email, password: DEFAULT_PASSWORD });
const verify = (app, token) => request(app).post('/api/auth/verify-email').send({ token });
const resend = (app, email) => request(app).post('/api/auth/resend-verification').send({ email });

// The email is sent without awaiting, so wait for the mock to be called
async function sentLinks(mailer, count = 1) {
  for (let i = 0; i < 100 && mailer.sendEmailVerification.mock.calls.length < count; i += 1) {
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  return mailer.sendEmailVerification.mock.calls.map(([email]) => email);
}
const tokenOf = (email) => new URL(email.link).searchParams.get('token');

describe('sign up sends a verification email', () => {
  test('new accounts start unverified and get a link', async () => {
    const { app, mailer } = buildApp();
    const res = await register(app).expect(201);
    expect(res.body.message).toMatch(/verify your account/);

    const [email] = await sentLinks(mailer);
    expect(email).toMatchObject({ to: 'jane@uniguide.cm', name: 'Jane Doe', hours: 24 });
    expect(email.link).toMatch(/\/verify-email\?token=[A-Za-z0-9_-]{43}$/);
    expect((await Admin.findOne({ email: newUser.email })).emailVerified).toBe(false);
  });

  test('sign up still works if the mail server fails', async () => {
    const { app, mailer } = buildApp();
    mailer.sendEmailVerification.mockRejectedValue(new Error('smtp down'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await register(app).expect(201);
    await sentLinks(mailer);
    spy.mockRestore();
  });
});

describe('login before verifying', () => {
  test('is refused with emailNotVerified and no session', async () => {
    const { app } = buildApp();
    await register(app).expect(201);

    const res = await login(app).expect(403);
    expect(res.body).toMatchObject({ emailNotVerified: true });
    expect(getCookie(res, SESSION_COOKIE)).toBeUndefined();
  });

  test('a wrong password still says invalid, so the flag gives nothing away', async () => {
    const { app } = buildApp();
    await register(app).expect(201);
    const res = await request(app).post('/api/auth/login').send({ email: newUser.email, password: 'wrong-password' }).expect(400);
    expect(res.body).not.toHaveProperty('emailNotVerified');
  });
});

describe('POST /api/auth/verify-email', () => {
  test('verifies the account, then login works', async () => {
    const { app, mailer } = buildApp();
    await register(app).expect(201);
    const [email] = await sentLinks(mailer);

    await verify(app, tokenOf(email)).expect(200);
    expect((await Admin.findOne({ email: newUser.email })).emailVerified).toBe(true);
    await login(app).expect(200);
  });

  test('a link only works once', async () => {
    const { app, mailer } = buildApp();
    await register(app).expect(201);
    const token = tokenOf((await sentLinks(mailer))[0]);

    await verify(app, token).expect(200);
    const res = await verify(app, token).expect(400);
    expect(res.body.message).toMatch(/invalid or has expired/);
  });

  test('rejects expired, made up and missing tokens', async () => {
    const { app, mailer } = buildApp();
    await register(app).expect(201);
    const token = tokenOf((await sentLinks(mailer))[0]);
    await EmailVerificationToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    await verify(app, token).expect(400);
    await verify(app, 'x'.repeat(43)).expect(400);
    await verify(app, undefined).expect(400);
    await verify(app, { $ne: '' }).expect(400);
    expect((await Admin.findOne({ email: newUser.email })).emailVerified).toBe(false);
  });
});

describe('POST /api/auth/resend-verification', () => {
  test('sends a new link and the old one stops working', async () => {
    const { app, mailer } = buildApp();
    await register(app).expect(201);
    const first = tokenOf((await sentLinks(mailer))[0]);

    const res = await resend(app, 'Jane@UniGuide.cm').expect(200);
    expect(res.body.message).toBe(RESEND_SENT);
    const second = tokenOf((await sentLinks(mailer, 2))[1]);

    await verify(app, first).expect(400);
    await verify(app, second).expect(200);
  });

  test('answers the same for unknown and already verified accounts, and sends nothing', async () => {
    const { app, mailer } = buildApp();
    await createAdmin();

    expect((await resend(app, 'nobody@uniguide.cm').expect(200)).body.message).toBe(RESEND_SENT);
    expect((await resend(app, 'admin@uniguide.cm').expect(200)).body.message).toBe(RESEND_SENT);
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(mailer.sendEmailVerification).not.toHaveBeenCalled();
  });

  test('rejects an invalid email', async () => {
    const { app } = buildApp();
    await resend(app, 'not-an-email').expect(400);
  });
});

describe('password reset', () => {
  test('also verifies the email, since the link proves ownership', async () => {
    const { app, mailer } = buildApp();
    await register(app).expect(201);
    await request(app).post('/api/auth/forgot-password').send({ email: newUser.email }).expect(200);
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    const token = new URL(mailer.sendPasswordReset.mock.calls[0][0].link).searchParams.get('token');

    await request(app).post('/api/auth/reset-password').send({ token, password: 'a-brand-new-password' }).expect(200);
    expect((await Admin.findOne({ email: newUser.email })).emailVerified).toBe(true);
  });
});
