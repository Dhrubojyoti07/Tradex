import { Component, useRef } from 'react';
import { Outlet } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { DashboardHeader } from '@/components/dashboard/DashboardHeader';
import { DashboardSidebar } from '@/components/dashboard/DashboardSidebar';
import { Button } from '@/components/ui/button';
import { useMarketSocketLifecycle } from '@/hooks/useMarketSocket';

class DashboardErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-12 max-w-lg rounded-md border border-[#F87171]/40 bg-[#11161C] p-6 text-center"
        >
          <AlertCircle
            className="mx-auto h-6 w-6 text-[#F87171]"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-[family-name:var(--font-heading)] text-lg font-semibold text-[#F5F7F8]">
            Workspace View Error
          </h2>
          <p className="mt-1.5 text-sm text-[#8A929D]">
            Something went wrong while rendering this dashboard view.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => this.setState({ hasError: false })}
          >
            Retry View
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function DashboardLayout() {
  const mobileTriggerRef = useRef(null);
  useMarketSocketLifecycle();

  return (
    <div className="flex min-h-screen bg-[#0B0E11] text-[#F5F7F8]">
      <DashboardSidebar mobileTriggerRef={mobileTriggerRef} />

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader mobileTriggerRef={mobileTriggerRef} />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          <DashboardErrorBoundary>
            <Outlet />
          </DashboardErrorBoundary>
        </main>
      </div>
    </div>
  );
}
