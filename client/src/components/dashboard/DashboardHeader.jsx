import { useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { NotificationsMenu } from '@/components/dashboard/NotificationsMenu';
import { UserProfileMenu } from '@/components/dashboard/UserProfileMenu';
import { Badge } from '@/components/ui/badge';
import { getDashboardRouteMeta } from '@/config/dashboardNav';
import { useDashboardStore } from '@/stores/useDashboardStore';

export function DashboardHeader({ mobileTriggerRef }) {
  const { pathname } = useLocation();
  const routeMeta = getDashboardRouteMeta(pathname);
  const openMobileSidebar = useDashboardStore(
    (state) => state.openMobileSidebar,
  );
  const mobileSidebarOpen = useDashboardStore(
    (state) => state.mobileSidebarOpen,
  );

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#232A33] bg-[#0B0E11]/95 px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          ref={mobileTriggerRef}
          type="button"
          onClick={openMobileSidebar}
          aria-label="Open navigation drawer"
          aria-expanded={mobileSidebarOpen}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#F5F7F8] hover:border-[#313B47] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] lg:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="hidden font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.16em] text-[#8A929D] sm:inline">
              TradeX /
            </span>
            <h1 className="truncate font-[family-name:var(--font-heading)] text-base font-semibold tracking-tight text-[#F5F7F8] sm:text-lg">
              {routeMeta.label}
            </h1>
            <Badge variant="lime" className="hidden md:inline-flex">
              Virtual Account
            </Badge>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <NotificationsMenu />
        <UserProfileMenu />
      </div>
    </header>
  );
}
