import { Badge } from '@/components/ui/badge';

export function DashboardPageHeader({
  eyebrow,
  title,
  description,
  badgeText,
  actions,
}) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[#232A33] pb-5 sm:flex-row sm:items-end">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          {eyebrow ? (
            <span className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.2em] text-[#B8FF65]">
              {eyebrow}
            </span>
          ) : null}
          {badgeText ? <Badge variant="default">{badgeText}</Badge> : null}
        </div>
        <h2 className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight text-[#F5F7F8] sm:text-3xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm text-[#8A929D]">
            {description}
          </p>
        ) : null}
      </div>

      {actions ? <div className="flex shrink-0 items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}
