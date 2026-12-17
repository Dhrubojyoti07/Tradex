import { ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export function VirtualTradingBadge({ compact = false }) {
  if (compact) {
    return (
      <Badge variant="lime" title="Simulated paper trading with virtual INR only">
        SIMULATED • VIRTUAL INR
      </Badge>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#B8FF65]/25 bg-[#B8FF65]/5 px-3.5 py-2 text-xs text-[#F5F7F8]">
      <div className="flex items-center gap-2">
        <ShieldAlert
          className="h-4 w-4 shrink-0 text-[#B8FF65]"
          aria-hidden="true"
        />
        <span>
          <strong className="font-[family-name:var(--font-mono)] text-[#B8FF65]">
            SIMULATED PAPER TRADING
          </strong>{' '}
          — All virtual INR balances, simulated stock prices, and executable liquidity are fictional. No real money or NSE/BSE brokerage orders occur.
        </span>
      </div>
    </div>
  );
}
