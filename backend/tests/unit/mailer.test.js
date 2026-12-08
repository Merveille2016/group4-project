const { createMailer } = require('../../services/mailer');

const noSmtp = (isProduction = false) => ({ isProduction, smtp: { host: undefined, port: 587 } });

afterEach(() => jest.restoreAllMocks());

// Sign up and password reset both call the real mailer, so neither may go missing
test('the mailer can send every email the app asks for', () => {
  const mailer = createMailer(noSmtp());
  expect(typeof mailer.sendEmailVerification).toBe('function');
  expect(typeof mailer.sendPasswordReset).toBe('function');
});

test('without SMTP the links are printed so development still works', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  const mailer = createMailer(noSmtp());
  await mailer.sendEmailVerification({ to: 'jane@uniguide.cm', name: 'Jane', link: 'http://localhost/verify-email?token=abc', hours: 24 });
  await mailer.sendPasswordReset({ to: 'jane@uniguide.cm', name: 'Jane', link: 'http://localhost/reset-password?token=def', minutes: 30 });
  expect(log.mock.calls.map((c) => c[0]).join('\n')).toMatch(/verify-email\?token=abc[\s\S]*reset-password\?token=def/);
});

test('in production without SMTP nothing is printed but the failure is logged', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  await createMailer(noSmtp(true)).sendEmailVerification({ to: 'jane@uniguide.cm', link: 'secret-link', hours: 24 });
  expect(log).not.toHaveBeenCalled();
  expect(error.mock.calls[0][0]).toMatch(/email verification email was not sent/);
});

test('the placeholder host from .env.example counts as not set up', () => {
  expect(createMailer({ isProduction: false, smtp: { host: 'smtp.example.com', port: 587 } }).configured).toBe(false);
});
