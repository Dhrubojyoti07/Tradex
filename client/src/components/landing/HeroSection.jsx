import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { HeroChartVisual } from '@/components/landing/HeroChartVisual';

export function HeroSection() {
  function scrollToFeatures() {
    const target = document.getElementById('features');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <section
      id="home"
      className="relative overflow-hidden border-b border-[#232A33] bg-[#0B0E11]"
    >
      <HeroChartVisual />

      <div className="relative z-10 mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8 lg:py-32">
        <div className="max-w-2xl">
          <div data-hero-entrance>
            <Badge variant="lime" className="mb-5">
              Paper Trading Simulator
            </Badge>
          </div>

          <h1
            data-hero-entrance
            className="font-[family-name:var(--font-heading)] text-4xl font-bold leading-[1.06] tracking-tight text-[#F5F7F8] sm:text-5xl lg:text-6xl"
          >
            Trade the Market.
            <span className="mt-1.5 block text-[#B8FF65]">
              Master the Strategy.
            </span>
          </h1>

          <p
            data-hero-entrance
            className="mt-6 max-w-xl text-base leading-relaxed text-[#CBD2D9] sm:text-lg"
          >
            Experience the stock market without risking real money. Practice
            trading, explore market movements, and build your virtual portfolio.
          </p>

          <div
            data-hero-entrance
            className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4"
          >
            <Button size="lg" asChild>
              <Link to="/register">
                <span>Start Paper Trading</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              type="button"
              size="lg"
              variant="secondary"
              onClick={scrollToFeatures}
            >
              Explore Features
            </Button>
          </div>

          <dl
            data-hero-entrance
            className="mt-12 grid max-w-lg grid-cols-3 divide-x divide-[#232A33] border-y border-[#232A33] bg-[#0B0E11]/75 py-4"
          >
            <div className="pr-4">
              <dt className="text-xs text-[#8A929D]">Starting Cash</dt>
              <dd className="font-mono-num mt-1 text-base font-semibold text-[#F5F7F8] sm:text-lg">
                $100,000
              </dd>
            </div>
            <div className="px-4">
              <dt className="text-xs text-[#8A929D]">Execution</dt>
              <dd className="font-mono-num mt-1 text-base font-semibold text-[#F5F7F8] sm:text-lg">
                SIMULATED
              </dd>
            </div>
            <div className="pl-4">
              <dt className="text-xs text-[#8A929D]">Capital Risk</dt>
              <dd className="font-mono-num mt-1 text-base font-semibold text-[#B8FF65] sm:text-lg">
                $0.00
              </dd>
            </div>
          </dl>
        </div>

        <p className="mt-8 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-wider text-[#8A929D]/80 lg:mt-0 lg:text-right">
          Illustrative Market Visual &bull; Simulated Environment Only
        </p>
      </div>
    </section>
  );
}
