import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

const DEMO_STOCKS = [
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    price: '$224.80',
    change: '+1.62%',
    positive: true,
    sparkline: 'M2 26 L 20 22 L 36 24 L 54 16 L 72 18 L 90 10 L 112 6',
  },
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corp.',
    price: '$138.45',
    change: '+3.18%',
    positive: true,
    sparkline: 'M2 28 L 20 23 L 38 19 L 56 20 L 74 12 L 94 8 L 112 4',
  },
  {
    symbol: 'TSLA',
    name: 'Tesla, Inc.',
    price: '$248.10',
    change: '-0.84%',
    positive: false,
    sparkline: 'M2 10 L 22 12 L 40 9 L 58 16 L 76 19 L 94 18 L 112 24',
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corp.',
    price: '$429.30',
    change: '+1.15%',
    positive: true,
    sparkline: 'M2 24 L 20 22 L 40 17 L 58 18 L 76 13 L 94 10 L 112 7',
  },
];

export function MarketPreviewSection() {
  return (
    <section
      aria-labelledby="market-preview-heading"
      className="border-b border-[#232A33] bg-[#0B0E11] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div
          data-reveal
          className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <Badge variant="lime" className="mb-3">
              Illustrative Demo Watchlist
            </Badge>
            <h2
              id="market-preview-heading"
              className="font-[family-name:var(--font-heading)] text-2xl font-bold text-[#F5F7F8] sm:text-3xl"
            >
              Market Preview
            </h2>
          </div>
          <p className="font-[family-name:var(--font-mono)] text-xs text-[#8A929D]">
            SAMPLE DEMO FIGURES &bull; NOT LIVE EXCHANGE QUOTES
          </p>
        </div>

        <div
          data-reveal
          className="mt-8 overflow-hidden rounded-lg border border-[#232A33] bg-[#171D23]/55"
        >
          <div className="grid divide-y divide-[#232A33] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {DEMO_STOCKS.map((stock, idx) => (
              <div
                key={stock.symbol}
                className={`p-5 transition-colors duration-150 hover:bg-[#171D23] ${
                  idx === 1 ? 'sm:border-l sm:border-[#232A33]' : ''
                } ${
                  idx >= 2
                    ? 'sm:border-t sm:border-[#232A33] lg:border-t-0'
                    : ''
                } ${idx === 3 ? 'sm:border-l sm:border-[#232A33]' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono-num text-base font-semibold tracking-tight text-[#F5F7F8]">
                      {stock.symbol}
                    </div>
                    <div className="text-xs text-[#8A929D]">{stock.name}</div>
                  </div>
                  <span
                    className={`font-mono-num inline-flex items-center gap-0.5 rounded-sm border px-1.5 py-0.5 text-xs font-medium ${
                      stock.positive
                        ? 'border-[#B8FF65]/25 bg-[#B8FF65]/10 text-[#B8FF65]'
                        : 'border-[#313B47] bg-[#0B0E11] text-[#8A929D]'
                    }`}
                  >
                    {stock.positive ? (
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                    )}
                    {stock.change}
                  </span>
                </div>

                <div className="mt-5 flex items-end justify-between gap-4">
                  <div>
                    <div className="font-mono-num text-xl font-semibold text-[#F5F7F8]">
                      {stock.price}
                    </div>
                    <div className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-wider text-[#8A929D]">
                      Demo Quote
                    </div>
                  </div>

                  <svg
                    width="114"
                    height="30"
                    viewBox="0 0 114 30"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d={stock.sparkline}
                      stroke={stock.positive ? '#B8FF65' : '#8A929D'}
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
