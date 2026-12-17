import crypto from 'node:crypto';
import { AppError } from '../utils/appError.js';
import {
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from '../controllers/auth.controller.js';

function getAllowedOrigin() {
  return process.env.CLIENT_URL || 'http://localhost:5173';
}

function isOriginAllowed(originHeader, refererHeader) {
  const allowedOrigin = getAllowedOrigin();

  if (originHeader) {
    return originHeader === allowedOrigin;
  }

  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === allowedOrigin;
    } catch {
      return false;
    }
  }

  return true;
}

function timingSafeStringMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function csrfProtection(req, _res, next) {
  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;

  if (!isOriginAllowed(originHeader, refererHeader)) {
    return next(new AppError('Forbidden origin', 403));
  }

  const hasRefreshCookie = Boolean(req.cookies?.[REFRESH_COOKIE_NAME]);
  if (hasRefreshCookie) {
    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.headers['x-csrf-token'];

    if (!timingSafeStringMatch(cookieToken, headerToken)) {
      return next(new AppError('Invalid or missing CSRF token', 403));
    }
  }

  return next();
}
