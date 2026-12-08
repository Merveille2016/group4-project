const Admin = require('../models/Admin');
const EmailVerificationToken = require('../models/EmailVerificationToken');
const config = require('../config');
const { randomToken, sha256 } = require('./tokenUtils');

// Any earlier link stops working
async function createVerificationToken(admin) {
  await EmailVerificationToken.deleteMany({ admin: admin._id });

  const token = randomToken();
  await EmailVerificationToken.create({
    admin: admin._id,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + config.emailVerification.hours * 60 * 60 * 1000),
  });
  return token;
}

// Deletes the token as it's used, so a link only works once. Returns the verified admin or null.
async function consumeVerificationToken(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const record = await EmailVerificationToken.findOneAndDelete({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
  if (!record) return null;
  return Admin.findByIdAndUpdate(record.admin, { $set: { emailVerified: true } }, { returnDocument: 'after' });
}

function buildVerifyLink(token) {
  return `${config.appUrl.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
}

// Creates a token and emails the link. Not awaited by callers, so failures are only logged.
function sendVerification(mailer, admin) {
  return createVerificationToken(admin)
    .then((token) => mailer.sendEmailVerification({
      to: admin.email,
      name: admin.name,
      link: buildVerifyLink(token),
      hours: config.emailVerification.hours,
    }))
    .catch((err) => console.error('[verify-email] could not send verification email:', err.message));
}

module.exports = { createVerificationToken, consumeVerificationToken, buildVerifyLink, sendVerification };
