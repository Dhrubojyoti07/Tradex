import { useState } from 'react';
import { Briefcase, LineChart, Trophy, Zap } from 'lucide-react';

const FEATURES = [
  {
    index: '01',
    title: 'Advanced Charts',
    description:
      'Analyze multi-timeframe price action, trend overlays, and candlestick patterns inside a clean terminal workspace.',
    icon: LineChart,
  },
  {
    index: '02',
    title: 'Virtual Portfolio',
    description:
      'Monitor virtual buying power, open positions, cost basis, and realized versus unrealized P&L in real time.',
    icon: Briefcase,
  },
  {
    index: '03',
    title: 'Smart Order Engine',
    description:
      'Practice placing market and limit orders with clear execution previews, validation guards, and complete order logs.',
    icon: Zap,
  },
  {
    index: '04',
    title: 'Trading Leaderboard',
    description:
      'Benchmark your simulated returns and risk-adjusted discipline against fellow paper traders on the platform.',
    icon: Trophy,
  },
];

function SpotlightCell({ feature }) {
  const [spot, setSpot] = useState({ x: 0, y: 0, active: false });
  const Icon = feature.icon;

  function handlePointerMove(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    setSpot({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      active: true,
    });
  }

  return (
    <div
      data-reveal
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setSpot((prev) => ({ ...prev, active: false }))}
      className="group relative bg-[#0B0E11] p-7 sm:p-9 transition-colors duration-200 hover:bg-[#11151B]"
    >
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(280px circle at ${spot.x}px ${spot.y}px, rgba(184, 255, 101, 0.06), transparent 70%)`,
        }}
        aria-hidden="true"
      />

      <div className="relative z-10">
        <div className="flex items-center justify-between">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#B8FF65] transition-colors group-hover:border-[#B8FF65]/40">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="font-mono-num text-xs font-medium text-[#8A929D]">
            {feature.index}
          </span>
        </div>

        <h3 className="mt-6 font-[family-name:var(--font-heading)] text-xl font-semibold text-[#F5F7F8]">
          {feature.title}
        </h3>
        <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[#8A929D]">
          {feature.description}
        </p>
      </div>
    </div>
  );
}

export function FeaturesSection() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="border-b border-[#232A33] bg-[#0B0E11] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-reveal className="max-w-2xl">
          <p className="font-[family-name:var(--font-mono)] text-xs font-medium uppercase tracking-widest text-[#B8FF65]">
            Core Capabilities
          </p>
          <h2
            id="features-heading"
            className="mt-2 font-[family-name:var(--font-heading)] text-3xl font-bold text-[#F5F7F8] sm:text-4xl"
          >
            Built for Focused Market Practice
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[#8A929D]">
            Every module mirrors the real workflow of researching equities,
            sizing positions, executing orders, and reviewing outcomes.
          </p>
        </div>

        <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-[#232A33] bg-[#232A33] sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <SpotlightCell key={feature.title} feature={feature} />
          ))}
        </div>
      </div>
    </section>
  );
}
