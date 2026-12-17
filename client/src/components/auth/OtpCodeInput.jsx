import { useRef } from 'react';
import { cn } from '@/lib/utils';

const OTP_LENGTH = 6;
const SLOT_INDICES = [0, 1, 2, 3, 4, 5];

export function OtpCodeInput({
  value = '',
  onChange,
  onBlur,
  hasError = false,
  disabled = false,
  describedBy,
}) {
  const inputRefs = useRef([]);
  const digits = SLOT_INDICES.map((index) => value[index] || '');

  function updateCode(nextDigits) {
    const joined = nextDigits.join('').replace(/\D/g, '').slice(0, OTP_LENGTH);
    onChange(joined);
  }

  function focusSlot(index) {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  }

  function handleSlotChange(index, rawValue) {
    const cleaned = rawValue.replace(/\D/g, '');

    if (cleaned.length > 1) {
      const next = [...digits];
      for (let offset = 0; offset < cleaned.length && index + offset < OTP_LENGTH; offset += 1) {
        next[index + offset] = cleaned[offset];
      }
      updateCode(next);
      focusSlot(Math.min(index + cleaned.length, OTP_LENGTH - 1));
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    updateCode(next);

    if (cleaned && index < OTP_LENGTH - 1) {
      focusSlot(index + 1);
    }
  }

  function handleKeyDown(index, event) {
    if (event.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        updateCode(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        updateCode(next);
        focusSlot(index - 1);
      }
      event.preventDefault();
      return;
    }

    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      focusSlot(index - 1);
      return;
    }

    if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault();
      focusSlot(index + 1);
    }
  }

  function handlePaste(event) {
    const pasted = event.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH);
    if (!pasted) {
      return;
    }
    event.preventDefault();
    const next = SLOT_INDICES.map((i) => pasted[i] || '');
    updateCode(next);
    focusSlot(Math.min(pasted.length, OTP_LENGTH - 1));
  }

  return (
    <div
      role="group"
      aria-label="6-digit verification code"
      aria-describedby={describedBy}
      className="grid grid-cols-6 gap-2 sm:gap-2.5"
    >
      {SLOT_INDICES.map((slotIndex) => (
        <input
          key={slotIndex}
          ref={(el) => {
            inputRefs.current[slotIndex] = el;
          }}
          id={slotIndex === 0 ? 'verify-otp' : undefined}
          type="text"
          inputMode="numeric"
          autoComplete={slotIndex === 0 ? 'one-time-code' : 'off'}
          maxLength={OTP_LENGTH}
          value={digits[slotIndex]}
          disabled={disabled}
          aria-label={`Digit ${slotIndex + 1} of ${OTP_LENGTH}`}
          aria-invalid={hasError ? 'true' : 'false'}
          onChange={(e) => handleSlotChange(slotIndex, e.target.value)}
          onKeyDown={(e) => handleKeyDown(slotIndex, e)}
          onPaste={handlePaste}
          onBlur={slotIndex === OTP_LENGTH - 1 ? onBlur : undefined}
          className={cn(
            'font-mono-num h-12 w-full rounded-md border bg-[#171D23] text-center text-lg font-semibold text-[#F5F7F8] transition-colors duration-150 focus-visible:border-[#B8FF65] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]/25 disabled:cursor-not-allowed disabled:opacity-50',
            hasError
              ? 'border-[#F87171]/70 focus-visible:ring-[#F87171]/25'
              : digits[slotIndex]
                ? 'border-[#313B47]'
                : 'border-[#232A33]',
          )}
        />
      ))}
    </div>
  );
}
