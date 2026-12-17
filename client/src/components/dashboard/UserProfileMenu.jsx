import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  Home,
  Loader2,
  LogOut,
  Settings,
} from 'lucide-react';
import { logoutSession } from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';
import { cn } from '@/lib/utils';

function getInitials(name) {
  if (!name || typeof name !== 'string') {
    return 'TX';
  }
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function UserProfileMenu() {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();
  const navigate = useNavigate();

  const user = useAuthStore((state) => state.user);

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

  async function handleSignOut() {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await logoutSession();
      setOpen(false);
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="User profile menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        className={cn(
          'inline-flex h-9 items-center gap-2 rounded-md border border-[#232A33] bg-[#171D23] px-2.5 text-sm text-[#F5F7F8] transition-colors hover:border-[#313B47] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]',
          open && 'border-[#B8FF65]/60',
        )}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-sm bg-[#B8FF65]/15 font-[family-name:var(--font-mono)] text-[11px] font-semibold text-[#B8FF65]">
          {getInitials(user?.name)}
        </span>
        <span className="hidden max-w-[130px] truncate text-xs font-medium sm:inline">
          {user?.name || 'Verified Trader'}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-[#8A929D]" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Account options"
          className="absolute right-0 z-50 mt-2 w-64 rounded-md border border-[#232A33] bg-[#11161C] p-1.5 shadow-xl"
        >
          <div className="border-b border-[#232A33] px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-[#F5F7F8]">
              {user?.name || 'Verified Trader'}
            </p>
            <p className="mt-0.5 truncate font-[family-name:var(--font-mono)] text-xs text-[#8A929D]">
              {user?.email || 'No email'}
            </p>
            {user?.emailVerified ? (
              <p className="mt-1.5 inline-flex items-center gap-1 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-wider text-[#B8FF65]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>Verified Account</span>
              </p>
            ) : null}
          </div>

          <div className="py-1">
            <Link
              to="/dashboard/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-sm px-3 py-2 text-xs font-medium text-[#F5F7F8] transition-colors hover:bg-[#171D23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
            >
              <Settings className="h-3.5 w-3.5 text-[#8A929D]" aria-hidden="true" />
              <span>Account Settings</span>
            </Link>

            <Link
              to="/"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-sm px-3 py-2 text-xs font-medium text-[#F5F7F8] transition-colors hover:bg-[#171D23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
            >
              <Home className="h-3.5 w-3.5 text-[#8A929D]" aria-hidden="true" />
              <span>Public Landing Page</span>
            </Link>
          </div>

          <div className="border-t border-[#232A33] pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              disabled={signingOut}
              className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-xs font-medium text-[#FCA5A5] transition-colors hover:bg-[#F87171]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] disabled:opacity-50"
            >
              {signingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
