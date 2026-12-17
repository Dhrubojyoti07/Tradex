import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
} from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  useApiHealthQuery,
  useCurrentUserQuery,
} from '@/hooks/useDashboardQueries';
import {
  getAuthErrorMessage,
  logoutSession,
} from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useDashboardStore } from '@/stores/useDashboardStore';

export function SettingsPage() {
  const navigate = useNavigate();
  const storeUser = useAuthStore((state) => state.user);
  const userQuery = useCurrentUserQuery();
  const healthQuery = useApiHealthQuery();

  const sidebarCollapsed = useDashboardStore((state) => state.sidebarCollapsed);
  const toggleSidebarCollapsed = useDashboardStore(
    (state) => state.toggleSidebarCollapsed,
  );

  const [loggingOut, setLoggingOut] = useState(false);

  const activeUser = userQuery.data || storeUser;

  async function handleSignOut() {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    try {
      await logoutSession();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <DashboardPageHeader
        eyebrow="Account & Security"
        title="Settings"
        description="Verified trader identity, JWT refresh security details, and dashboard layout preferences."
        badgeText="Verified Session"
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleSignOut}
            disabled={loggingOut}
          >
            {loggingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{loggingOut ? 'Signing Out...' : 'Sign Out'}</span>
          </Button>
        }
      />

      {userQuery.isError ? (
        <DashboardErrorState
          message={getAuthErrorMessage(
            userQuery.error,
            'Unable to verify current session via /api/auth/me.',
          )}
          onRetry={() => userQuery.refetch()}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DashboardSectionCard
          title="Account Profile"
          description="Identity synchronized from GET /api/auth/me."
          badgeText={activeUser?.emailVerified ? 'Email Verified' : 'Pending'}
          badgeVariant={activeUser?.emailVerified ? 'lime' : 'default'}
        >
          {userQuery.isLoading && !activeUser ? (
            <DashboardLoadingState rows={2} />
          ) : (
            <div className="space-y-4">
              <div className="rounded-md border border-[#232A33] bg-[#0B0E11] p-4">
                <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
                  Account Holder
                </p>
                <p className="mt-1.5 text-base font-semibold text-[#F5F7F8]">
                  {activeUser?.name || 'Verified Trader'}
                </p>
                <p className="mt-0.5 font-[family-name:var(--font-mono)] text-xs text-[#8A929D]">
                  {activeUser?.email || 'Unavailable'}
                </p>
              </div>

              <div className="rounded-md border border-[#232A33] bg-[#0B0E11] p-4">
                <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
                  Session Verification
                </p>
                <div className="mt-2 flex items-center gap-2 text-sm font-medium text-[#F5F7F8]">
                  <CheckCircle2
                    className="h-4 w-4 text-[#B8FF65]"
                    aria-hidden="true"
                  />
                  <span>
                    {activeUser?.emailVerified
                      ? 'Email verified & JWT active'
                      : 'Session active'}
                  </span>
                </div>
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#8A929D]">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-[#B8FF65]"
                    aria-hidden="true"
                  />
                  <span>
                    Short-lived access token held in memory; refresh cookie
                    rotates securely via HttpOnly cookie.
                  </span>
                </p>
              </div>
            </div>
          )}
        </DashboardSectionCard>

        <DashboardSectionCard
          title="Workspace Preferences"
          description="Customize navigation layout and inspect backend availability."
          badgeText="Client Preferences"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-md border border-[#232A33] bg-[#0B0E11] p-4">
              <div>
                <p className="text-sm font-medium text-[#F5F7F8]">
                  Desktop Sidebar Mode
                </p>
                <p className="mt-0.5 text-xs text-[#8A929D]">
                  Currently{' '}
                  <span className="font-[family-name:var(--font-mono)] text-[#F5F7F8]">
                    {sidebarCollapsed ? 'Collapsed' : 'Expanded'}
                  </span>
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={toggleSidebarCollapsed}
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{sidebarCollapsed ? 'Expand' : 'Collapse'}</span>
              </Button>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-md border border-[#232A33] bg-[#0B0E11] p-4">
              <div>
                <p className="text-sm font-medium text-[#F5F7F8]">
                  API Health Status
                </p>
                <p className="mt-0.5 font-[family-name:var(--font-mono)] text-xs text-[#8A929D]">
                  GET /api/health
                </p>
              </div>
              {healthQuery.isLoading ? (
                <Badge variant="default">Checking...</Badge>
              ) : healthQuery.isError ? (
                <Badge variant="outline">Unreachable</Badge>
              ) : (
                <Badge variant="lime">Online</Badge>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#232A33] pt-4 text-xs text-[#8A929D]">
              <span>Public homepage navigation</span>
              <Link
                to="/"
                className="font-medium text-[#B8FF65] hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
              >
                Return to Landing Page
              </Link>
            </div>
          </div>
        </DashboardSectionCard>
      </div>
    </div>
  );
}
