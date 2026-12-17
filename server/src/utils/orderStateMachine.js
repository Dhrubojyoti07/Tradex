import { AppError } from './appError.js';

export const ORDER_STATUS = Object.freeze({
  PENDING: 'PENDING',
  OPEN: 'OPEN',
  PARTIALLY_FILLED: 'PARTIALLY_FILLED',
  FILLED: 'FILLED',
  CANCELLED: 'CANCELLED',
  REJECTED: 'REJECTED',
});

export const TERMINAL_ORDER_STATUSES = new Set([
  ORDER_STATUS.FILLED,
  ORDER_STATUS.CANCELLED,
  ORDER_STATUS.REJECTED,
]);

export const ALLOWED_ORDER_TRANSITIONS = new Map([
  [ORDER_STATUS.PENDING, new Set([ORDER_STATUS.OPEN, ORDER_STATUS.REJECTED])],
  [
    ORDER_STATUS.OPEN,
    new Set([
      ORDER_STATUS.PARTIALLY_FILLED,
      ORDER_STATUS.FILLED,
      ORDER_STATUS.CANCELLED,
    ]),
  ],
  [
    ORDER_STATUS.PARTIALLY_FILLED,
    new Set([
      ORDER_STATUS.PARTIALLY_FILLED,
      ORDER_STATUS.FILLED,
      ORDER_STATUS.CANCELLED,
    ]),
  ],
  [ORDER_STATUS.FILLED, new Set()],
  [ORDER_STATUS.CANCELLED, new Set()],
  [ORDER_STATUS.REJECTED, new Set()],
]);

export function assertValidOrderTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_ORDER_TRANSITIONS.get(fromStatus);
  if (!allowed || !allowed.has(toStatus)) {
    throw new AppError(
      `Illegal order status transition from ${fromStatus} to ${toStatus}`,
      409,
    );
  }
}

export function isTerminalOrderStatus(status) {
  return TERMINAL_ORDER_STATUSES.has(status);
}
