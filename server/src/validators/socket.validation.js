import { z } from 'zod';

export const SYMBOL_REGEX = /^[A-Za-z0-9]{2,12}$/;
export const MAX_SYMBOLS_PER_REQUEST = 20;

export const subscriptionPayloadSchema = z.object({
  symbols: z
    .array(z.string())
    .min(1, 'At least one symbol is required')
    .max(
      MAX_SYMBOLS_PER_REQUEST,
      `Maximum ${MAX_SYMBOLS_PER_REQUEST} symbols per request`,
    ),
});

/**
 * Validate and normalize requested symbols all-or-nothing, returning structured errors
 * for any invalid format entries without throwing generic stack traces.
 */
export function parseSubscriptionPayload(payload) {
  const parsed = subscriptionPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_PAYLOAD',
      message: 'Subscription payload must contain 1-20 symbol strings',
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        code: 'INVALID_PAYLOAD',
        message: issue.message,
      })),
    };
  }

  const normalizedSymbols = [];
  const seen = new Set();
  const formatErrors = [];

  for (const raw of parsed.data.symbols) {
    const trimmed = String(raw).trim().toUpperCase();
    if (!SYMBOL_REGEX.test(trimmed)) {
      formatErrors.push({
        symbol: trimmed || String(raw),
        code: 'INVALID_SYMBOL_FORMAT',
        message: 'Symbol must be 2-12 alphanumeric characters',
      });
      continue;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      normalizedSymbols.push(trimmed);
    }
  }

  if (formatErrors.length > 0) {
    return {
      ok: false,
      code: 'SUBSCRIPTION_REJECTED',
      message: 'One or more symbols are invalid',
      errors: formatErrors,
    };
  }

  return {
    ok: true,
    symbols: normalizedSymbols,
  };
}
