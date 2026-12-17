import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-[family-name:var(--font-mono)] text-[11px] font-medium uppercase tracking-wider',
  {
    variants: {
      variant: {
        default: 'border-[#232A33] bg-[#171D23] text-[#8A929D]',
        lime: 'border-[#B8FF65]/30 bg-[#B8FF65]/10 text-[#B8FF65]',
        outline: 'border-[#313B47] bg-transparent text-[#F5F7F8]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export function Badge({ className, variant, ...props }) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, className }))}
      {...props}
    />
  );
}
