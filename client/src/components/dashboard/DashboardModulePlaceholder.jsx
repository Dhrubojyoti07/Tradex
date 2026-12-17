import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import { DashboardEmptyState } from '@/components/dashboard/DashboardStateView';
import { Button } from '@/components/ui/button';

export function DashboardModulePlaceholder({
  eyebrow,
  title,
  description,
  cardTitle,
  cardDescription,
  emptyTitle,
  emptyDescription,
  icon,
  plannedCapabilities = [],
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <DashboardPageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        badgeText="Simulated Workspace"
        actions={
          <Button variant="secondary" size="sm" asChild>
            <Link to="/dashboard">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Overview</span>
            </Link>
          </Button>
        }
      />

      <DashboardSectionCard
        title={cardTitle}
        description={cardDescription}
        badgeText="Virtual Module"
        badgeVariant="default"
      >
        <DashboardEmptyState
          icon={icon}
          statusTag="Not initialized"
          title={emptyTitle}
          description={emptyDescription}
        />

        {plannedCapabilities.length > 0 ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {plannedCapabilities.map((item) => (
              <div
                key={item.label}
                className="rounded-md border border-[#232A33] bg-[#0B0E11] px-4 py-3"
              >
                <p className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.18em] text-[#8A929D]">
                  Ready For Integration
                </p>
                <p className="mt-1 text-sm font-medium text-[#F5F7F8]">
                  {item.label}
                </p>
                <p className="mt-0.5 text-xs text-[#8A929D]">{item.detail}</p>
              </div>
            ))}
          </div>
        ) : null}
      </DashboardSectionCard>
    </div>
  );
}
