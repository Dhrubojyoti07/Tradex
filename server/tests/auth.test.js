import {
  after,
  before,
  beforeEach,
  describe,
  it,
} from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';
process.env.OTP_HASH_SECRET = 'test-otp-hmac-secret-key-at-least-32-chars';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_DAYS = '7';
process.env.OTP_EXPIRY_MINUTES = '10';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '60';

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/user.model.js');
const { default: Otp } = await import('../src/models/otp.model.js');
const { default: RefreshToken } = await import(
  '../src/models/refreshToken.model.js'
);
const { verifyEmailOtp } = await import('../src/services/otp.service.js');
const { setEmailTransporter, resetEmailTransporter } = await import(
  '../src/services/email.service.js'
);
const { resetAuthRateLimiters } = await import(
  '../src/middleware/rateLimit.middleware.js'
);

let mongoServer;
let sentEmails = [];
let shouldFailEmail = false;

function extractOtpFromEmail(emailPayload) {
  const match = String(emailPayload.text).match(/\b(\d{6})\b/);
  assert.ok(match, 'Expected 6-digit OTP in email text');
  return match[1];
}

function parseCookies(setCookieHeaders = []) {
  const cookies = {};
  for (const raw of setCookieHeaders) {
    const [pair] = raw.split(';');
    const eqIndex = pair.indexOf('=');
    if (eqIndex > 0) {
      const name = pair.slice(0, eqIndex).trim();
      const value = pair.slice(eqIndex + 1).trim();
      cookies[name] = value;
    }
  }
  return cookies;
}

function cookieHeader(cookies) {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function registerAndVerifyUser({
  name = 'Alice Trader',
  email = 'alice@example.com',
  password = 'Password1!',
} = {}) {
  const regRes = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password });
  assert.equal(regRes.status, 201);

  const otp = extractOtpFromEmail(sentEmails.at(-1));
  const verifyRes = await request(app)
    .post('/api/auth/verify-email')
    .send({ email, otp });
  assert.equal(verifyRes.status, 200);

  return { regRes, verifyRes, otp };
}

function findSystemMongod() {
  if (
    process.env.MONGOMS_SYSTEM_BINARY &&
    fs.existsSync(process.env.MONGOMS_SYSTEM_BINARY)
  ) {
    return process.env.MONGOMS_SYSTEM_BINARY;
  }

  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const output = execFileSync(cmd, ['mongod'], { encoding: 'utf8' });
    const firstMatch = output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (firstMatch && fs.existsSync(firstMatch)) {
      return firstMatch;
    }
  } catch {
    // Fall back to mongodb-memory-server default download if mongod is not in PATH.
  }

  return undefined;
}

before(async () => {
  const systemBinary = findSystemMongod();
  mongoServer = await MongoMemoryServer.create(
    systemBinary ? { binary: { systemBinary } } : undefined,
  );
  await mongoose.connect(mongoServer.getUri());

  setEmailTransporter({
    async sendMail(mailOptions) {
      if (shouldFailEmail) {
        throw new Error('Mock SMTP connection failure');
      }
      sentEmails.push(mailOptions);
      return { messageId: `mock-${sentEmails.length}` };
    },
  });
});

after(async () => {
  resetEmailTransporter();
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  sentEmails = [];
  shouldFailEmail = false;
  delete process.env.AUTH_RATE_LIMIT_MAX;
  delete process.env.OTP_RESEND_RATE_LIMIT_MAX;
  delete process.env.OTP_COOLDOWN_LIMIT_MAX;
  await resetAuthRateLimiters();
  await Promise.all([
    User.deleteMany({}),
    Otp.deleteMany({}),
    RefreshToken.deleteMany({}),
  ]);
});

describe('TradeX Authentication System', () => {
  it('preserves GET /api/health endpoint', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.status, 'ok');
  });

  it('registers a new user, hashes password, and sends OTP email without exposing secrets', async () => {
    const password = 'Password1!';
    const res = await request(app).post('/api/auth/register').send({
      name: '  Alice Trader  ',
      email: '  Alice@Example.COM ',
      password,
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.user.email, 'alice@example.com');
    assert.equal(res.body.user.name, 'Alice Trader');
    assert.equal(res.body.user.emailVerified, false);
    assert.equal(res.body.user.passwordHash, undefined);
    assert.equal(res.body.accessToken, undefined);

    const dbUser = await User.findOne({ email: 'alice@example.com' }).select(
      '+passwordHash',
    );
    assert.ok(dbUser);
    assert.notEqual(dbUser.passwordHash, password);
    assert.equal(await bcrypt.compare(password, dbUser.passwordHash), true);

    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'alice@example.com');
    const otp = extractOtpFromEmail(sentEmails[0]);
    const dbOtp = await Otp.findOne({ userId: dbUser._id });
    assert.ok(dbOtp);
    assert.notEqual(dbOtp.otpHash, otp);
  });

  it('rejects invalid registration input', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: 'weak',
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.ok(Array.isArray(res.body.errors));
    assert.ok(res.body.errors.length >= 3);
  });

  it('prevents duplicate email registration across case/whitespace variants', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1!',
    });

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Alice Two',
      email: 'ALICE@example.com',
      password: 'Password1!',
    });

    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.success, false);
  });

  it('rolls back newly registered user and returns 503 if email delivery fails', async () => {
    shouldFailEmail = true;

    const res = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'Password1!',
    });

    assert.equal(res.status, 503);
    assert.equal(res.body.success, false);
    assert.equal(await User.findOne({ email: 'bob@example.com' }), null);
    assert.equal(await Otp.countDocuments({}), 0);
  });

  it('verifies email OTP and prevents sequential and concurrent OTP reuse', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1!',
    });
    const otp = extractOtpFromEmail(sentEmails[0]);

    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.success, true);

    const dbUser = await User.findOne({ email: 'alice@example.com' });
    assert.equal(dbUser.emailVerified, true);

    const reuseRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp });
    assert.equal(reuseRes.status, 400);

    // Concurrent OTP verification race check at service level
    await request(app).post('/api/auth/register').send({
      name: 'Concurrent User',
      email: 'race@example.com',
      password: 'Password1!',
    });
    const raceOtp = extractOtpFromEmail(sentEmails[1]);
    const raceUser = await User.findOne({ email: 'race@example.com' });

    const results = await Promise.allSettled([
      verifyEmailOtp({ userId: raceUser._id, otp: raceOtp }),
      verifyEmailOtp({ userId: raceUser._id, otp: raceOtp }),
    ]);
    const fulfilledCount = results.filter(
      (r) => r.status === 'fulfilled',
    ).length;
    assert.equal(fulfilledCount, 1);
  });

  it('rejects incorrect OTP and enforces attempt limits', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1!',
    });
    const correctOtp = extractOtpFromEmail(sentEmails[0]);
    const wrongOtp = correctOtp === '000000' ? '999999' : '000000';

    for (let i = 1; i <= 4; i += 1) {
      const res = await request(app)
        .post('/api/auth/verify-email')
        .send({ email: 'alice@example.com', otp: wrongOtp });
      assert.equal(res.status, 400);
    }

    const fifthRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp: wrongOtp });
    assert.equal(fifthRes.status, 429);

    // Even the real OTP must now fail because max attempts invalidated it
    const afterLimitRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp: correctOtp });
    assert.equal(afterLimitRes.status, 400);
  });

  it('rejects expired OTP in application logic', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1!',
    });
    const otp = extractOtpFromEmail(sentEmails[0]);

    await Otp.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 5000) } });

    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /expired/i);
  });

  it('enforces resend cooldown, invalidates old OTP, and avoids email enumeration', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1!',
    });
    const firstOtp = extractOtpFromEmail(sentEmails[0]);

    // Immediate resend hits cooldown
    const cooldownRes = await request(app)
      .post('/api/auth/resend-otp')
      .send({ email: 'alice@example.com' });
    assert.equal(cooldownRes.status, 429);

    // Simulate cooldown elapsed
    await resetAuthRateLimiters();
    await Otp.updateMany(
      {},
      { $set: { lastSentAt: new Date(Date.now() - 120 * 1000) } },
    );

    const resendRes = await request(app)
      .post('/api/auth/resend-otp')
      .send({ email: 'alice@example.com' });
    assert.equal(resendRes.status, 200);
    assert.equal(sentEmails.length, 2);

    // Old OTP must now be invalidated
    const oldOtpRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp: firstOtp });
    assert.equal(oldOtpRes.status, 400);

    // New OTP works
    const newOtp = extractOtpFromEmail(sentEmails[1]);
    const newOtpRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp: newOtp });
    assert.equal(newOtpRes.status, 200);

    // Unregistered email gets identical generic 200 response
    const unknownRes = await request(app)
      .post('/api/auth/resend-otp')
      .send({ email: 'nobody@example.com' });
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownRes.body.message, resendRes.body.message);
  });

  it('enforces rate limiting on auth endpoints', async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '2';

    const r1 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@example.com', password: 'Password1!' });
    const r2 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@example.com', password: 'Password1!' });
    const r3 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@example.com', password: 'Password1!' });

    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 429);
  });

  it('prevents unverified user login and rejects incorrect passwords with generic 401', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1!',
    });

    const unverifiedRes = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password1!',
    });
    assert.equal(unverifiedRes.status, 403);
    assert.equal(unverifiedRes.body.accessToken, undefined);

    const otp = extractOtpFromEmail(sentEmails[0]);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'alice@example.com', otp });

    const wrongPassRes = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword1!',
    });
    const missingUserRes = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'WrongPassword1!',
    });
    assert.equal(wrongPassRes.status, 401);
    assert.equal(missingUserRes.status, 401);
    assert.equal(wrongPassRes.body.message, missingUserRes.body.message);
  });

  it('issues JWT access token and HttpOnly refresh cookie on login, and enforces access token checks on /me', async () => {
    await registerAndVerifyUser();

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password1!',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.accessToken);
    assert.equal(loginRes.body.user.email, 'alice@example.com');
    assert.equal(loginRes.body.user.passwordHash, undefined);

    const setCookies = loginRes.headers['set-cookie'] || [];
    const refreshCookieLine = setCookies.find((c) =>
      c.startsWith('tradex_refresh_token='),
    );
    assert.ok(refreshCookieLine);
    assert.match(refreshCookieLine, /HttpOnly/i);

    // Valid token
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.email, 'alice@example.com');

    // Missing token
    const missingRes = await request(app).get('/api/auth/me');
    assert.equal(missingRes.status, 401);

    // Invalid token
    const invalidRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    assert.equal(invalidRes.status, 401);

    // Invalid algorithm (HS512 rejected when HS256 is required)
    const wrongAlgToken = jwt.sign(
      { sub: loginRes.body.user._id, type: 'access' },
      process.env.JWT_ACCESS_SECRET,
      { algorithm: 'HS512', expiresIn: '5m' },
    );
    const wrongAlgRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${wrongAlgToken}`);
    assert.equal(wrongAlgRes.status, 401);

    // Expired token
    const expiredToken = jwt.sign(
      { sub: loginRes.body.user._id, type: 'access' },
      process.env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '-10s' },
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    assert.equal(expiredRes.status, 401);
  });

  it('rotates refresh tokens, enforces CSRF check, detects reuse, and revokes on logout', async () => {
    await registerAndVerifyUser();

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password1!',
    });
    const initialCookies = parseCookies(loginRes.headers['set-cookie']);

    // Missing CSRF header when refresh cookie is present -> 403
    const missingCsrfRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(initialCookies));
    assert.equal(missingCsrfRes.status, 403);

    // Valid refresh rotation
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(initialCookies))
      .set('x-csrf-token', initialCookies.tradex_csrf_token);
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.body.accessToken);

    const rotatedCookies = parseCookies(refreshRes.headers['set-cookie']);
    assert.notEqual(
      rotatedCookies.tradex_refresh_token,
      initialCookies.tradex_refresh_token,
    );

    // Reusing initial (already-rotated) refresh token triggers family revocation -> 401
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(initialCookies))
      .set('x-csrf-token', initialCookies.tradex_csrf_token);
    assert.equal(reuseRes.status, 401);

    // Even the rotated token from that compromised family is now revoked -> 401
    const compromisedFollowupRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(rotatedCookies))
      .set('x-csrf-token', rotatedCookies.tradex_csrf_token);
    assert.equal(compromisedFollowupRes.status, 401);

    // Fresh login -> logout -> revoked token rejection
    const login2 = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password1!',
    });
    const cookies2 = parseCookies(login2.headers['set-cookie']);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookieHeader(cookies2))
      .set('x-csrf-token', cookies2.tradex_csrf_token);
    assert.equal(logoutRes.status, 200);

    const postLogoutRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(cookies2))
      .set('x-csrf-token', cookies2.tradex_csrf_token);
    assert.equal(postLogoutRefresh.status, 401);
  });

  it('isolates authenticated user identity per token on GET /api/auth/me', async () => {
    await registerAndVerifyUser({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password1!',
    });
    await registerAndVerifyUser({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'Password1!',
    });

    const aliceLogin = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password1!',
    });
    const bobLogin = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'Password1!',
    });

    // Attempting to pass Bob's ID via query while presenting Alice's token still returns Alice
    const meAlice = await request(app)
      .get(`/api/auth/me?userId=${bobLogin.body.user._id}`)
      .set('Authorization', `Bearer ${aliceLogin.body.accessToken}`);
    assert.equal(meAlice.status, 200);
    assert.equal(meAlice.body.user.email, 'alice@example.com');

    const meBob = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${bobLogin.body.accessToken}`);
    assert.equal(meBob.status, 200);
    assert.equal(meBob.body.user.email, 'bob@example.com');
  });
});
