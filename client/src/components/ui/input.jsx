import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export const Input = forwardRef(function Input(
  { className, type = 'text', ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      type={type}
      data-slot="input"
      className={cn(
        'flex h-11 w-full rounded-md border border-[#232A33] bg-[#171D23] px-3.5 py-2 text-sm text-[#F5F7F8] placeholder:text-[#8A929D]/65 transition-colors duration-150 focus-visible:border-[#B8FF65] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]/25 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-[#F87171]/70 aria-[invalid=true]:focus-visible:ring-[#F87171]/25',
        className,
      )}
      {...props}
    />
  );
});
