import { Link } from 'react-router-dom';
import { Code2 } from 'lucide-react';
import { TradeXLogo } from '@/components/common/TradeXLogo';

const FOOTER_LINKS = [
  { label: 'Home', to: '/#home' },
  { label: 'Features', to: '/#features' },
  { label: 'How It Works', to: '/#how-it-works' },
  { label: 'About', to: '/#why-tradex' },
];

const REPOSITORY_URL = import.meta.env.VITE_GITHUB_URL || 'https://github.com';
const CURRENT_YEAR = new Date().getFullYear();

export function Footer() {
  return (
    <footer className="border-t border-[#232A33] bg-[#0B0E11]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-sm space-y-3">
            <TradeXLogo />
            <p className="text-sm leading-relaxed text-[#8A929D]">
              Educational stock paper-trading simulator built for practicing
              strategies and exploring market mechanics without real financial
              risk.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            {FOOTER_LINKS.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                className="text-sm text-[#8A929D] transition-colors hover:text-[#F5F7F8]"
              >
                {link.label}
              </Link>
            ))}
            <Link
              to="/login"
              className="text-sm text-[#8A929D] transition-colors hover:text-[#F5F7F8]"
            >
              Login
            </Link>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-[#8A929D] transition-colors hover:text-[#B8FF65]"
            >
              <Code2 className="h-4 w-4" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-[#232A33] pt-6 font-[family-name:var(--font-mono)] text-xs text-[#8A929D] sm:flex-row sm:items-center sm:justify-between">
          <p>© {CURRENT_YEAR} TradeX. All rights reserved.</p>
          <p>
            SIMULATED ENVIRONMENT — ILLUSTRATIVE DATA ONLY, NOT INVESTMENT
            ADVICE.
          </p>
        </div>
      </div>
    </footer>
  );
}
