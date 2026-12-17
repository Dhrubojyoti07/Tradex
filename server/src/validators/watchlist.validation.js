import { z } from 'zod';

const SYMBOL_REGEX = /^[A-Za-z0-9]{2,12}$/;

export const addWatchlistBodySchema = z.object({
  symbol: z
    .string()
    .trim()
    .regex(SYMBOL_REGEX, 'Symbol must be 2-12 alphanumeric characters')
    .transform((val) => val.toUpperCase()),
});

export const watchlistSymbolParamSchema = z.object({
  symbol: z
    .string()
    .trim()
    .regex(SYMBOL_REGEX, 'Symbol must be 2-12 alphanumeric characters')
    .transform((val) => val.toUpperCase()),
});
