import { CheckCircle2, Compass, ShieldCheck, Sliders } from 'lucide-react';

const PILLARS = [
  {
    title: 'Educational Paper Trading',
    description:
      'Learn how order types, entry timing, and portfolio allocation affect returns without emotional pressure or financial loss.',
    icon: ShieldCheck,
  },
  {
    title: 'Structured Virtual Portfolio',
    description:
      'Practice managing cash reserves, average entry prices, and concentration risk like a disciplined trading desk.',
    icon: Compass,
  },
  {
    title: 'Order Simulation & Exploration',
    description:
      'Test ideas across sectors and refine your execution rules before ever committing real capital in live markets.',
    icon: Sliders,
  },
];

export function WhyTradeXSection() {
  return (
    <section
      id="why-tradex"
      aria-labelledby="why-tradex-heading"
      className="border-b border-[#232A33] bg-[#0B0E11] py-16 sm:py-24"
    >
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:items-start lg:px-8">
        <div data-reveal className="lg:col-span-5">
          <p className="font-[family-name:var(--font-mono)] text-xs font-medium uppercase tracking-widest text-[#B8FF65]">
            Why TradeX
          </p>
          <h2
            id="why-tradex-heading"
            className="mt-2 font-[family-name:var(--font-heading)] text-3xl font-bold text-[#F5F7F8] sm:text-4xl"
          >
            Built to Sharpen Discipline Before Real Capital
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#8A929D]">
            Most beginners learn market mechanics the expensive way. TradeX gives
            you a clean, realistic sandbox to explore price behavior, test
            hypotheses, and measure consistency over time.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-[#F5F7F8]">
            <li className="flex items-center gap-2.5">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[#B8FF65]"
                aria-hidden="true"
              />
              <span>Zero real-money deposits or brokerage risk</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[#B8FF65]"
                aria-hidden="true"
              />
              <span>Clear trade history and portfolio analytics workflow</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[#B8FF65]"
                aria-hidden="true"
              />
              <span>Engineered with modern web security and fast response</span>
            </li>
          </ul>
        </div>

        <div className="divide-y divide-[#232A33] border-y border-[#232A33] lg:col-span-7">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                data-reveal
                className="flex gap-5 py-6 sm:py-7"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#B8FF65]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-[family-name:var(--font-heading)] text-lg font-semibold text-[#F5F7F8]">
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#8A929D]">
                    {pillar.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
