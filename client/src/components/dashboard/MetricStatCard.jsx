import { Skeleton } from '@/components/ui/skeleton';

export function MetricStatCard({
  label,
  value = '—',
  statusLabel = 'Not initialized',
  hint,
  icon: Icon,
  isLoading = false,
}) {
  return (
    <div className="rounded-md border border-[#232A33] bg-[#11161C] p-5 transition-colors hover:border-[#313B47]">
      <div className="flex items-start justify-between gap-3">
        <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
          {label}
        </span>
        {Icon ? (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#232A33] bg-[#171D23] text-[#B8FF65]">
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        ) : null}
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      ) : (
        <div className="mt-3">
          <p className="font-mono-num text-2xl font-semibold tracking-tight text-[#F5F7F8]">
            {value}
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-mono)] text-[11px] text-[#B8FF65]">
            {statusLabel}
          </p>
          {hint ? (
            <p className="mt-1 text-xs leading-relaxed text-[#8A929D]">{hint}</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
