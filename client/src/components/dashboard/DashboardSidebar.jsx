import { useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { TradeXLogo } from '@/components/common/TradeXLogo';
import { DASHBOARD_NAV_ITEMS } from '@/config/dashboardNav';
import { useDashboardStore } from '@/stores/useDashboardStore';
import { cn } from '@/lib/utils';

function SidebarBrandIcon() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23]">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5 5L19 19"
          stroke="#F5F7F8"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M5 19L19 5"
          stroke="#B8FF65"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function SidebarNavList({ collapsed = false, onNavigate }) {
  return (
    <nav aria-label="Dashboard navigation" className="flex-1 space-y-1 px-2.5 py-4">
      {DASHBOARD_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.key}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-md border px-3 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]',
                collapsed ? 'justify-center px-0' : '',
                isActive
                  ? 'border-[#232A33] bg-[#171D23] text-[#F5F7F8]'
                  : 'border-transparent text-[#8A929D] hover:bg-[#171D23]/60 hover:text-[#F5F7F8]',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r bg-[#B8FF65]"
                  />
                ) : null}
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0 transition-colors',
                    isActive
                      ? 'text-[#B8FF65]'
                      : 'text-[#8A929D] group-hover:text-[#F5F7F8]',
                  )}
                  aria-hidden="true"
                />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}

                {collapsed ? (
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-full z-50 ml-2.5 hidden whitespace-nowrap rounded-sm border border-[#232A33] bg-[#171D23] px-2.5 py-1 font-[family-name:var(--font-mono)] text-xs text-[#F5F7F8] shadow-md group-hover:block group-focus-visible:block"
                  >
                    {item.label}
                  </span>
                ) : null}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}

export function DashboardSidebar({ mobileTriggerRef }) {
  const sidebarCollapsed = useDashboardStore((state) => state.sidebarCollapsed);
  const toggleSidebarCollapsed = useDashboardStore(
    (state) => state.toggleSidebarCollapsed,
  );
  const mobileSidebarOpen = useDashboardStore(
    (state) => state.mobileSidebarOpen,
  );
  const closeMobileSidebar = useDashboardStore(
    (state) => state.closeMobileSidebar,
  );

  const mobileCloseButtonRef = useRef(null);
  const wasMobileOpenRef = useRef(false);

  // Move focus into the mobile drawer on open and return it to trigger on close
  useEffect(() => {
    if (mobileSidebarOpen) {
      wasMobileOpenRef.current = true;
      const raf = window.requestAnimationFrame(() => {
        mobileCloseButtonRef.current?.focus();
      });

      const handleKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeMobileSidebar();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.cancelAnimationFrame(raf);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }

    if (wasMobileOpenRef.current) {
      wasMobileOpenRef.current = false;
      mobileTriggerRef?.current?.focus();
    }
    return undefined;
  }, [closeMobileSidebar, mobileSidebarOpen, mobileTriggerRef]);

  return (
    <>
      {/* Desktop persistent collapsible sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={cn(
          'hidden shrink-0 flex-col border-r border-[#232A33] bg-[#0E1318] transition-[width] duration-200 motion-reduce:transition-none lg:flex',
          sidebarCollapsed ? 'w-[68px]' : 'w-60',
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center border-b border-[#232A33] px-3',
            sidebarCollapsed ? 'justify-center' : 'justify-between px-4',
          )}
        >
          <Link
            to="/dashboard"
            className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
            aria-label="TradeX Dashboard Overview"
          >
            {sidebarCollapsed ? <SidebarBrandIcon /> : <TradeXLogo />}
          </Link>

          {!sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#8A929D] transition-colors hover:border-[#313B47] hover:text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <SidebarNavList collapsed={sidebarCollapsed} />

        <div className="border-t border-[#232A33] p-3">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#8A929D] transition-colors hover:border-[#313B47] hover:text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded-md border border-[#232A33] bg-[#0B0E11] px-3 py-2">
                <p className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.18em] text-[#B8FF65]">
                  Simulated Mode
                </p>
                <p className="mt-0.5 text-xs text-[#8A929D]">
                  Virtual trading only
                </p>
              </div>
              <Link
                to="/"
                className="inline-flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-[#8A929D] transition-colors hover:text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Public Landing Page</span>
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile & Tablet slide-over navigation drawer */}
      {mobileSidebarOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard navigation"
        >
          <div
            className="fixed inset-0 bg-[#0B0E11]/80"
            onClick={closeMobileSidebar}
            aria-hidden="true"
          />

          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[#232A33] bg-[#0E1318]">
            <div className="flex h-16 items-center justify-between border-b border-[#232A33] px-4">
              <Link
                to="/dashboard"
                onClick={closeMobileSidebar}
                className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
                aria-label="TradeX Dashboard Overview"
              >
                <TradeXLogo />
              </Link>
              <button
                ref={mobileCloseButtonRef}
                type="button"
                onClick={closeMobileSidebar}
                aria-label="Close navigation drawer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#F5F7F8] hover:border-[#313B47] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <SidebarNavList onNavigate={closeMobileSidebar} />

            <div className="border-t border-[#232A33] p-4">
              <Link
                to="/"
                onClick={closeMobileSidebar}
                className="inline-flex w-full items-center gap-2 rounded-md border border-[#232A33] bg-[#171D23] px-3 py-2 text-xs font-medium text-[#F5F7F8] hover:border-[#313B47] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-[#B8FF65]" aria-hidden="true" />
                <span>Back to Landing Page</span>
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
