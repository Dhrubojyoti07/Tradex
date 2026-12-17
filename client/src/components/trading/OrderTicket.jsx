import { useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Loader2 } from 'lucide-react';
import { VirtualTradingBadge } from '@/components/trading/VirtualTradingBadge';
import { OrderStatusBadge } from '@/components/trading/OrderStatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  usePlaceOrderMutation,
  usePortfolioQuery,
} from '@/hooks/useTradingQueries';
import {
  formatMinorInr,
  inputRupeesToMinor,
  minorToInputRupees,
} from '@/lib/formatMoney';
import { getAuthErrorMessage } from '@/services/authService';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';

function generateClientIdemKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

export function OrderTicket({ instrument }) {
  const symbol = instrument?.symbol || '';
  const liveEntry = useMarketStreamStore((state) =>
    symbol ? state.symbolsByTicker[symbol] : null,
  );
  const marketLiveStatus = useMarketStreamStore((state) => state.marketStatus);
  const activeQuote = liveEntry?.quote || instrument;

  const portfolioQuery = usePortfolioQuery();
  const placeOrderMutation = usePlaceOrderMutation();

  const [side, setSide] = useState('BUY');
  const [orderType, setOrderType] = useState('MARKET');
  const [quantityInput, setQuantityInput] = useState('1');
  const [limitPriceInput, setLimitPriceInput] = useState(() =>
    minorToInputRupees(instrument?.priceMinor ?? instrument?.currentPriceMinor),
  );
  const [formError, setFormError] = useState(null);
  const [lastSubmittedResult, setLastSubmittedResult] = useState(null);

  const idempotencyKeyRef = useRef(generateClientIdemKey());

  // Regenerate idempotency key whenever the draft parameters change cleanly
  const regenerateIdemKey = () => {
    idempotencyKeyRef.current = generateClientIdemKey();
  };

  const holdingForSymbol = useMemo(() => {
    const holdings = portfolioQuery.data?.holdings || [];
    return holdings.find((h) => h.symbol === symbol) || null;
  }, [portfolioQuery.data, symbol]);

  const availableCashMinor = portfolioQuery.data?.account?.availableCashMinor ?? null;
  const availableShares = holdingForSymbol?.availableQuantity ?? 0;

  const parsedQty = useMemo(() => {
    const n = Number(quantityInput);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }, [quantityInput]);

  const tickSizeMinor = activeQuote?.tickSizeMinor || 5;
  const refPriceMinor =
    activeQuote?.priceMinor ?? activeQuote?.currentPriceMinor ?? 0;

  const effectiveLimitMinor = useMemo(() => {
    if (orderType !== 'LIMIT') {
      return null;
    }
    return inputRupeesToMinor(limitPriceInput);
  }, [limitPriceInput, orderType]);

  // Client-side UI estimate only; backend always computes and enforces authoritative ledger math
  const estimate = useMemo(() => {
    if (!parsedQty || !refPriceMinor) {
      return null;
    }
    const basePriceMinor =
      orderType === 'LIMIT' ? effectiveLimitMinor : refPriceMinor;
    if (!basePriceMinor) {
      return null;
    }
    const grossMinor = basePriceMinor * parsedQty;
    const estFeeMinor = Math.round((grossMinor * 10) / 10000);
    const estReserveMinor =
      orderType === 'MARKET' && side === 'BUY'
        ? Math.ceil(basePriceMinor * 1.02) * parsedQty +
          Math.round((Math.ceil(basePriceMinor * 1.02) * parsedQty * 10) / 10000)
        : grossMinor + estFeeMinor;

    return {
      grossMinor,
      estFeeMinor,
      estReserveMinor,
    };
  }, [effectiveLimitMinor, orderType, parsedQty, refPriceMinor, side]);

  const marketStatusText = marketLiveStatus?.status || portfolioQuery.data?.marketStatus || 'OPEN';
  const isMarketPaused = marketStatusText === 'PAUSED';

  const handleSelectOrderType = (nextType) => {
    setOrderType(nextType);
    setFormError(null);
    if (nextType === 'LIMIT' && !limitPriceInput && refPriceMinor > 0) {
      setLimitPriceInput(minorToInputRupees(refPriceMinor));
    }
    regenerateIdemKey();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    setLastSubmittedResult(null);

    if (!symbol) {
      setFormError('Select a simulated instrument first.');
      return;
    }
    if (!parsedQty) {
      setFormError('Enter a valid whole number quantity greater than 0.');
      return;
    }
    if (orderType === 'LIMIT') {
      if (!effectiveLimitMinor) {
        setFormError('Enter a valid limit price in ₹ (up to 2 decimal places).');
        return;
      }
      if (effectiveLimitMinor % tickSizeMinor !== 0) {
        setFormError(
          `Limit price must align to ₹${(tickSizeMinor / 100).toFixed(2)} tick increments.`,
        );
        return;
      }
    }

    const payload = {
      symbol,
      side,
      type: orderType,
      timeInForce: orderType === 'MARKET' ? 'IOC' : 'GTC',
      quantity: parsedQty,
      ...(orderType === 'LIMIT' ? { limitPriceMinor: effectiveLimitMinor } : {}),
    };

    try {
      const response = await placeOrderMutation.mutateAsync({
        payload,
        idempotencyKey: idempotencyKeyRef.current,
      });
      setLastSubmittedResult(response);
      regenerateIdemKey();
    } catch (error) {
      setFormError(
        getAuthErrorMessage(error, 'Unable to submit simulated order.'),
      );
    }
  };

  if (!instrument) {
    return null;
  }

  return (
    <section
      aria-label="Simulated order ticket"
      className="flex flex-col justify-between rounded-md border border-[#232A33] bg-[#11161C] p-4 sm:p-5"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232A33] pb-3">
          <div>
            <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
              Order Ticket
            </p>
            <h3 className="font-[family-name:var(--font-heading)] text-base font-semibold text-[#F5F7F8]">
              Trade {symbol}
            </h3>
          </div>
          <VirtualTradingBadge compact />
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-md border border-[#232A33] bg-[#0B0E11] p-1">
          <button
            type="button"
            onClick={() => {
              setSide('BUY');
              setFormError(null);
              regenerateIdemKey();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] ${
              side === 'BUY'
                ? 'bg-[#B8FF65] text-[#0B0E11]'
                : 'text-[#8A929D] hover:text-[#F5F7F8]'
            }`}
          >
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            BUY
          </button>
          <button
            type="button"
            onClick={() => {
              setSide('SELL');
              setFormError(null);
              regenerateIdemKey();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] ${
              side === 'SELL'
                ? 'bg-[#EF4444] text-white'
                : 'text-[#8A929D] hover:text-[#F5F7F8]'
            }`}
          >
            <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            SELL
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleSelectOrderType('MARKET')}
            className={`rounded-sm border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] ${
              orderType === 'MARKET'
                ? 'border-[#B8FF65]/50 bg-[#171D23] text-[#B8FF65]'
                : 'border-[#232A33] bg-[#0B0E11] text-[#8A929D] hover:text-[#F5F7F8]'
            }`}
          >
            MARKET (IOC)
          </button>
          <button
            type="button"
            onClick={() => handleSelectOrderType('LIMIT')}
            className={`rounded-sm border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] ${
              orderType === 'LIMIT'
                ? 'border-[#B8FF65]/50 bg-[#171D23] text-[#B8FF65]'
                : 'border-[#232A33] bg-[#0B0E11] text-[#8A929D] hover:text-[#F5F7F8]'
            }`}
          >
            LIMIT (GTC)
          </button>
        </div>

        <div className="flex items-center justify-between rounded-sm border border-[#232A33] bg-[#0B0E11] px-3 py-2 text-xs">
          <span className="text-[#8A929D]">
            {side === 'BUY' ? 'Available Virtual Cash' : `Available ${symbol} Qty`}
          </span>
          <span className="font-mono-num font-medium text-[#F5F7F8]">
            {side === 'BUY'
              ? availableCashMinor !== null
                ? formatMinorInr(availableCashMinor)
                : 'Loading...'
              : `${availableShares} shares`}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="order-ticket-qty"
                className="text-xs font-medium text-[#F5F7F8]"
              >
                Quantity (Shares)
              </label>
              <div className="flex gap-1">
                {[1, 5, 10, 25].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setQuantityInput(String(preset));
                      setFormError(null);
                      regenerateIdemKey();
                    }}
                    className="rounded-sm border border-[#232A33] bg-[#171D23] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D] hover:text-[#F5F7F8]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <Input
              id="order-ticket-qty"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={quantityInput}
              onChange={(e) => {
                setQuantityInput(e.target.value);
                setFormError(null);
                regenerateIdemKey();
              }}
              placeholder="Enter quantity"
            />
          </div>

          {orderType === 'LIMIT' ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="order-ticket-limit"
                  className="text-xs font-medium text-[#F5F7F8]"
                >
                  Limit Price (₹ • Tick ₹{(tickSizeMinor / 100).toFixed(2)})
                </label>
                {refPriceMinor > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLimitPriceInput(minorToInputRupees(refPriceMinor));
                      setFormError(null);
                      regenerateIdemKey();
                    }}
                    className="font-[family-name:var(--font-mono)] text-[10px] text-[#B8FF65] hover:underline"
                  >
                    Use Sim Spot ({formatMinorInr(refPriceMinor)})
                  </button>
                ) : null}
              </div>
              <Input
                id="order-ticket-limit"
                type="number"
                min={(tickSizeMinor / 100).toFixed(2)}
                step={(tickSizeMinor / 100).toFixed(2)}
                inputMode="decimal"
                value={limitPriceInput}
                onChange={(e) => {
                  setLimitPriceInput(e.target.value);
                  setFormError(null);
                  regenerateIdemKey();
                }}
                placeholder="0.00"
              />
            </div>
          ) : (
            <div className="rounded-sm border border-[#232A33] bg-[#0B0E11] px-3 py-2 text-xs text-[#8A929D]">
              Executes immediately against available book/simulated liquidity (IOC). Unfilled remainder cancels safely.
            </div>
          )}

          {estimate ? (
            <div className="space-y-1.5 rounded-sm border border-[#232A33] bg-[#0B0E11] p-3 text-xs">
              <div className="flex items-center justify-between text-[#8A929D]">
                <span>Est. Notional</span>
                <span className="font-mono-num text-[#F5F7F8]">
                  {formatMinorInr(estimate.grossMinor)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#8A929D]">
                <span>Est. Sim Fee (0.10%)</span>
                <span className="font-mono-num text-[#F5F7F8]">
                  {formatMinorInr(estimate.estFeeMinor)}
                </span>
              </div>
              {side === 'BUY' ? (
                <div className="flex items-center justify-between border-t border-[#232A33] pt-1.5 text-[#F5F7F8]">
                  <span>
                    {orderType === 'MARKET'
                      ? 'Est. Max Reserve (2% collar)'
                      : 'Est. Cash Reserve'}
                  </span>
                  <span className="font-mono-num font-semibold text-[#B8FF65]">
                    {formatMinorInr(estimate.estReserveMinor)}
                  </span>
                </div>
              ) : null}
              <p className="text-[10px] text-[#8A929D]">
                Estimate only • Final execution & settlement are server authoritative.
              </p>
            </div>
          ) : null}

          {isMarketPaused ? (
            <p role="alert" className="text-xs text-[#FBBF24]">
              Simulated market is currently paused. New orders are disabled until trading resumes.
            </p>
          ) : null}

          {formError ? (
            <p
              role="alert"
              className="rounded-sm border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]"
            >
              {formError}
            </p>
          ) : null}

          {lastSubmittedResult?.order ? (
            <div
              role="status"
              className="space-y-1.5 rounded-sm border border-[#B8FF65]/35 bg-[#B8FF65]/10 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#F5F7F8]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#B8FF65]" aria-hidden="true" />
                  Order Submitted
                </span>
                <OrderStatusBadge status={lastSubmittedResult.order.status} />
              </div>
              <p className="font-mono-num text-[11px] text-[#8A929D]">
                Filled: {lastSubmittedResult.order.filledQuantity}/{lastSubmittedResult.order.quantity} shares
                {lastSubmittedResult.order.averageExecutionPriceMinor > 0
                  ? ` • Avg ${formatMinorInr(lastSubmittedResult.order.averageExecutionPriceMinor)}`
                  : ''}
                {lastSubmittedResult.order.cancelledQuantity > 0
                  ? ` • Cancelled: ${lastSubmittedResult.order.cancelledQuantity}`
                  : ''}
              </p>
            </div>
          ) : null}

          <Button
            type="submit"
            disabled={placeOrderMutation.isPending || isMarketPaused}
            className="w-full"
            variant={side === 'BUY' ? 'primary' : 'danger'}
          >
            {placeOrderMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Submitting Simulated Order...</span>
              </>
            ) : (
              <span>
                Submit Simulated {side} {orderType}
              </span>
            )}
          </Button>
        </form>
      </div>
    </section>
  );
}
