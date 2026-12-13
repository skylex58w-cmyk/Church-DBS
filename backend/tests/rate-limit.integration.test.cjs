const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { failureRateLimit } = require('../dist/middleware/rateLimit');

function attempt(limiter, ip, statusCode) {
  const req = { ip };
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.setHeader = (name, value) => { res.headers[name] = value; };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  let nextCalled = false;
  limiter(req, res, () => { nextCalled = true; });
  if (nextCalled) {
    res.status(statusCode);
    res.emit('finish');
  }
  return { res, nextCalled };
}

test('failed attempts are limited and return Retry-After', () => {
  const limiter = failureRateLimit({
    windowMs: 60_000,
    maxFailures: 2,
    key: (req) => 'ip:' + req.ip,
  });

  assert.equal(attempt(limiter, '192.0.2.1', 401).nextCalled, true);
  assert.equal(attempt(limiter, '192.0.2.1', 401).nextCalled, true);
  const blocked = attempt(limiter, '192.0.2.1', 401);
  assert.equal(blocked.nextCalled, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.equal(blocked.res.body.error.code, 'TOO_MANY_ATTEMPTS');
  assert.ok(Number(blocked.res.headers['Retry-After']) > 0);
});

test('successful responses clear an account failure counter when configured', () => {
  const limiter = failureRateLimit({
    windowMs: 60_000,
    maxFailures: 2,
    key: (req) => 'account:' + req.ip,
    resetOnSuccess: true,
  });

  assert.equal(attempt(limiter, '192.0.2.2', 401).nextCalled, true);
  assert.equal(attempt(limiter, '192.0.2.2', 200).nextCalled, true);
  assert.equal(attempt(limiter, '192.0.2.2', 401).nextCalled, true);
  assert.equal(attempt(limiter, '192.0.2.2', 401).nextCalled, true);
  assert.equal(attempt(limiter, '192.0.2.2', 401).nextCalled, false);
});
