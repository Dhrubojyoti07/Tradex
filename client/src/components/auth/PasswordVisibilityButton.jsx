import { Eye, EyeOff } from 'lucide-react';

export function PasswordVisibilityButton({ visible, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? 'Hide password' : 'Show password'}
      aria-pressed={visible}
      className="absolute inset-y-1.5 right-1.5 inline-flex w-8 items-center justify-center rounded-sm text-[#8A929D] transition-colors hover:bg-[#1D242C] hover:text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
    >
      {visible ? (
        <EyeOff className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Eye className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
