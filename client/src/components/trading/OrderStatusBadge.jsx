import { cn } from '@/lib/utils';

const STATUS_STYLE_MAP = {
  FILLED: 'border-[#B8FF65]/40 bg-[#B8FF65]/15 text-[#B8FF65]',
  OPEN: 'border-[#38BDF8]/35 bg-[#38BDF8]/10 text-[#38BDF8]',
  PARTIALLY_FILLED: 'border-[#FBBF24]/35 bg-[#FBBF24]/10 text-[#FBBF24]',
  CANCELLED: 'border-[#313B47] bg-[#171D23] text-[#8A929D]',
  REJECTED: 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]',
  PENDING: 'border-[#313B47] bg-[#171D23] text-[#F5F7F8]',
};

export function OrderStatusBadge({ status, className }) {
  const normalized = String(status || 'PENDING').toUpperCase();
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-sm border px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] font-medium uppercase tracking-wider',
        STATUS_STYLE_MAP[normalized] || STATUS_STYLE_MAP.PENDING,
        className,
      )}
    >
      {normalized.replace(/_/g, ' ')}
    </span>
  );
}
