const test = require('node:test');
const assert = require('node:assert');
const { verdict } = require('../lib/frame');

test('verdict: X-Frame-Options refuses, whatever it says', () => {
  assert.deepEqual(verdict({ 'X-Frame-Options': 'DENY' }), { frameable: false, reason: 'x-frame-options: deny' });
  assert.deepEqual(verdict({ 'x-frame-options': 'SAMEORIGIN' }), { frameable: false, reason: 'x-frame-options: sameorigin' });
  assert.equal(verdict(new Headers({ 'X-Frame-Options': 'deny' })).frameable, false, 'a fetch Headers works too');
});

test('verdict: frame-ancestors refuses unless it names *', () => {
  assert.deepEqual(verdict({ 'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'" }),
    { frameable: false, reason: "content-security-policy: frame-ancestors 'none'" });
  assert.deepEqual(verdict({ 'content-security-policy': 'frame-ancestors *' }), { frameable: true, reason: null });
  assert.equal(verdict({ 'content-security-policy': 'frame-ancestors https://*.example.com' }).frameable, false, 'a wildcard host is not *');
  assert.equal(verdict({ 'content-security-policy': "frame-ancestors *, frame-ancestors 'self'" }).frameable, false, 'every policy has to allow it');
});

test('verdict: nothing that speaks of framing means frameable', () => {
  assert.deepEqual(verdict({ 'content-security-policy': "default-src 'self'; script-src 'none'" }), { frameable: true, reason: null });
  assert.deepEqual(verdict({}), { frameable: true, reason: null });
  assert.deepEqual(verdict(new Headers()), { frameable: true, reason: null });
});
