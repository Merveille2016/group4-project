const nodemailer = require('nodemailer');
const defaultConfig = require('../config');

// Without SMTP_HOST the link is printed to the console instead
function createMailer(config = defaultConfig) {
  const { smtp } = config;
  const transport = smtp.host
    ? nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    })
    : null;

  // Without SMTP the link goes to the console so development still works
  async function send({ to, subject, lines, what, link }) {
    if (!transport) {
      if (config.isProduction) {
        console.error(`[mailer] SMTP_HOST is not set, so the ${what} email was not sent.`);
      } else {
        console.log(`[mailer] SMTP not configured. ${what[0].toUpperCase()}${what.slice(1)} link for ${to}:\n  ${link}`);
      }
      return;
    }
    await transport.sendMail({ from: smtp.from, to, subject, text: lines.join('\n') });
  }

  const greeting = (name) => (name ? `Hello ${name},` : 'Hello,');

  return {
    sendPasswordReset({ to, name, link, minutes }) {
      return send({
        to,
        link,
        what: 'password reset',
        subject: 'Reset your UniGuide Cameroon password',
        lines: [
          greeting(name),
          '',
          'Someone asked to reset the password for this account. If it was you, open this link:',
          link,
          '',
          `The link works once and expires in ${minutes} minutes.`,
          'If you did not ask for this, ignore this email; your password stays the same.',
        ],
      });
    },

    sendEmailVerification({ to, name, link, hours }) {
      return send({
        to,
        link,
        what: 'email verification',
        subject: 'Confirm your UniGuide Cameroon email',
        lines: [
          greeting(name),
          '',
          'Thanks for signing up to UniGuide Cameroon. Open this link to confirm your email address:',
          link,
          '',
          `The link works once and expires in ${hours} hours.`,
          'If you did not create an account, ignore this email.',
        ],
      });
    },
  };
}

module.exports = { createMailer };
