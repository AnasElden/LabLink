// Unit tests for the login limiter with a fake clock.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLoginLimiter } = require('../server/middleware/login-limit');

function setup() {
  let t = 0;
  const limiter = createLoginLimiter({ maxFails: 3, windowMs: 1000, now: () => t });
  const req = (email = 'a@lablink.test', ip = '1.1.1.1') => ({ ip, body: { email } });
  const allowed = (r) => {
    let status = 200;
    limiter.check(r, { set() {}, status(s) { status = s; return { json() {} }; } }, () => {});
    return status === 200;
  };
  return { limiter, req, allowed, tick: (ms) => { t += ms; } };
}

test('locks after maxFails, unlocks after the window', () => {
  const { limiter, req, allowed, tick } = setup();
  for (let i = 0; i < 3; i++) { assert.ok(allowed(req())); limiter.failed(req()); }
  assert.equal(allowed(req()), false);
  tick(1001);
  assert.equal(allowed(req()), true);
});

test('a successful login clears the count; email case and other IPs are handled', () => {
  const { limiter, req, allowed } = setup();
  limiter.failed(req()); limiter.failed(req('A@LabLink.test'));
  limiter.succeeded(req());
  limiter.failed(req()); limiter.failed(req());
  assert.equal(allowed(req()), true, 'count restarted after success');
  limiter.failed(req());
  assert.equal(allowed(req('a@lablink.test')), false);
  assert.equal(allowed(req('a@lablink.test', '2.2.2.2')), true, 'different IP is a different key');
  assert.equal(allowed(req('b@lablink.test')), true, 'different email is a different key');
});
