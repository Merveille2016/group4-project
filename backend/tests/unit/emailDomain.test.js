const { createEmailDomainCheck } = require('../../services/emailDomain');

const dnsError = (code) => Object.assign(new Error(code), { code });

describe('email domain check', () => {
  test('accepts a domain with mail records', async () => {
    const check = createEmailDomainCheck(async () => [{ exchange: 'mx.example.com', priority: 10 }]);
    await expect(check('jane@example.com')).resolves.toBe(true);
  });

  test('rejects a domain that does not exist or has no mail records', async () => {
    await expect(createEmailDomainCheck(async () => { throw dnsError('ENOTFOUND'); })('jane@nope.invalid')).resolves.toBe(false);
    await expect(createEmailDomainCheck(async () => { throw dnsError('ENODATA'); })('jane@nomail.com')).resolves.toBe(false);
  });

  test('rejects a domain that says it takes no mail', async () => {
    const check = createEmailDomainCheck(async () => [{ exchange: '.', priority: 0 }]);
    await expect(check('jane@example.com')).resolves.toBe(false);
  });

  test('lets the email through when DNS itself fails', async () => {
    const check = createEmailDomainCheck(async () => { throw dnsError('ETIMEOUT'); });
    await expect(check('jane@example.com')).resolves.toBe(true);
  });

  test('looks up the part after the @', async () => {
    const resolveMx = jest.fn().mockResolvedValue([{ exchange: 'mx.uni.cm', priority: 1 }]);
    await createEmailDomainCheck(resolveMx)('jane@uni.cm');
    expect(resolveMx).toHaveBeenCalledWith('uni.cm');
  });
});
