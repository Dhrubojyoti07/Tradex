import { cn } from '@/lib/utils';

export function TradeXLogo({ className }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23]">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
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
      <span className="font-[family-name:var(--font-heading)] text-lg font-bold tracking-tight text-[#F5F7F8]">
        Trade<span className="text-[#B8FF65]">X</span>
      </span>
    </span>
  );
}
