import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { AuthSplitLayout } from '@/components/auth/AuthSplitLayout';
import { OtpCodeInput } from '@/components/auth/OtpCodeInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  getAuthErrorMessage,
  resendVerificationCode,
  verifyEmailWithOtp,
} from '@/services/authService';
import {
  resendOtpSchema,
  verifyEmailSchema,
} from '@/validators/authSchemas';

const RESEND_COOLDOWN_SECONDS = 60;

const VERIFY_HIGHLIGHTS = [
  {
    icon: Clock,
    label: 'Single-Use Expiring Code',
    detail: 'Each 6-digit verification code expires after use or timeout and cannot be replayed.',
  },
  {
    icon: MailCheck,
    label: '60-Second Resend Guard',
    detail: 'Requesting a new OTP invalidates older codes automatically while protecting inbox quotas.',
  },
];

export function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const initialEmail =
    typeof location.state?.email === 'string' ? location.state.email : '';
  const initialNotice =
    typeof location.state?.notice === 'string' ? location.state.notice : '';

  const [apiError, setApiError] = useState('');
  const [statusMessage, setStatusMessage] = useState(initialNotice);
  const [cooldownSeconds, setCooldownSeconds] = useState(() =>
    location.state?.startCooldown ? RESEND_COOLDOWN_SECONDS : 0,
  );
  const [isResending, setIsResending] = useState(false);

  const {
    register,
    control,
    getValues,
    setValue,
    setError,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(verifyEmailSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      email: initialEmail,
      otp: '',
    },
  });

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  async function onSubmit(values) {
    if (isSubmitting) {
      return;
    }

    setApiError('');
    setStatusMessage('');

    try {
      const response = await verifyEmailWithOtp(values);
      navigate('/login', {
        replace: true,
        state: {
          verifiedEmail: values.email,
          verifiedMessage:
            response?.message ||
            'Email verified successfully. You may now log in.',
        },
      });
    } catch (error) {
      setApiError(
        getAuthErrorMessage(
          error,
          'Unable to verify this code. Check the digits and try again.',
        ),
      );
    }
  }

  async function handleResend() {
    if (isResending || cooldownSeconds > 0) {
      return;
    }

    setApiError('');
    setStatusMessage('');

    const rawEmail = getValues('email');
    const parsed = resendOtpSchema.safeParse({ email: rawEmail });
    if (!parsed.success) {
      setError('email', {
        type: 'manual',
        message: parsed.error.issues[0]?.message || 'Enter a valid email address',
      });
      return;
    }

    setIsResending(true);
    try {
      const response = await resendVerificationCode({
        email: parsed.data.email,
      });
      setValue('otp', '');
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      setStatusMessage(
        response?.message ||
          'If an unverified account exists for that email, a new verification code has been sent.',
      );
    } catch (error) {
      if (error?.response?.status === 429) {
        setCooldownSeconds((prev) => (prev > 0 ? prev : RESEND_COOLDOWN_SECONDS));
      }
      setApiError(
        getAuthErrorMessage(
          error,
          'Unable to resend verification code right now.',
        ),
      );
    } finally {
      setIsResending(false);
    }
  }

  return (
    <AuthSplitLayout
      badgeLabel="Email Verification"
      brandEyebrow="Inbox Confirmation"
      brandTitle="Confirm your email to unlock access."
      brandDescription="Enter the 6-digit one-time verification code sent to your inbox. Once verified, you can sign in immediately."
      telemetryLabel="OTP Security"
      telemetryStatus="6-Digit Hash"
      highlights={VERIFY_HIGHLIGHTS}
      eyebrow="Verify Email"
      title="Enter verification code"
      subtitle="Check your inbox for a 6-digit TradeX verification code and submit it below."
      footerPrompt="Already verified?"
      footerLinkText="Back to Sign In"
      footerLinkTo="/login"
    >
      <div
        data-auth-form
        className="mt-6 rounded-md border border-[#232A33] bg-[#11161C] p-6 sm:p-7"
      >
        {statusMessage ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex items-start gap-2.5 rounded-md border border-[#B8FF65]/35 bg-[#B8FF65]/10 px-3.5 py-3 text-sm text-[#E4F8C6]"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-[#B8FF65]"
              aria-hidden="true"
            />
            <span>{statusMessage}</span>
          </div>
        ) : null}

        {apiError ? (
          <div
            role="alert"
            aria-live="assertive"
            className="mb-5 flex items-start gap-2.5 rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-3.5 py-3 text-sm text-[#FCA5A5]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]"
              aria-hidden="true"
            />
            <span>{apiError}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div>
            <label
              htmlFor="verify-email"
              className="mb-2 block text-sm font-medium text-[#F5F7F8]"
            >
              Email address
            </label>
            <Input
              id="verify-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@domain.com"
              aria-invalid={errors.email ? 'true' : 'false'}
              aria-describedby={
                errors.email ? 'verify-email-error' : undefined
              }
              {...register('email', {
                onChange: () => {
                  if (apiError) setApiError('');
                },
              })}
            />
            <div className="mt-1.5 min-h-[1.125rem]">
              {errors.email ? (
                <p
                  id="verify-email-error"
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
              htmlFor="verify-otp"
              className="mb-2 block text-sm font-medium text-[#F5F7F8]"
            >
              6-digit verification code
            </label>
            <Controller
              name="otp"
              control={control}
              render={({ field }) => (
                <OtpCodeInput
                  value={field.value}
                  onChange={(nextCode) => {
                    field.onChange(nextCode);
                    if (apiError) setApiError('');
                  }}
                  onBlur={field.onBlur}
                  hasError={Boolean(errors.otp)}
                  disabled={isSubmitting}
                  describedBy={errors.otp ? 'verify-otp-error' : undefined}
                />
              )}
            />
            <div className="mt-1.5 min-h-[1.125rem]">
              {errors.otp ? (
                <p
                  id="verify-otp-error"
                  role="alert"
                  className="text-xs text-[#F87171]"
                >
                  {errors.otp.message}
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
                <span>Verifying Email...</span>
              </>
            ) : (
              <>
                <span>Verify Email</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#232A33] pt-4 text-xs text-[#8A929D]">
          <span>Didn&apos;t receive a code?</span>
          <button
            type="button"
            onClick={handleResend}
            disabled={isResending || cooldownSeconds > 0}
            className="inline-flex items-center gap-1.5 rounded-sm font-[family-name:var(--font-mono)] font-medium text-[#B8FF65] transition-colors hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] disabled:cursor-not-allowed disabled:text-[#8A929D] disabled:opacity-70"
          >
            {isResending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Sending...</span>
              </>
            ) : cooldownSeconds > 0 ? (
              <>
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resend code in {cooldownSeconds}s</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resend code</span>
              </>
            )}
          </button>
        </div>
      </div>
    </AuthSplitLayout>
  );
}
