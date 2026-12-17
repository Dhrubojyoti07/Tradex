import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from './appError.js';

function getRequiredSecret(envKey) {
  const secret = process.env[envKey];
  if (!secret || secret.length < 16) {
    throw new Error(`${envKey} must be configured (at least 16 characters)`);
  }
  return secret;
}

export function getOtpHashSecret() {
  return process.env.OTP_HASH_SECRET || getRequiredSecret('JWT_ACCESS_SECRET');
}

export function signAccessToken(userId) {
  const secret = getRequiredSecret('JWT_ACCESS_SECRET');
  const expiresIn = process.env.JWT_ACCESS_EXPIRES_IN || '15m';

  return jwt.sign({ sub: String(userId), type: 'access' }, secret, {
    algorithm: 'HS256',
    expiresIn,
  });
}

export function verifyAccessToken(token) {
  const secret = getRequiredSecret('JWT_ACCESS_SECRET');

  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (payload?.type !== 'access' || typeof payload?.sub !== 'string') {
      throw new AppError('Invalid access token', 401);
    }
    return payload;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (error?.name === 'TokenExpiredError') {
      throw new AppError('Access token expired', 401);
    }
    throw new AppError('Invalid access token', 401);
  }
}

export function signRefreshToken(userId, familyId = crypto.randomUUID()) {
  const secret = getRequiredSecret('JWT_REFRESH_SECRET');
  const days = Number(process.env.JWT_REFRESH_EXPIRES_DAYS) || 7;
  const jti = crypto.randomUUID();

  const token = jwt.sign(
    { sub: String(userId), familyId, jti, type: 'refresh' },
    secret,
    {
      algorithm: 'HS256',
      expiresIn: `${days}d`,
    },
  );

  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return { token, familyId, expiresAt };
}

export function verifyRefreshToken(token) {
  const secret = getRequiredSecret('JWT_REFRESH_SECRET');

  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (
      payload?.type !== 'refresh' ||
      typeof payload?.sub !== 'string' ||
      typeof payload?.familyId !== 'string'
    ) {
      throw new AppError('Invalid refresh token', 401);
    }
    return payload;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (error?.name === 'TokenExpiredError') {
      throw new AppError('Refresh token expired', 401);
    }
    throw new AppError('Invalid refresh token', 401);
  }
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function hashOtp(otp) {
  return crypto
    .createHmac('sha256', getOtpHashSecret())
    .update(String(otp))
    .digest('hex');
}

export function timingSafeEqualHex(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') {
    return false;
  }
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}
