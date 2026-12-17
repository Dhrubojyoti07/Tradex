import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Loader2,
  MailCheck,
  ShieldCheck,
} from 'lucide-react';
import { AuthSplitLayout } from '@/components/auth/AuthSplitLayout';
import { PasswordVisibilityButton } from '@/components/auth/PasswordVisibilityButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  getAuthErrorMessage,
  registerAccount,
} from '@/services/authService';
import {
  PASSWORD_REQUIREMENTS,
  registerSchema,
} from '@/validators/authSchemas';

const REGISTER_HIGHLIGHTS = [
  {
    icon: MailCheck,
    label: 'Email OTP Verification',
    detail: 'Every account is verified via a 6-digit single-use security code before login.',
  },
  {
    icon: ShieldCheck,
    label: 'Protected Credential Hashing',
    detail: 'Passwords are validated strictly and hashed server-side before session activation.',
  },
];

export function RegisterPage() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [passwordValue, setPasswordValue] = useState('');
  const [apiError, setApiError] = useState('');
  const [duplicateEmail, setDuplicateEmail] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      email: '',
      password: '',
    },
  });

  async function onSubmit(values) {
    if (isSubmitting) {
      return;
    }

    setApiError('');
    setDuplicateEmail(false);

    try {
      const response = await registerAccount(values);
      const registeredEmail = response?.user?.email || values.email;
      navigate('/verify-email', {
        replace: true,
        state: {
          email: registeredEmail,
          notice:
            response?.message ||
            'Registration successful. Enter the 6-digit verification code sent to your email.',
          startCooldown: true,
        },
      });
    } catch (error) {
      setDuplicateEmail(error?.response?.status === 409);
      setApiError(
        getAuthErrorMessage(
          error,
          'Unable to create your account right now. Please try again.',
        ),
      );
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Paper Trading"
      brandEyebrow="New Account"
      brandTitle="Build your simulated trading edge."
      brandDescription="Create a verified TradeX account to practice strategies and explore simulated market mechanics with zero financial risk."
      telemetryLabel="Onboarding Verification"
      telemetryStatus="OTP Protected"
      highlights={REGISTER_HIGHLIGHTS}
      eyebrow="Create Account"
      title="Start paper trading"
      subtitle="Register with your name, email, and a strong password. We will send a 6-digit verification code to confirm your inbox."
      footerPrompt="Already have an account?"
      footerLinkText="Sign in"
      footerLinkTo="/login"
    >
      <div
        data-auth-form
        className="mt-6 rounded-md border border-[#232A33] bg-[#11161C] p-6 sm:p-7"
      >
        {apiError ? (
          <div
            role="alert"
            aria-live="assertive"
            className="mb-5 rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-3.5 py-3 text-sm text-[#FCA5A5]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]"
                aria-hidden="true"
              />
              <span>{apiError}</span>
            </div>
            {duplicateEmail ? (
              <div className="mt-2 pl-6.5 text-xs">
                <Link
                  to="/login"
                  className="font-medium text-[#B8FF65] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
                >
                  Sign in to existing account
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="register-name"
              className="mb-2 block text-sm font-medium text-[#F5F7F8]"
            >
              Full name
            </label>
            <Input
              id="register-name"
              type="text"
              autoComplete="name"
              placeholder="Arjun Mehta"
              aria-invalid={errors.name ? 'true' : 'false'}
              aria-describedby={errors.name ? 'register-name-error' : undefined}
              {...register('name', {
                onChange: () => {
                  if (apiError) setApiError('');
                },
              })}
            />
            <div className="mt-1.5 min-h-[1.125rem]">
              {errors.name ? (
                <p
                  id="register-name-error"
                  role="alert"
                  className="text-xs text-[#F87171]"
                >
                  {errors.name.message}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="mb-2 block text-sm font-medium text-[#F5F7F8]"
            >
              Email address
            </label>
            <Input
              id="register-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@domain.com"
              aria-invalid={errors.email ? 'true' : 'false'}
              aria-describedby={
                errors.email ? 'register-email-error' : undefined
              }
              {...register('email', {
                onChange: () => {
                  if (apiError) {
                    setApiError('');
                    setDuplicateEmail(false);
                  }
                },
              })}
            />
            <div className="mt-1.5 min-h-[1.125rem]">
              {errors.email ? (
                <p
                  id="register-email-error"
                  role="alert"
                  className="text-xs text-[#F87171]"
                >
                  {errors.email.message}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="mb-2 block text-sm font-medium text-[#F5F7F8]"
            >
              Password
            </label>
            <div className="relative">
              <Input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Create a strong password"
                className="pr-11"
                aria-invalid={errors.password ? 'true' : 'false'}
                aria-describedby="register-password-rules register-password-error"
                {...register('password', {
                  onChange: (e) => {
                    setPasswordValue(e.target.value);
                    if (apiError) setApiError('');
                  },
                })}
              />
              <PasswordVisibilityButton
                visible={showPassword}
                onToggle={() => setShowPassword((prev) => !prev)}
              />
            </div>

            <div className="mt-1.5 min-h-[1.125rem]">
              {errors.password ? (
                <p
                  id="register-password-error"
                  role="alert"
                  className="text-xs text-[#F87171]"
                >
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <ul
              id="register-password-rules"
              aria-label="Password requirements"
              className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-md border border-[#232A33] bg-[#0B0E11] px-3 py-2.5"
            >
              {PASSWORD_REQUIREMENTS.map((rule) => {
                const met = rule.test(passwordValue);
                return (
                  <li
                    key={rule.id}
                    className={cn(
                      'flex items-center gap-1.5 font-[family-name:var(--font-mono)] text-[11px] transition-colors',
                      met ? 'text-[#B8FF65]' : 'text-[#8A929D]',
                    )}
                  >
                    <Check
                      className={cn(
                        'h-3 w-3 shrink-0',
                        met ? 'opacity-100' : 'opacity-30',
                      )}
                      aria-hidden="true"
                    />
                    <span>{rule.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="mt-2 w-full"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Creating Account...</span>
              </>
            ) : (
              <>
                <span>Create Account</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
