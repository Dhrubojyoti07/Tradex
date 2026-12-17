import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '@/components/common/Navbar';
import { Footer } from '@/components/common/Footer';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useUiStore } from '@/stores/useUiStore';

export function PublicLayout() {
  const { pathname } = useLocation();
  const introComplete = useUiStore((state) => state.introComplete);
  const prefersReducedMotion = useReducedMotion();

  const introBlocking =
    pathname === '/' && !introComplete && !prefersReducedMotion;

  return (
    <div
      inert={introBlocking ? true : undefined}
      aria-hidden={introBlocking || undefined}
      className="flex min-h-screen flex-col bg-[#0B0E11] text-[#F5F7F8]"
    >
      <Navbar />
      <main id="main-content" className="flex-1 outline-none">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
