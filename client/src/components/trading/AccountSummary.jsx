import { BarChart3, DollarSign, TrendingUp, Wallet } from 'lucide-react';
import { MetricStatCard } from '@/components/dashboard/MetricStatCard';
import { formatMinorInr } from '@/lib/formatMoney';

export function AccountSummary({ summary, isLoading = false }) {
  const totalPnlMinor = summary?.totalPnlMinor ?? 0;
  const pnlSign = totalPnlMinor > 0 ? '+' : '';
  const returnPct = Number(summary?.totalReturnPct ?? 0).toFixed(2);

  const cards = [
    {
      key: 'equity',
      label: 'Total Simulated Equity',
      value: summary ? formatMinorInr(summary.totalEquityMinor) : '—',
      statusLabel: summary ? 'SIMULATED • Cash + Holdings' : 'Initializing...',
      hint: summary
        ? `Holdings value ${formatMinorInr(summary.totalHoldingsValueMinor)}`
        : 'Virtual net asset value.',
      icon: BarChart3,
    },
    {
      key: 'cash',
      label: 'Available Virtual Cash',
      value: summary ? formatMinorInr(summary.availableCashMinor) : '—',
      statusLabel: summary
        ? `Reserved: ${formatMinorInr(summary.reservedCashMinor)}`
        : 'Initializing...',
      hint: 'Available virtual INR purchasing power.',
      icon: Wallet,
    },
    {
      key: 'pnl',
      label: 'Total Simulated P&L',
      value: summary ? formatMinorInr(totalPnlMinor, { withSign: true }) : '—',
      statusLabel: summary
        ? `${pnlSign}${returnPct}% vs initial virtual capital`
        : 'Initializing...',
      hint: summary
        ? `Realized ${formatMinorInr(summary.realizedPnlMinor, { withSign: true })} • Unrealized ${formatMinorInr(summary.unrealizedPnlMinor, { withSign: true })}`
        : 'Simulated profit/loss tracking.',
      icon: TrendingUp,
    },
    {
      key: 'initial',
      label: 'Total Virtual Cash',
      value: summary ? formatMinorInr(summary.totalCashMinor) : '—',
      statusLabel: summary
        ? `Start Capital: ${formatMinorInr(summary.initialCashMinor)}`
        : 'Initializing...',
      hint: 'Combined available + order-reserved virtual cash.',
      icon: DollarSign,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <MetricStatCard
          key={card.key}
          label={card.label}
          value={card.value}
          statusLabel={card.statusLabel}
          hint={card.hint}
          icon={card.icon}
          isLoading={isLoading}
        />
      ))}
    </div>
  );
}
