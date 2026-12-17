import crypto from 'node:crypto';
import Otp from '../models/otp.model.js';
import { AppError } from '../utils/appError.js';
import { hashOtp, timingSafeEqualHex } from '../utils/token.utils.js';

const DEFAULT_OTP_EXPIRY_MINUTES = 10;
const MIN_OTP_EXPIRY_MINUTES = 5;
const MAX_OTP_EXPIRY_MINUTES = 10;
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_RESEND_COOLDOWN_SECONDS = 60;

export function getOtpExpiryMinutes() {
  const configured = Number(process.env.OTP_EXPIRY_MINUTES);
  if (!Number.isFinite(configured)) {
    return DEFAULT_OTP_EXPIRY_MINUTES;
  }
  return Math.min(
    MAX_OTP_EXPIRY_MINUTES,
    Math.max(MIN_OTP_EXPIRY_MINUTES, configured),
  );
}

export function getResendCooldownSeconds() {
  const configured = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS);
  if (!Number.isFinite(configured) || configured < 1) {
    return DEFAULT_RESEND_COOLDOWN_SECONDS;
  }
  return configured;
}

function generateSixDigitOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

export async function invalidateActiveOtps({
  userId,
  purpose = 'email_verification',
}) {
  await Otp.updateMany(
    { userId, purpose, consumedAt: null, invalidatedAt: null },
    { $set: { invalidatedAt: new Date() } },
  );
}

export async function checkResendCooldown({
  userId,
  purpose = 'email_verification',
}) {
  const cooldownMs = getResendCooldownSeconds() * 1000;
  const latestOtp = await Otp.findOne({ userId, purpose }).sort({
    createdAt: -1,
  });

  if (latestOtp) {
    const elapsedMs = Date.now() - latestOtp.lastSentAt.getTime();
    if (elapsedMs < cooldownMs) {
      throw new AppError(
        'Please wait before requesting another verification code',
        429,
      );
    }
  }
}

export async function createEmailVerificationOtp({ userId, email }) {
  const now = new Date();
  const expiryMinutes = getOtpExpiryMinutes();
  const maxAttempts =
    Number(process.env.OTP_MAX_ATTEMPTS) || DEFAULT_MAX_ATTEMPTS;

  await invalidateActiveOtps({ userId, purpose: 'email_verification' });

  const otp = generateSixDigitOtp();
  const otpHash = hashOtp(otp);
  const expiresAt = new Date(now.getTime() + expiryMinutes * 60 * 1000);

  const otpRecord = await Otp.create({
    userId,
    email,
    purpose: 'email_verification',
    otpHash,
    expiresAt,
    maxAttempts,
    lastSentAt: now,
  });

  return { otp, expiryMinutes, otpRecord };
}

export async function verifyEmailOtp({ userId, otp }) {
  const now = new Date();
  const otpDoc = await Otp.findOne({
    userId,
    purpose: 'email_verification',
    consumedAt: null,
    invalidatedAt: null,
  }).sort({ createdAt: -1 });

  if (!otpDoc) {
    throw new AppError('Invalid or expired verification code', 400);
  }

  if (otpDoc.expiresAt <= now) {
    await Otp.updateOne(
      { _id: otpDoc._id, invalidatedAt: null },
      { $set: { invalidatedAt: now } },
    );
    throw new AppError(
      'Verification code has expired. Please request a new one.',
      400,
    );
  }

  if (otpDoc.attempts >= otpDoc.maxAttempts) {
    await Otp.updateOne(
      { _id: otpDoc._id, invalidatedAt: null },
      { $set: { invalidatedAt: now } },
    );
    throw new AppError(
      'Maximum verification attempts exceeded. Please request a new code.',
      429,
    );
  }

  const candidateHash = hashOtp(otp);
  const isMatch = timingSafeEqualHex(candidateHash, otpDoc.otpHash);

  if (!isMatch) {
    const updated = await Otp.findOneAndUpdate(
      {
        _id: otpDoc._id,
        consumedAt: null,
        invalidatedAt: null,
        attempts: { $lt: otpDoc.maxAttempts },
      },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' },
    );

    if (!updated || updated.attempts >= updated.maxAttempts) {
      await Otp.updateOne(
        { _id: otpDoc._id, invalidatedAt: null },
        { $set: { invalidatedAt: new Date() } },
      );
      throw new AppError(
        'Maximum verification attempts exceeded. Please request a new code.',
        429,
      );
    }

    throw new AppError('Invalid verification code', 400);
  }

  const consumed = await Otp.findOneAndUpdate(
    {
      _id: otpDoc._id,
      otpHash: candidateHash,
      consumedAt: null,
      invalidatedAt: null,
      expiresAt: { $gt: now },
      attempts: { $lt: otpDoc.maxAttempts },
    },
    { $set: { consumedAt: now } },
    { returnDocument: 'after' },
  );

  if (!consumed) {
    throw new AppError('Invalid or expired verification code', 400);
  }

  await invalidateActiveOtps({ userId, purpose: 'email_verification' });
  return consumed;
}
