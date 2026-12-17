import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export function DashboardSectionCard({
  title,
  description,
  badgeText,
  badgeVariant = 'default',
  headerAction,
  className,
  children,
}) {
  return (
    <section
      className={cn(
        'flex flex-col rounded-md border border-[#232A33] bg-[#11161C]',
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#232A33] px-5 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-[family-name:var(--font-heading)] text-base font-semibold tracking-tight text-[#F5F7F8]">
              {title}
            </h3>
            {badgeText ? (
              <Badge variant={badgeVariant}>{badgeText}</Badge>
            ) : null}
          </div>
          {description ? (
            <p className="mt-1 text-xs text-[#8A929D]">{description}</p>
          ) : null}
        </div>

        {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
      </div>

      <div className="flex-1 p-5">{children}</div>
    </section>
  );
}
