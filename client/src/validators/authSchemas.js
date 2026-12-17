import { z } from 'zod';

const emailField = z
  .string({ required_error: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .email('Please provide a valid email address')
  .max(254, 'Email must not exceed 254 characters');

export const PASSWORD_REQUIREMENTS = [
  {
    id: 'length',
    label: '8-72 characters',
    test: (value) => value.length >= 8 && value.length <= 72,
  },
  {
    id: 'lowercase',
    label: 'Lowercase letter',
    test: (value) => /[a-z]/.test(value),
  },
  {
    id: 'uppercase',
    label: 'Uppercase letter',
    test: (value) => /[A-Z]/.test(value),
  },
  {
    id: 'number',
    label: 'Number',
    test: (value) => /\d/.test(value),
  },
  {
    id: 'special',
    label: 'Special character',
    test: (value) => /[^A-Za-z0-9]/.test(value),
  },
];

export const loginSchema = z.object({
  email: emailField,
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(72, 'Password must not exceed 72 characters'),
});

export const registerSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters long')
    .max(80, 'Name must not exceed 80 characters'),
  email: emailField,
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters long')
    .max(72, 'Password must not exceed 72 characters')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/\d/, 'Password must contain at least one number')
    .regex(
      /[^A-Za-z0-9]/,
      'Password must contain at least one special character',
    ),
});

export const verifyEmailSchema = z.object({
  email: emailField,
  otp: z
    .string({ required_error: 'Verification code is required' })
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

export const resendOtpSchema = z.object({
  email: emailField,
});
