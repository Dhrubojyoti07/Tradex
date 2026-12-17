import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function DashboardLoadingState({ rows = 3 }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-4 rounded-md border border-[#232A33] bg-[#171D23]/60 px-4 py-3"
        >
          <div className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

export function DashboardEmptyState({
  icon: Icon,
  title,
  description,
  statusTag = 'Not initialized',
  action,
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[#232A33] bg-[#0B0E11] px-5 py-8 text-center">
      {Icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#8A929D]">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      ) : null}

      {statusTag ? (
        <span className="mb-2 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.2em] text-[#B8FF65]">
          {statusTag}
        </span>
      ) : null}

      <p className="font-[family-name:var(--font-heading)] text-sm font-semibold text-[#F5F7F8]">
        {title}
      </p>
      {description ? (
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#8A929D]">
          {description}
        </p>
      ) : null}

      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function DashboardErrorState({
  message = 'Unable to load workspace data.',
  onRetry,
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-md border border-[#F87171]/35 bg-[#F87171]/10 px-5 py-7 text-center"
    >
      <AlertCircle className="h-5 w-5 text-[#F87171]" aria-hidden="true" />
      <p className="mt-2.5 text-sm font-medium text-[#FCA5A5]">{message}</p>
      {onRetry ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-4"
          onClick={onRetry}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </Button>
      ) : null}
    </div>
  );
}
