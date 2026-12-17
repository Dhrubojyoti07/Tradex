import { Router } from 'express';
import {
  login,
  logout,
  me,
  refresh,
  register,
  resendOtp,
  verifyEmail,
} from '../controllers/auth.controller.js';
import {
  loginSchema,
  registerSchema,
  resendOtpSchema,
  verifyEmailSchema,
} from '../validators/auth.validation.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { csrfProtection } from '../middleware/csrf.middleware.js';
import {
  authRateLimiter,
  otpCooldownLimiter,
  otpResendLimiter,
} from '../middleware/rateLimit.middleware.js';

const router = Router();

router.post(
  '/register',
  authRateLimiter,
  validateBody(registerSchema),
  register,
);
router.post(
  '/verify-email',
  authRateLimiter,
  validateBody(verifyEmailSchema),
  verifyEmail,
);
router.post(
  '/resend-otp',
  otpResendLimiter,
  validateBody(resendOtpSchema),
  otpCooldownLimiter,
  resendOtp,
);
router.post('/login', authRateLimiter, validateBody(loginSchema), login);
router.post('/refresh', authRateLimiter, csrfProtection, refresh);
router.post('/logout', csrfProtection, logout);
router.get('/me', authenticate, me);

export default router;
