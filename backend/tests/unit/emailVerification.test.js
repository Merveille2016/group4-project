const EmailVerificationToken = require('../../models/EmailVerificationToken');
const config = require('../../config');
const { sha256 } = require('../../services/tokenUtils');
const { createVerificationToken, consumeVerificationToken, buildVerifyLink } = require('../../services/emailVerification');
const { connectTestDb, clearTestDb, disconnectTestDb, createAdmin } = require('../helpers');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

describe('email verification tokens', () => {
  test('stores only the hash, with the configured expiry', async () => {
    const admin = await createAdmin({ emailVerified: false });
    const token = await createVerificationToken(admin);

    const doc = await EmailVerificationToken.findOne({ admin: admin._id });
    expect(doc.tokenHash).toBe(sha256(token));
    const hours = (doc.expiresAt - Date.now()) / 3600000;
    expect(hours).toBeCloseTo(config.emailVerification.hours, 0);
  });

  test('a new token replaces the old one', async () => {
    const admin = await createAdmin({ emailVerified: false });
    const first = await createVerificationToken(admin);
    const second = await createVerificationToken(admin);

    expect(await consumeVerificationToken(first)).toBeNull();
    expect((await consumeVerificationToken(second)).emailVerified).toBe(true);
  });

  test('consuming deletes the token, so two uses at once only verify once', async () => {
    const admin = await createAdmin({ emailVerified: false });
    const token = await createVerificationToken(admin);

    const results = await Promise.all([consumeVerificationToken(token), consumeVerificationToken(token)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await EmailVerificationToken.countDocuments()).toBe(0);
  });

  test('rejects tokens of the wrong type or length', async () => {
    expect(await consumeVerificationToken(undefined)).toBeNull();
    expect(await consumeVerificationToken('short')).toBeNull();
    expect(await consumeVerificationToken({ $ne: '' })).toBeNull();
  });

  test('builds the link from the app url', () => {
    expect(buildVerifyLink('abc')).toBe(`${config.appUrl.replace(/\/$/, '')}/verify-email?token=abc`);
  });
});
