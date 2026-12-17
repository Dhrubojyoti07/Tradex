import crypto from 'node:crypto';
import { normalizeOrigin, parseAllowedOrigins } from '../config/cors.js';
import { AppError } from '../utils/appError.js';
import {
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from '../controllers/auth.controller.js';

function isOriginAllowed(originHeader, refererHeader) {
  const allowedSet = new Set(parseAllowedOrigins());

  if (originHeader) {
    return allowedSet.has(normalizeOrigin(originHeader));
  }

  if (refererHeader) {
    try {
      return allowedSet.has(normalizeOrigin(new URL(refererHeader).origin));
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
