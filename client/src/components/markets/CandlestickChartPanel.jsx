import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  TickMarkType,
  createChart,
} from 'lightweight-charts';
import { SimulatedBadge } from '@/components/markets/SimulatedBadge';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { useInstrumentCandlesQuery } from '@/hooks/useMarketQueries';
import { getAuthErrorMessage } from '@/services/authService';
import { CHART_INTERVALS, useMarketUiStore } from '@/stores/useMarketUiStore';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';
import { cn } from '@/lib/utils';

function getChartHeight() {
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    return 250;
  }
  return 360;
}

function toUtcSeconds(isoOrDate) {
  const ms =
    isoOrDate instanceof Date
      ? isoOrDate.getTime()
      : Date.parse(String(isoOrDate));
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function formatCrosshairLocalTime(time) {
  if (typeof time !== 'number' || !Number.isFinite(time)) {
    return '';
  }
  return new Date(time * 1000).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatAxisLocalTickMark(time, tickMarkType, locale = 'en-IN') {
  if (typeof time !== 'number' || !Number.isFinite(time)) {
    return '';
  }
  const date = new Date(time * 1000);
  const resolvedLocale = locale || 'en-IN';
  switch (tickMarkType) {
    case TickMarkType.Year:
      return date.toLocaleDateString(resolvedLocale, { year: 'numeric' });
    case TickMarkType.Month:
      return date.toLocaleDateString(resolvedLocale, {
        month: 'short',
        year: '2-digit',
      });
    case TickMarkType.DayOfMonth:
      return date.toLocaleDateString(resolvedLocale, {
        day: '2-digit',
        month: 'short',
      });
    case TickMarkType.TimeWithSeconds:
      return date.toLocaleTimeString(resolvedLocale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
    default:
      return date.toLocaleTimeString(resolvedLocale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
  }
}

function mapCandlesToChartData(rawCandles = []) {
  const byTime = new Map();

  for (const c of rawCandles) {
    const time = toUtcSeconds(c.timestamp);
    if (time === null) continue;
    byTime.set(time, {
      time,
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume || 0),
    });
  }

  const sorted = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  const candleBars = [];
  const volumeBars = [];

  for (const bar of sorted) {
    const isUp = bar.close >= bar.open;
    candleBars.push({
      time: bar.time,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    });
    volumeBars.push({
      time: bar.time,
      value: bar.volume,
      color: isUp ? 'rgba(184, 255, 101, 0.28)' : 'rgba(248, 113, 113, 0.28)',
    });
  }

  return { candleBars, volumeBars };
}

export function CandlestickChartPanel({ symbol }) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const candleSeriesRef = useRef(null);
  const volumeSeriesRef = useRef(null);
  const lastAppliedTimeRef = useRef(0);
  const activeKeyRef = useRef('');

  const selectedInterval = useMarketUiStore((state) => state.selectedInterval);
  const setSelectedInterval = useMarketUiStore(
    (state) => state.setSelectedInterval,
  );

  const candlesQuery = useInstrumentCandlesQuery(symbol, selectedInterval, 120);

  const liveFormingCandle = useMarketStreamStore(
    (state) => state.symbolsByTicker[symbol]?.formingCandles?.[selectedInterval],
  );
  const liveFinalCandle = useMarketStreamStore(
    (state) =>
      state.symbolsByTicker[symbol]?.finalizedCandles?.[selectedInterval],
  );
  const connectionState = useMarketStreamStore((state) => state.connectionState);
  const isSubscribed = useMarketStreamStore((state) =>
    state.serverSubscribedSymbols.includes(symbol),
  );

  const isLiveFeed = connectionState === 'connected' && isSubscribed;

  // Create chart instance once per panel mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }

    const initialWidth = container.clientWidth || 600;
    const chart = createChart(container, {
      width: initialWidth,
      height: getChartHeight(),
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      layout: {
        background: { type: ColorType.Solid, color: '#0B0E11' },
        textColor: '#8A929D',
        fontFamily: 'IBM Plex Mono, ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#171D23' },
        horzLines: { color: '#171D23' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#313B47', labelBackgroundColor: '#171D23' },
        horzLine: { color: '#313B47', labelBackgroundColor: '#171D23' },
      },
      rightPriceScale: {
        borderColor: '#232A33',
      },
      localization: {
        locale: 'en-IN',
        timeFormatter: formatCrosshairLocalTime,
      },
      timeScale: {
        borderColor: '#232A33',
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: formatAxisLocalTickMark,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#B8FF65',
      downColor: '#F87171',
      borderVisible: false,
      wickUpColor: '#B8FF65',
      wickDownColor: '#F87171',
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextWidth = Math.floor(entry.contentRect.width);
        if (nextWidth > 0 && chartRef.current) {
          chartRef.current.applyOptions({
            width: nextWidth,
            height: getChartHeight(),
          });
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      lastAppliedTimeRef.current = 0;
      activeKeyRef.current = '';
    };
  }, []);

  // Load REST historical data whenever symbol or interval query settles
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const chart = chartRef.current;
    const container = containerRef.current;
    if (!candleSeries || !volumeSeries || !chart || !candlesQuery.data?.candles) {
      return;
    }

    const latestStreamEntry =
      useMarketStreamStore.getState().symbolsByTicker[symbol];
    const baseList = [...candlesQuery.data.candles];
    const latestFinal = latestStreamEntry?.finalizedCandles?.[selectedInterval];
    const latestForming = latestStreamEntry?.formingCandles?.[selectedInterval];
    if (latestFinal) baseList.push(latestFinal);
    if (latestForming) baseList.push(latestForming);

    const { candleBars, volumeBars } = mapCandlesToChartData(baseList);
    if (container && container.clientWidth > 0) {
      chart.applyOptions({
        width: container.clientWidth,
        height: getChartHeight(),
      });
    }
    candleSeries.setData(candleBars);
    volumeSeries.setData(volumeBars);

    lastAppliedTimeRef.current =
      candleBars.length > 0 ? candleBars[candleBars.length - 1].time : 0;
    activeKeyRef.current = `${symbol}:${selectedInterval}`;
    chart.timeScale().fitContent();
  }, [candlesQuery.data, symbol, selectedInterval]);

  // Apply incremental live candle updates cleanly without recreating the chart
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    if (
      !candleSeries ||
      !volumeSeries ||
      activeKeyRef.current !== `${symbol}:${selectedInterval}`
    ) {
      return;
    }

    const updates = [];
    if (liveFinalCandle) updates.push(liveFinalCandle);
    if (liveFormingCandle) updates.push(liveFormingCandle);

    updates.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    for (const bar of updates) {
      const time = toUtcSeconds(bar.timestamp);
      if (time === null || time < lastAppliedTimeRef.current) {
        continue;
      }
      const open = Number(bar.open);
      const close = Number(bar.close);
      const isUp = close >= open;

      candleSeries.update({
        time,
        open,
        high: Number(bar.high),
        low: Number(bar.low),
        close,
      });
      volumeSeries.update({
        time,
        value: Number(bar.volume || 0),
        color: isUp ? 'rgba(184, 255, 101, 0.28)' : 'rgba(248, 113, 113, 0.28)',
      });
      lastAppliedTimeRef.current = time;
    }
  }, [liveFinalCandle, liveFormingCandle, selectedInterval, symbol]);

  const hasCandles = (candlesQuery.data?.candles?.length ?? 0) > 0;

  return (
    <div className="rounded-md border border-[#232A33] bg-[#11161C] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-[family-name:var(--font-heading)] text-sm font-semibold text-[#F5F7F8]">
            {symbol} Simulated Price Chart
          </h3>
          <SimulatedBadge live={isLiveFeed} snapshotOnly={!isLiveFeed} />
        </div>

        <div
          role="group"
          aria-label="Chart timeframe"
          className="inline-flex rounded-md border border-[#232A33] bg-[#0B0E11] p-0.5"
        >
          {CHART_INTERVALS.map((interval) => (
            <button
              key={interval}
              type="button"
              onClick={() => setSelectedInterval(interval)}
              aria-pressed={selectedInterval === interval}
              className={cn(
                'rounded-sm px-2.5 py-1 font-[family-name:var(--font-mono)] text-[11px] uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]',
                selectedInterval === interval
                  ? 'bg-[#B8FF65] font-semibold text-[#0B0E11]'
                  : 'text-[#8A929D] hover:text-[#F5F7F8]',
              )}
            >
              {interval}
            </button>
          ))}
        </div>
      </div>

      {candlesQuery.isError ? (
        <DashboardErrorState
          message={getAuthErrorMessage(
            candlesQuery.error,
            'Unable to load simulated historical candles.',
          )}
          onRetry={() => candlesQuery.refetch()}
        />
      ) : null}

      {candlesQuery.isLoading ? (
        <div className="py-6">
          <DashboardLoadingState rows={4} />
        </div>
      ) : null}

      {!candlesQuery.isLoading && !candlesQuery.isError && !hasCandles ? (
        <DashboardEmptyState
          statusTag="No Candles"
          title="No historical candles recorded"
          description="Simulated bars for this instrument and interval are not available yet."
        />
      ) : null}

      <div
        ref={containerRef}
        aria-label={`${symbol} ${selectedInterval} simulated candlestick chart`}
        className={cn(
          'w-full overflow-hidden rounded-sm border border-[#232A33]',
          candlesQuery.isLoading || candlesQuery.isError || !hasCandles
            ? 'hidden'
            : 'block',
        )}
      />
    </div>
  );
}
