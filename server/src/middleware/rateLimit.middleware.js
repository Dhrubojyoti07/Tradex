import { ipKeyGenerator, MemoryStore, rateLimit } from 'express-rate-limit';

const authStore = new MemoryStore();
const otpResendStore = new MemoryStore();
const otpCooldownStore = new MemoryStore();
const marketStore = new MemoryStore();
const tradingStore = new MemoryStore();

function rateLimitHandler(_req, res) {
  res.status(429).json({
    success: false,
    message: 'Too many requests. Please try again later.',
  });
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.AUTH_RATE_LIMIT_MAX) || 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: authStore,
  handler: rateLimitHandler,
});

export const otpResendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.OTP_RESEND_RATE_LIMIT_MAX) || 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: otpResendStore,
  handler: rateLimitHandler,
});

export const otpCooldownLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: () => Number(process.env.OTP_COOLDOWN_LIMIT_MAX) || 1,
  keyGenerator: (req) => {
    const email = req.validatedBody?.email || '';
    return `${ipKeyGenerator(req.ip)}:${email}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: otpCooldownStore,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: 'Please wait before requesting another verification code.',
    });
  },
});

export const marketRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: () => Number(process.env.MARKET_RATE_LIMIT_MAX) || 240,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: marketStore,
  handler: rateLimitHandler,
});

export const tradingRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: () => Number(process.env.TRADING_RATE_LIMIT_MAX) || 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: tradingStore,
  handler: rateLimitHandler,
});

export async function resetAuthRateLimiters() {
  await Promise.all([
    authStore.resetAll(),
    otpResendStore.resetAll(),
    otpCooldownStore.resetAll(),
  ]);
}

export async function resetMarketRateLimiters() {
  await marketStore.resetAll();
}

export async function resetTradingRateLimiters() {
  await tradingStore.resetAll();
}
