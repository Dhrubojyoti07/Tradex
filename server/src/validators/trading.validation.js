import { z } from 'zod';
import { ORDER_STATUS } from '../utils/orderStateMachine.js';
import { LEDGER_ENTRY_TYPES } from '../models/ledgerEntry.model.js';
import { DEFAULT_MAX_ORDER_QUANTITY } from '../utils/money.utils.js';

export const createOrderSchema = z
  .object({
    symbol: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,12}$/, 'Invalid symbol format'),
    side: z.enum(['BUY', 'SELL']),
    type: z.enum(['MARKET', 'LIMIT']),
    timeInForce: z.enum(['IOC', 'GTC']).optional(),
    quantity: z
      .number()
      .int('Quantity must be a whole number of shares')
      .positive('Quantity must be greater than zero')
      .max(
        DEFAULT_MAX_ORDER_QUANTITY,
        `Quantity cannot exceed ${DEFAULT_MAX_ORDER_QUANTITY}`,
      ),
    limitPriceMinor: z
      .number()
      .int('limitPriceMinor must be an integer in paise')
      .positive('limitPriceMinor must be positive')
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.type === 'MARKET') {
      if (data.limitPriceMinor !== undefined && data.limitPriceMinor !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['limitPriceMinor'],
          message: 'Market orders must not specify limitPriceMinor',
        });
      }
      if (data.timeInForce && data.timeInForce !== 'IOC') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['timeInForce'],
          message: 'Market orders only support IOC timeInForce',
        });
      }
    } else if (data.type === 'LIMIT') {
      if (!data.limitPriceMinor || data.limitPriceMinor <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['limitPriceMinor'],
          message: 'Limit orders require a positive integer limitPriceMinor',
        });
      }
      if (data.timeInForce && data.timeInForce !== 'GTC') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['timeInForce'],
          message: 'Limit orders only support GTC timeInForce',
        });
      }
    }
  });

export const orderIdParamSchema = z.object({
  orderId: z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'Invalid orderId'),
});

export const listOrdersQuerySchema = z.object({
  status: z.enum(Object.values(ORDER_STATUS)).optional(),
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,12}$/)
    .optional(),
  side: z.enum(['BUY', 'SELL']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const listTradesQuerySchema = z.object({
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,12}$/)
    .optional(),
  side: z.enum(['BUY', 'SELL']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const listLedgerQuerySchema = z.object({
  type: z.enum(LEDGER_ENTRY_TYPES).optional(),
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,12}$/)
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
