import { BarChart3, UserPlus, Wallet } from 'lucide-react';

const STEPS = [
  {
    step: '01',
    title: 'Create your account.',
    description:
      'Register in seconds and verify your email with a one-time security code to unlock your personal simulation workspace.',
    icon: UserPlus,
  },
  {
    step: '02',
    title: 'Receive virtual starting cash.',
    description:
      'Start with a dedicated paper-trading balance so you can test position sizing and diversification with zero real capital at stake.',
    icon: Wallet,
  },
  {
    step: '03',
    title: 'Practice trading and track your performance.',
    description:
      'Place simulated trades, inspect portfolio exposure, and evaluate your strategy results over time.',
    icon: BarChart3,
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="border-b border-[#232A33] bg-[#171D23]/35 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-reveal className="max-w-2xl">
          <p className="font-[family-name:var(--font-mono)] text-xs font-medium uppercase tracking-widest text-[#B8FF65]">
            Workflow
          </p>
          <h2
            id="how-it-works-heading"
            className="mt-2 font-[family-name:var(--font-heading)] text-3xl font-bold text-[#F5F7F8] sm:text-4xl"
          >
            How TradeX Works
          </h2>
          <p className="mt-3 text-base text-[#8A929D]">
            Go from signup to simulated execution in three clear steps.
          </p>
        </div>

        <ol className="relative mt-14 grid gap-10 lg:grid-cols-3 lg:gap-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-5 right-0 left-0 hidden h-px bg-[#232A33] lg:block"
          />

          {STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.step} data-reveal className="relative pt-1">
                <div className="flex items-center gap-4">
                  <span className="relative z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#232A33] bg-[#0B0E11] text-[#B8FF65]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="font-mono-num bg-[#0B0E11]/80 px-2 py-0.5 text-xs font-semibold text-[#8A929D]">
                    STEP {item.step}
                  </span>
                </div>

                <h3 className="mt-6 font-[family-name:var(--font-heading)] text-xl font-semibold text-[#F5F7F8]">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#8A929D]">
                  {item.description}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
