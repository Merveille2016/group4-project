const nodemailer = require('nodemailer');
const defaultConfig = require('../config');

// The placeholder from .env.example counts as "not set up"
const PLACEHOLDER_HOSTS = new Set(['smtp.example.com']);

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// Without a real SMTP_HOST the link is printed to the console instead
function createMailer(config = defaultConfig) {
  const { smtp } = config;
  const configured = Boolean(smtp.host && !PLACEHOLDER_HOSTS.has(smtp.host));

  const transport = configured
    ? nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    })
    : null;

  // Gmail and most providers reject or rewrite mail "from" an address you didn't log in with
  const from = process.env.MAIL_FROM || (smtp.user ? `UniGuide Cameroon <${smtp.user}>` : smtp.from);

  return {
    configured,

    // Logs in to the SMTP server once at startup so a wrong password shows up straight away
    async verify() {
      if (!transport) {
        console.warn('⚠️  Email is not set up (SMTP_HOST/SMTP_USER/SMTP_PASS in .env). Password reset links will be printed here instead of emailed.');
        return false;
      }
      try {
        await transport.verify();
        console.log(`✅ EMAIL READY: sending as ${from} via ${smtp.host}:${smtp.port}`);
        return true;
      } catch (err) {
        console.error(`❌ EMAIL NOT WORKING (${smtp.host}:${smtp.port}): ${err.message}`);
        console.error('   Check SMTP_USER and SMTP_PASS in .env. For Gmail, SMTP_PASS must be an App Password, not your normal password.');
        return false;
      }
    },

    async sendPasswordReset({ to, name, link, minutes }) {
      if (!transport) {
        if (config.isProduction) {
          console.error('[mailer] SMTP is not configured, so the password reset email was not sent.');
        } else {
          console.log(`[mailer] SMTP not configured. Password reset link for ${to}:\n  ${link}`);
        }
        return;
      }

      const greeting = name ? `Hello ${name},` : 'Hello,';
      const info = await transport.sendMail({
        from,
        to,
        subject: 'Reset your UniGuide Cameroon password',
        text: [
          greeting,
          '',
          'Someone asked to reset the password for this account. If it was you, open this link:',
          link,
          '',
          `The link works once and expires in ${minutes} minutes.`,
          'If you did not ask for this, ignore this email; your password stays the same.',
        ].join('\n'),
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">${escapeHtml(greeting)}</h2>
            <p style="color: #555;">Someone asked to reset the password for this account. If it was you, click the button below:</p>
            <div style="margin: 30px 0;">
              <a href="${escapeHtml(link)}" style="background-color: #1e3a8a; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold;">Reset password</a>
            </div>
            <p style="color: #777; font-size: 14px;">Or copy this link into your browser:<br><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
            <p style="color: #777; font-size: 14px;">The link works once and expires in <strong>${minutes} minutes</strong>.</p>
            <p style="color: #777; font-size: 14px;">If you did not ask for this, ignore this email; your password stays the same.</p>
          </div>
        `,
      });
      console.log(`[mailer] Password reset email sent to ${to} (${info.messageId})`);
    },

    // Sign up needs this: an account can't log in until the email is confirmed
    async sendEmailVerification({ to, name, link, hours }) {
      if (!transport) {
        if (config.isProduction) {
          console.error('[mailer] SMTP is not configured, so the email verification email was not sent.');
        } else {
          console.log(`[mailer] SMTP not configured. Email verification link for ${to}:\n  ${link}`);
        }
        return;
      }

      const greeting = name ? `Hello ${name},` : 'Hello,';
      const info = await transport.sendMail({
        from,
        to,
        subject: 'Confirm your UniGuide Cameroon email',
        text: [
          greeting,
          '',
          'Thanks for signing up to UniGuide Cameroon. Open this link to confirm your email address:',
          link,
          '',
          `The link works once and expires in ${hours} hours.`,
          'If you did not create an account, ignore this email.',
        ].join('\n'),
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">${escapeHtml(greeting)}</h2>
            <p style="color: #555;">Thanks for signing up to UniGuide Cameroon. Click the button below to confirm your email address:</p>
            <div style="margin: 30px 0;">
              <a href="${escapeHtml(link)}" style="background-color: #1e3a8a; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold;">Confirm my email</a>
            </div>
            <p style="color: #777; font-size: 14px;">Or copy this link into your browser:<br><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
            <p style="color: #777; font-size: 14px;">The link works once and expires in <strong>${hours} hours</strong>.</p>
            <p style="color: #777; font-size: 14px;">If you did not create an account, ignore this email.</p>
          </div>
        `,
      });
      console.log(`[mailer] Email verification email sent to ${to} (${info.messageId})`);
    },
  };
}

module.exports = { createMailer };
