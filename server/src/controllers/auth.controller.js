import crypto from 'node:crypto';
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  refreshAuthSession,
  registerUser,
  resendVerificationOtp,
  verifyUserEmail,
} from '../services/auth.service.js';

export const REFRESH_COOKIE_NAME = 'tradex_refresh_token';
export const CSRF_COOKIE_NAME = 'tradex_csrf_token';

function getCookieOptions(expiresAt) {
  const isProduction = process.env.NODE_ENV === 'production';
  const sameSite =
    process.env.COOKIE_SAMESITE || (isProduction ? 'none' : 'lax');

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    path: '/api/auth',
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

function getCsrfCookieOptions(expiresAt) {
  const isProduction = process.env.NODE_ENV === 'production';
  const sameSite =
    process.env.COOKIE_SAMESITE || (isProduction ? 'none' : 'lax');

  return {
    httpOnly: false,
    secure: isProduction,
    sameSite,
    path: '/',
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

function setAuthCookies(res, refreshToken, refreshExpiresAt) {
  const csrfToken = crypto.randomBytes(24).toString('hex');
  res.cookie(
    REFRESH_COOKIE_NAME,
    refreshToken,
    getCookieOptions(refreshExpiresAt),
  );
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(refreshExpiresAt));
  return csrfToken;
}

function clearAuthCookies(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, getCookieOptions());
  res.clearCookie(CSRF_COOKIE_NAME, getCsrfCookieOptions());
}

export async function register(req, res, next) {
  try {
    const user = await registerUser(req.validatedBody);
    res.status(201).json({
      success: true,
      message:
        'Registration successful. Please verify your email using the OTP sent to your inbox.',
      user,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyEmail(req, res, next) {
  try {
    const result = await verifyUserEmail(req.validatedBody);
    res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
}

export async function resendOtp(req, res, next) {
  try {
    const result = await resendVerificationOtp(req.validatedBody);
    res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
}

export async function login(req, res, next) {
  try {
    const { accessToken, refreshToken, refreshExpiresAt, user } =
      await loginUser(req.validatedBody);

    setAuthCookies(res, refreshToken, refreshExpiresAt);

    res.status(200).json({
      success: true,
      accessToken,
      user,
    });
  } catch (error) {
    next(error);
  }
}

export async function refresh(req, res, next) {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const { accessToken, refreshToken, refreshExpiresAt, user } =
      await refreshAuthSession(rawRefreshToken);

    setAuthCookies(res, refreshToken, refreshExpiresAt);

    res.status(200).json({
      success: true,
      accessToken,
      user,
    });
  } catch (error) {
    clearAuthCookies(res);
    next(error);
  }
}

export async function logout(req, res, next) {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    await logoutUser(rawRefreshToken);
    clearAuthCookies(res);

    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    clearAuthCookies(res);
    next(error);
  }
}

export async function me(req, res, next) {
  try {
    const user = await getCurrentUser(req.user.id);
    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    next(error);
  }
}
