import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { TradeXLogo } from '@/components/common/TradeXLogo';
import { Badge } from '@/components/ui/badge';
import { MOTION_EASE, MOTION_TIMING } from '@/lib/motion';

const CURRENT_YEAR = new Date().getFullYear();

export function AuthSplitLayout({
  badgeLabel = 'Paper Trading',
  brandEyebrow = 'Account Access',
  brandTitle,
  brandDescription,
  telemetryLabel = 'Session Telemetry',
  telemetryStatus = 'Encrypted',
  highlights = [],
  eyebrow,
  title,
  subtitle,
  footerPrompt,
  footerLinkText,
  footerLinkTo,
  children,
}) {
  const pageRef = useRef(null);

  useEffect(() => {
    const root = pageRef.current;
    if (!root) {
      return undefined;
    }

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      const line = root.querySelector('[data-auth-line]');
      const lineLength =
        line && typeof line.getTotalLength === 'function'
          ? line.getTotalLength()
          : 420;

      mm.add('(prefers-reduced-motion: reduce)', () => {
        gsap.set(
          '[data-auth-brand], [data-auth-heading], [data-auth-form], [data-auth-meta]',
          {
            opacity: 1,
            y: 0,
            clearProps: 'transform',
          },
        );
        if (line) {
          gsap.set(line, { strokeDasharray: 'none', strokeDashoffset: 0 });
        }
      });

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-auth-brand]', {
          y: 16,
          opacity: 0,
          duration: MOTION_TIMING.base,
          ease: MOTION_EASE.entrance,
          clearProps: 'transform',
        });

        gsap.from('[data-auth-heading], [data-auth-form], [data-auth-meta]', {
          y: 16,
          opacity: 0,
          duration: MOTION_TIMING.base,
          stagger: 0.08,
          delay: 0.06,
          ease: MOTION_EASE.entrance,
          clearProps: 'transform',
        });

        if (line) {
          gsap.set(line, {
            strokeDasharray: lineLength,
            strokeDashoffset: lineLength,
          });
          gsap.to(line, {
            strokeDashoffset: 0,
            duration: 1.0,
            delay: 0.2,
            ease: MOTION_EASE.draw,
          });
        }
      });
    }, pageRef);

    return () => {
      mm.revert();
      ctx.revert();
    };
  }, []);

  return (
    <main
      ref={pageRef}
      id="main-content"
      className="min-h-screen bg-[#0B0E11] text-[#F5F7F8]"
    >
      <div className="mx-auto grid min-h-screen max-w-7xl lg:grid-cols-12">
        <aside className="hidden flex-col justify-between border-r border-[#232A33] bg-[#0E1318] px-10 py-10 lg:col-span-5 lg:flex">
          <div data-auth-brand>
            <div className="flex items-center justify-between gap-4">
              <Link
                to="/"
                className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
                aria-label="TradeX Home"
              >
                <TradeXLogo />
              </Link>
              <Badge variant="lime">{badgeLabel}</Badge>
            </div>

            <div className="mt-14">
              <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.2em] text-[#B8FF65]">
                {brandEyebrow}
              </p>
              <h1 className="mt-4 font-[family-name:var(--font-heading)] text-4xl font-bold leading-[1.12] tracking-tight text-[#F5F7F8]">
                {brandTitle}
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-[#8A929D]">
                {brandDescription}
              </p>
            </div>

            <div
              className="mt-10 rounded-md border border-[#232A33] bg-[#0B0E11] p-4"
              aria-hidden="true"
            >
              <div className="mb-3 flex items-center justify-between font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
                <span>{telemetryLabel}</span>
                <span className="text-[#B8FF65]">{telemetryStatus}</span>
              </div>
              <svg viewBox="0 0 360 72" className="h-16 w-full" fill="none">
                <path
                  d="M0 54 H360 M0 28 H360 M90 0 V72 M180 0 V72 M270 0 V72"
                  stroke="#1B222A"
                  strokeWidth="1"
                />
                <path
                  data-auth-line
                  d="M8 58 L64 46 L112 52 L168 34 L224 38 L286 18 L352 10"
                  stroke="#B8FF65"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="352" cy="10" r="3.5" fill="#B8FF65" />
              </svg>
            </div>

            {highlights.length > 0 ? (
              <div className="mt-8 space-y-4">
                {highlights.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="flex items-start gap-3 border-t border-[#232A33]/80 pt-4"
                    >
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#B8FF65]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[#F5F7F8]">
                          {item.label}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#8A929D]">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="border-t border-[#232A33] pt-6 font-[family-name:var(--font-mono)] text-xs text-[#8A929D]">
            TradeX Virtual Simulation &bull; No real funds or brokerage execution
          </div>
        </aside>

        <section className="flex flex-col justify-between px-4 py-8 sm:px-8 lg:col-span-7 lg:px-16 lg:py-10">
          <div className="flex items-center justify-between">
            <Link
              to="/"
              className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] lg:hidden"
              aria-label="TradeX Home"
            >
              <TradeXLogo />
            </Link>

            <Link
              to="/"
              className="ml-auto inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-[#8A929D] transition-colors hover:text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] lg:ml-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
          </div>

          <div className="mx-auto my-auto w-full max-w-md py-8">
            <div data-auth-heading>
              <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.2em] text-[#B8FF65]">
                {eyebrow}
              </p>
              <h2 className="mt-2 font-[family-name:var(--font-heading)] text-3xl font-bold tracking-tight text-[#F5F7F8]">
                {title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#8A929D]">
                {subtitle}
              </p>
            </div>

            {children}

            {footerLinkTo ? (
              <div
                data-auth-meta
                className="mt-6 flex flex-col items-center justify-between gap-3 border-t border-[#232A33] pt-5 text-sm text-[#8A929D] sm:flex-row"
              >
                <span>{footerPrompt}</span>
                <Link
                  to={footerLinkTo}
                  className="inline-flex items-center gap-1.5 rounded-sm font-medium text-[#B8FF65] transition-colors hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
                >
                  <span>{footerLinkText}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : null}
          </div>

          <p className="text-center font-[family-name:var(--font-mono)] text-[11px] text-[#8A929D]/80 lg:text-left">
            &copy; {CURRENT_YEAR} TradeX. Protected paper-trading environment.
          </p>
        </section>
      </div>
    </main>
  );
}
