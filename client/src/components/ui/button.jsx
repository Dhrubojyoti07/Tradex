import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0E11] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-[#B8FF65] text-[#0B0E11] font-semibold hover:bg-[#C6FF82]',
        secondary:
          'border border-[#232A33] bg-[#171D23] text-[#F5F7F8] hover:border-[#313B47] hover:bg-[#1D242C]',
        outline:
          'border border-[#232A33] bg-transparent text-[#F5F7F8] hover:border-[#B8FF65]/50 hover:bg-[#171D23]',
        ghost:
          'text-[#8A929D] hover:bg-[#171D23] hover:text-[#F5F7F8]',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 px-3.5 text-xs',
        lg: 'h-11 px-6 text-sm sm:text-base',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
