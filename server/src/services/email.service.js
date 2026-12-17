import nodemailer from 'nodemailer';
import { AppError } from '../utils/appError.js';
import { buildVerificationOtpEmail } from '../templates/email.templates.js';

let customTransporter = null;

export function setEmailTransporter(transporter) {
  customTransporter = transporter;
}

export function resetEmailTransporter() {
  customTransporter = null;
}

function getTransporter() {
  if (customTransporter) {
    return customTransporter;
  }

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = process.env.SMTP_SECURE === 'true';
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    throw new AppError('Email delivery service is not configured', 503);
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

export async function sendVerificationOtpEmail({
  to,
  name,
  otp,
  expiryMinutes,
}) {
  const transporter = getTransporter();
  const from =
    process.env.EMAIL_FROM || process.env.SMTP_USER || 'no-reply@tradex.local';
  const { subject, text, html } = buildVerificationOtpEmail({
    name,
    otp,
    expiryMinutes,
  });

  try {
    await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });
  } catch {
    throw new AppError(
      'Unable to send verification email right now. Please try again later.',
      503,
    );
  }
}
