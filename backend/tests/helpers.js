const crypto = require('crypto');
const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../app');
const Admin = require('../models/Admin');
const RefreshToken = require('../models/RefreshToken');
const PasswordResetToken = require('../models/PasswordResetToken');
const PreAuthToken = require('../models/PreAuthToken');
const EmailVerificationToken = require('../models/EmailVerificationToken');
const { hashPassword } = require('../services/password');
const config = require('../config');

const DEFAULT_PASSWORD = 'correct-horse-battery';

async function connectTestDb() {
  if (!process.env.TEST_MONGO_URI) throw new Error('TEST_MONGO_URI not set; is tests/globalSetup.js running?');
  const dbName = `uniguide_test_${crypto.randomBytes(4).toString('hex')}`;
  await mongoose.connect(process.env.TEST_MONGO_URI, { dbName });
  await Promise.all([Admin.init(), RefreshToken.init(), PasswordResetToken.init(), PreAuthToken.init(), EmailVerificationToken.init()]);
}

function assertTestDb() {
  const name = mongoose.connection.db?.databaseName || '';
  if (!name.startsWith('uniguide_test_')) throw new Error(`Refusing to modify non-test database "${name}"`);
}

async function clearTestDb() {
  assertTestDb();
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

// Atlas users with plain readWrite can't drop databases
async function dropTestCollections() {
  assertTestDb();
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.drop().catch(() => {})));
}

async function disconnectTestDb() {
  if (mongoose.connection.readyState === 1) await dropTestCollections();
  await mongoose.disconnect();
}

// Tests skip the real DNS lookup unless they pass their own check
function buildApp({ rateLimits, emailDomainExists = async () => true } = {}) {
  const mailer = { sendPasswordReset: jest.fn().mockResolvedValue(), sendEmailVerification: jest.fn().mockResolvedValue() };
  const app = createApp({ mailer, rateLimits, emailDomainExists });
  return { app, mailer, agent: request.agent(app) };
}

async function createAdmin({ password = DEFAULT_PASSWORD, ...fields } = {}) {
  return Admin.create({
    name: 'Test Admin',
    email: 'admin@uniguide.cm',
    emailVerified: true,
    role: 'admin',
    password: await hashPassword(password),
    ...fields,
  });
}

function getCookie(res, name) {
  const header = (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${name}=`));
  if (!header) return undefined;
  return decodeURIComponent(header.split(';')[0].slice(name.length + 1));
}

function getCookieHeader(res, name) {
  return (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${name}=`));
}

const REFRESH_COOKIE = config.refreshToken.cookieName;
const SESSION_COOKIE = config.session.cookieName;
const PRE_AUTH_COOKIE = config.preAuth.cookieName;

module.exports = {
  DEFAULT_PASSWORD,
  REFRESH_COOKIE,
  SESSION_COOKIE,
  PRE_AUTH_COOKIE,
  connectTestDb,
  clearTestDb,
  dropTestCollections,
  disconnectTestDb,
  buildApp,
  createAdmin,
  getCookie,
  getCookieHeader,
};
