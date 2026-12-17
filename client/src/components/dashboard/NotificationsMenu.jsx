import { useEffect, useId, useRef, useState } from 'react';
import { Bell, Check, Trash2 } from 'lucide-react';
import { useDashboardStore } from '@/stores/useDashboardStore';
import { cn } from '@/lib/utils';

export function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();

  const notifications = useDashboardStore((state) => state.notifications);
  const markAllNotificationsRead = useDashboardStore(
    (state) => state.markAllNotificationsRead,
  );
  const dismissNotification = useDashboardStore(
    (state) => state.dismissNotification,
  );

  const unreadCount = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        className={cn(
          'relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] text-[#8A929D] transition-colors hover:border-[#313B47] hover:text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]',
          open && 'border-[#B8FF65]/60 text-[#F5F7F8]',
        )}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#B8FF65]"
          />
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-md border border-[#232A33] bg-[#11161C] shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-[#232A33] px-4 py-3">
            <span className="font-[family-name:var(--font-heading)] text-sm font-semibold text-[#F5F7F8]">
              Notifications
            </span>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-[#B8FF65] hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            ) : null}
          </div>

          <div className="max-h-72 overflow-y-auto p-3">
            {notifications.length === 0 ? (
              <div className="rounded-md border border-dashed border-[#232A33] bg-[#0B0E11] px-4 py-6 text-center">
                <p className="text-sm font-medium text-[#F5F7F8]">
                  No notifications
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#8A929D]">
                  Account and virtual order activity alerts will appear here once
                  trading modules are connected.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {notifications.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-md border border-[#232A33] bg-[#171D23] p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F5F7F8]">
                        {item.title}
                      </p>
                      {item.message ? (
                        <p className="mt-0.5 text-xs text-[#8A929D]">
                          {item.message}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => dismissNotification(item.id)}
                      aria-label={`Dismiss ${item.title}`}
                      className="shrink-0 rounded-sm p-1 text-[#8A929D] hover:text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
