import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { AuthSplitLayout } from '@/components/auth/AuthSplitLayout';
import { PasswordVisibilityButton } from '@/components/auth/PasswordVisibilityButton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  getAuthErrorMessage,
  loginWithPassword,
} from '@/services/authService';
import { loginSchema } from '@/validators/authSchemas';

const SECURITY_SPECS = [
  {
    icon: ShieldCheck,
    label: 'HttpOnly Refresh Rotation',
    detail: 'Session cookies rotate automatically without exposing secrets to browser storage.',
  },
  {
    icon: KeyRound,
    label: 'Bearer JWT Session',
    detail: 'Short-lived access tokens remain isolated in memory for verified requests.',
  },
];

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);

  const intendedPath = location.state?.from?.pathname || '/dashboard';
  const wasRedirected = Boolean(location.state?.from?.pathname);
  const verifiedEmail =
    typeof location.state?.verifiedEmail === 'string'
      ? location.state.verifiedEmail
      : '';
  const verifiedMessage =
    typeof location.state?.verifiedMessage === 'string'
      ? location.state.verifiedMessage
      : '';

  const {
    register,
    getValues,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      email: verifiedEmail,
      password: '',
    },
  });

  async function onSubmit(values) {
    if (isSubmitting) {
      return;
    }

    setApiError('');
    setNeedsVerification(false);

    try {
      await loginWithPassword(values);
      navigate(intendedPath, { replace: true });
    } catch (error) {
      setNeedsVerification(error?.response?.status === 403);
      setApiError(
        getAuthErrorMessage(
          error,
          'Unable to sign in right now. Please check your credentials.',
        ),
      );
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Paper Trading"
      brandEyebrow="Account Access"
      brandTitle="Precision begins with disciplined access."
      brandDescription="Sign in to your verified TradeX account to manage your simulated session and continue exploring risk-free market workflows."
      telemetryLabel="Session Telemetry"
      telemetryStatus="Encrypted"
      highlights={SECURITY_SPECS}
      eyebrow="Member Sign In"
      title="Welcome back"
      subtitle="Enter the email and password associated with your verified TradeX account."
      footerPrompt="New to TradeX?"
      footerLinkText="Create an account"
      footerLinkTo="/register"
    >
      {verifiedMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 flex items-start gap-2.5 rounded-md border border-[#B8FF65]/35 bg-[#B8FF65]/10 px-3.5 py-3 text-sm text-[#E4F8C6]"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-[#B8FF65]"
            aria-hidden="true"
          />
          <span>{verifiedMessage}</span>
        </div>
      ) : null}

      {wasRedirected ? (
        <div
          className="mt-5 rounded-md border border-[#232A33] bg-[#171D23] px-3.5 py-2.5 font-[family-name:var(--font-mono)] text-xs text-[#8A929D]"
          role="status"
        >
          Sign in required to access{' '}
          <span className="text-[#F5F7F8]">{intendedPath}</span>.
        </div>
      ) : null}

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
            {needsVerification ? (
              <div className="mt-2 pl-6.5 text-xs">
                <Link
                  to="/verify-email"
                  state={{ email: getValues('email') }}
                  className="font-medium text-[#B8FF65] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
                >
                  Verify your email address &rarr;
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div>
            <label
              htmlFor="login-email"
              className="mb-2 block text-sm font-medium text-[#F5F7F8]"
            >
              Email address
            </label>
            <Input
              id="login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@domain.com"
              aria-invalid={errors.email ? 'true' : 'false'}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              {...register('email', {
                onChange: () => {
                  if (apiError) {
                    setApiError('');
                    setNeedsVerification(false);
                  }
                },
              })}
            />
            <div className="mt-1.5 min-h-[1.125rem]">
              {errors.email ? (
                <p
                  id="login-email-error"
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
              htmlFor="login-password"
              className="mb-2 block text-sm font-medium text-[#F5F7F8]"
            >
              Password
            </label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="pr-11"
                aria-invalid={errors.password ? 'true' : 'false'}
                aria-describedby={
                  errors.password ? 'login-password-error' : undefined
                }
                {...register('password', {
                  onChange: () => {
                    if (apiError) {
                      setApiError('');
                      setNeedsVerification(false);
                    }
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
                  id="login-password-error"
                  role="alert"
                  className="text-xs text-[#F87171]"
                >
                  {errors.password.message}
                </p>
              ) : null}
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="w-full"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Signing In...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
