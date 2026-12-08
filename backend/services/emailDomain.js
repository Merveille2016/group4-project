const dns = require('dns').promises;

// These mean the domain doesn't exist or has no mail records
const NO_DOMAIN = new Set(['ENOTFOUND', 'ENODATA', 'NXDOMAIN']);

// Checks the email's domain can receive mail (has MX records).
// If DNS itself fails (offline, timeout) we let it through so signup doesn't break.
function createEmailDomainCheck(resolveMx = dns.resolveMx) {
  return async function emailDomainExists(email) {
    const domain = email.split('@')[1];
    try {
      const records = await resolveMx(domain);
      // A single MX of "." means the domain says it takes no mail
      return records.some((r) => r.exchange && r.exchange !== '.');
    } catch (err) {
      return !NO_DOMAIN.has(err.code);
    }
  };
}

module.exports = { createEmailDomainCheck };
