import { z } from 'zod';
import { CANDLE_INTERVALS } from '../engine/candleAggregator.js';

const SYMBOL_REGEX = /^[A-Za-z0-9]{2,12}$/;

export const SECTOR_VALUES = [
  'Technology',
  'Energy',
  'Financials',
  'Infrastructure',
  'Healthcare',
  'Automotive',
  'Consumer',
];

export const CATEGORY_VALUES = ['SIM_LARGE', 'SIM_MID', 'SIM_GROWTH'];

export const symbolParamSchema = z.object({
  symbol: z
    .string()
    .trim()
    .regex(SYMBOL_REGEX, 'Symbol must be 2-12 alphanumeric characters')
    .transform((val) => val.toUpperCase()),
});

export const listInstrumentsQuerySchema = z.object({
  q: z.string().trim().max(50, 'Search query too long').optional().default(''),
  sector: z.enum(SECTOR_VALUES).optional(),
  category: z.enum(CATEGORY_VALUES).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const batchQuotesQuerySchema = z.object({
  symbols: z
    .string()
    .trim()
    .min(1, 'symbols query parameter is required')
    .transform((raw) =>
      [...new Set(raw.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))],
    )
    .refine((list) => list.length >= 1, 'At least one symbol is required')
    .refine((list) => list.length <= 30, 'Maximum 30 symbols per batch quote request')
    .refine(
      (list) => list.every((s) => SYMBOL_REGEX.test(s)),
      'Every symbol must be 2-12 alphanumeric characters',
    ),
});

export const candlesQuerySchema = z.object({
  interval: z.enum(CANDLE_INTERVALS).default('1m'),
  limit: z.coerce.number().int().min(1).max(500).default(120),
  before: z
    .string()
    .datetime({ offset: true, message: 'before must be a valid ISO-8601 datetime' })
    .optional(),
});
