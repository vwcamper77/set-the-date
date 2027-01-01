const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidEmail, isValidPollId, clipString } = require('../lib/requestGuards');
const { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } = require('../lib/security/headers');

test('email and poll id validators reject unsafe values', () => {
  assert.equal(isValidEmail('guest@example.com'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidPollId('abc_123'), true);
  assert.equal(isValidPollId('../etc/passwd'), false);
  assert.equal(clipString('  hello world  ', 5), 'hello');
});

test('security headers include the required browser protections', () => {
  const keys = SECURITY_HEADERS.map((header) => header.key);
  assert.ok(keys.includes('Strict-Transport-Security'));
  assert.ok(keys.includes('X-Content-Type-Options'));
  assert.ok(keys.includes('X-Frame-Options'));
  assert.ok(keys.includes('Referrer-Policy'));
  assert.ok(keys.includes('Permissions-Policy'));
  assert.ok(keys.includes('Content-Security-Policy-Report-Only'));
  assert.match(
    SECURITY_HEADERS.find((header) => header.key === 'Strict-Transport-Security').value,
    /max-age=63072000; includeSubDomains; preload/
  );
  assert.match(CONTENT_SECURITY_POLICY, /frame-ancestors 'none'/);
  assert.match(CONTENT_SECURITY_POLICY, /object-src 'none'/);
});
