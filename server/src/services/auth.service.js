import bcrypt from 'bcryptjs';
import User from '../models/user.model.js';
import RefreshToken from '../models/refreshToken.model.js';
import Otp from '../models/otp.model.js';
import {
  checkResendCooldown,
  createEmailVerificationOtp,
  verifyEmailOtp,
} from './otp.service.js';
import { sendVerificationOtpEmail } from './email.service.js';
import { AppError } from '../utils/appError.js';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/token.utils.js';

const BCRYPT_SALT_ROUNDS = 12;
// Precomputed bcrypt hash used when email does not exist to equalize login timing.
const DUMMY_PASSWORD_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKcEeO9q9xQxqA9V9XQz7C2tR5H8K6v3j7V2W';

export async function registerUser({ name, email, password }) {
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new AppError('An account with this email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  const user = await User.create({
    name,
    email,
    passwordHash,
    emailVerified: false,
  });

  try {
    const { otp, expiryMinutes } = await createEmailVerificationOtp({
      userId: user._id,
      email: user.email,
    });

    await sendVerificationOtpEmail({
      to: user.email,
      name: user.name,
      otp,
      expiryMinutes,
    });
  } catch (error) {
    await Promise.allSettled([
      Otp.deleteMany({ userId: user._id }),
      User.deleteOne({ _id: user._id }),
    ]);
    throw error;
  }

  return user.toJSON();
}

export async function verifyUserEmail({ email, otp }) {
  const user = await User.findOne({ email });
  if (!user) {
    throw new AppError('Invalid or expired verification code', 400);
  }

  if (user.emailVerified) {
    throw new AppError('Email is already verified', 400);
  }

  await verifyEmailOtp({ userId: user._id, otp });

  await User.updateOne(
    { _id: user._id },
    { $set: { emailVerified: true } },
  );

  return { message: 'Email verified successfully. You may now log in.' };
}

export async function resendVerificationOtp({ email }) {
  const user = await User.findOne({ email });

  if (user && !user.emailVerified) {
    await checkResendCooldown({
      userId: user._id,
      purpose: 'email_verification',
    });

    const { otp, expiryMinutes } = await createEmailVerificationOtp({
      userId: user._id,
      email: user.email,
    });

    await sendVerificationOtpEmail({
      to: user.email,
      name: user.name,
      otp,
      expiryMinutes,
    });
  }

  return {
    message:
      'If an unverified account exists for that email, a new verification code has been sent.',
  };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    throw new AppError('Invalid email or password', 401);
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError('Invalid email or password', 401);
  }

  if (!user.emailVerified) {
    throw new AppError(
      'Please verify your email address before logging in',
      403,
    );
  }

  const accessToken = signAccessToken(user._id);
  const {
    token: refreshToken,
    familyId,
    expiresAt,
  } = signRefreshToken(user._id);

  await RefreshToken.create({
    userId: user._id,
    familyId,
    tokenHash: hashToken(refreshToken),
    expiresAt,
  });

  return {
    accessToken,
    refreshToken,
    refreshExpiresAt: expiresAt,
    user: user.toJSON(),
  };
}

export async function refreshAuthSession(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw new AppError('Refresh token is required', 401);
  }

  const payload = verifyRefreshToken(rawRefreshToken);
  const tokenHash = hashToken(rawRefreshToken);
  const now = new Date();

  const activeSession = await RefreshToken.findOneAndUpdate(
    {
      tokenHash,
      revokedAt: null,
      expiresAt: { $gt: now },
    },
    {
      $set: { revokedAt: now, revokeReason: 'rotated' },
    },
    { returnDocument: 'before' },
  );

  if (!activeSession) {
    const existingRecord = await RefreshToken.findOne({ tokenHash });
    if (existingRecord) {
      await RefreshToken.updateMany(
        { familyId: existingRecord.familyId, revokedAt: null },
        {
          $set: {
            revokedAt: now,
            revokeReason: 'reuse_detected',
          },
        },
      );
      throw new AppError(
        'Refresh token reuse detected. Please log in again.',
        401,
      );
    }

    throw new AppError('Invalid or expired refresh token', 401);
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.emailVerified) {
    throw new AppError('Invalid refresh session', 401);
  }

  const nextRefresh = signRefreshToken(user._id, activeSession.familyId);
  const nextTokenHash = hashToken(nextRefresh.token);

  await RefreshToken.create({
    userId: user._id,
    familyId: activeSession.familyId,
    tokenHash: nextTokenHash,
    expiresAt: nextRefresh.expiresAt,
  });

  await RefreshToken.updateOne(
    { _id: activeSession._id },
    { $set: { replacedByTokenHash: nextTokenHash } },
  );

  const accessToken = signAccessToken(user._id);

  return {
    accessToken,
    refreshToken: nextRefresh.token,
    refreshExpiresAt: nextRefresh.expiresAt,
    user: user.toJSON(),
  };
}

export async function logoutUser(rawRefreshToken) {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashToken(rawRefreshToken);
  await RefreshToken.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date(), revokeReason: 'logout' } },
  );
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  return user.toJSON();
}
