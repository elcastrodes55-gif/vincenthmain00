"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  createChart,
  createSeriesMarkers,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LineData,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Maximize2 } from "lucide-react";
import { ChartOverlayPrimitive } from "./chartOverlayPrimitive";
import type {
  AnalysisResult,
  Candle,
  OverlayVisibility,
  Timeframe,
} from "@/lib/types";

interface CandlestickChartProps {
  candles: Candle[];
  latestBar: Candle | null;
  analysis: AnalysisResult | null;
  timeframe: Timeframe;
  visibility: OverlayVisibility;
  focusedZoneId: string | null;
  isLoading: boolean;
  singleTpOnly?: boolean;
  recommendedSlPlus?: number | null;
}

interface HoverOhlc {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

function formatWibTime(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export default function CandlestickChart({
  candles,
  latestBar,
  analysis,
  timeframe,
  visibility,
  focusedZoneId,
  isLoading,
  singleTpOnly = false,
  recommendedSlPlus = null,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick", Time> | null>(null);
  const ema21Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const ema50Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const ema200Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const overlayRef = useRef<ChartOverlayPrimitive | null>(null);
  const lastCandleTimeRef = useRef<number>(0);
  const knownTimesRef = useRef<Set<number>>(new Set());

  const [hoverOhlc, setHoverOhlc] = useState<HoverOhlc | null>(null);

  // Initialize Lightweight Charts v5 once on mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#09090B" },
        textColor: "#A1A1AA",
        fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(39, 39, 42, 0.55)" },
        horzLines: { color: "rgba(39, 39, 42, 0.55)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(161, 161, 170, 0.35)",
          width: 1,
          style: 2,
          labelBackgroundColor: "#27272A",
        },
        horzLine: {
          color: "rgba(161, 161, 170, 0.35)",
          width: 1,
          style: 2,
          labelBackgroundColor: "#27272A",
        },
      },
      rightPriceScale: {
        borderColor: "#27272A",
        scaleMargins: { top: 0.1, bottom: 0.1 },
        autoScale: true,
      },
      timeScale: {
        borderColor: "#27272A",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 24,
        barSpacing: 8,
        minBarSpacing: 3,
      },
      localization: {
        priceFormatter: (p: number) => p.toFixed(2),
        timeFormatter: (t: Time) =>
          typeof t === "number" ? `${formatWibTime(t)} WIB` : String(t),
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#00C087",
      downColor: "#F6465D",
      borderUpColor: "#00C087",
      borderDownColor: "#F6465D",
      wickUpColor: "#00C087",
      wickDownColor: "#F6465D",
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });

    const ema21 = chart.addSeries(LineSeries, {
      color: "rgba(240, 185, 11, 0.85)",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const ema50 = chart.addSeries(LineSeries, {
      color: "rgba(41, 98, 255, 0.8)",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const ema200 = chart.addSeries(LineSeries, {
      color: "rgba(113, 113, 122, 0.55)",
      lineWidth: 1,
      lineStyle: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const overlay = new ChartOverlayPrimitive();
    candleSeries.attachPrimitive(overlay);

    const markers = createSeriesMarkers(candleSeries, []);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== "number") {
        setHoverOhlc(null);
        return;
      }
      const d = param.seriesData.get(candleSeries) as CandlestickData<Time> | undefined;
      if (d && typeof d.open === "number") {
        setHoverOhlc({
          time: param.time,
          open: d.open,
          high: d.high,
          low: d.low,
          close: d.close,
        });
      } else {
        setHoverOhlc(null);
      }
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    ema21Ref.current = ema21;
    ema50Ref.current = ema50;
    ema200Ref.current = ema200;
    markersRef.current = markers;
    overlayRef.current = overlay;

    return () => {
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      ema21Ref.current = null;
      ema50Ref.current = null;
      ema200Ref.current = null;
      markersRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  // Load full candle series whenever dataset changes (e.g., timeframe switch or refresh)
  useEffect(() => {
    const series = candleSeriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || candles.length === 0) return;

    const data: CandlestickData<Time>[] = candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    series.setData(data);
    lastCandleTimeRef.current = candles[candles.length - 1].time;
    knownTimesRef.current = new Set(candles.map((c) => c.time));

    // Show optimal last ~110 bars with clean right whitespace for Entry/SL/TP labels
    const visibleBars = Math.min(110, candles.length);
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, candles.length - visibleBars),
      to: candles.length + 24,
    });
  }, [candles, timeframe]);

  // Real-time incremental candlestick update (zero full-redraw!)
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series || !latestBar || lastCandleTimeRef.current === 0) return;
    if (latestBar.time < lastCandleTimeRef.current) return;

    try {
      series.update({
        time: latestBar.time as UTCTimestamp,
        open: latestBar.open,
        high: latestBar.high,
        low: latestBar.low,
        close: latestBar.close,
      });
      knownTimesRef.current.add(latestBar.time);
      if (latestBar.time > lastCandleTimeRef.current) {
        lastCandleTimeRef.current = latestBar.time;
      }
    } catch {
      // Guard against occasional out-of-order bar during timeframe transitions
    }
  }, [latestBar]);

  // Sync EMA overlays, Signal Markers, and Custom S/R + TP/SL Canvas Primitive
  useEffect(() => {
    const ema21 = ema21Ref.current;
    const ema50 = ema50Ref.current;
    const ema200 = ema200Ref.current;
    const markers = markersRef.current;
    const overlay = overlayRef.current;
    if (!ema21 || !ema50 || !ema200 || !markers || !overlay) return;

    if (!analysis) {
      ema21.setData([]);
      ema50.setData([]);
      ema200.setData([]);
      markers.setMarkers([]);
      overlay.setData({
        supportZones: [],
        resistanceZones: [],
        tradePlan: null,
        visibility,
        focusedZoneId,
        lastBarTime: null,
      });
      return;
    }

    const toLine = (pts: { time: number; value: number }[]): LineData<Time>[] =>
      pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }));

    if (visibility.emas) {
      ema21.setData(toLine(analysis.emaSeries.ema21));
      ema50.setData(toLine(analysis.emaSeries.ema50));
      ema200.setData(toLine(analysis.emaSeries.ema200));
    } else {
      ema21.setData([]);
      ema50.setData([]);
      ema200.setData([]);
    }

    if (visibility.signals) {
      const validTimes = knownTimesRef.current;
      const sigMarkers: SeriesMarker<Time>[] = analysis.signals
        .filter((s) => validTimes.has(s.time))
        .map((s) => ({
          time: s.time as UTCTimestamp,
          position: s.action === "BUY" ? "belowBar" : "aboveBar",
          color: s.action === "BUY" ? "#10B981" : "#EF4444",
          shape: s.action === "BUY" ? "arrowUp" : "arrowDown",
          text: `${s.action} ${s.setupType === "PULLBACK" ? "PB" : "BOS"}`,
          size: 1.1,
        }));
      markers.setMarkers(sigMarkers);
    } else {
      markers.setMarkers([]);
    }

    const TF_STEP_SEC: Record<Timeframe, number> = {
      "1m": 60,
      "5m": 300,
      "15m": 900,
      "30m": 1800,
      "1H": 3600,
      "4H": 14400,
      "1D": 86400,
    };

    overlay.setData({
      supportZones: analysis.supportZones,
      resistanceZones: analysis.resistanceZones,
      tradePlan: analysis.tradePlan,
      visibility,
      focusedZoneId,
      singleTpOnly,
      recommendedSlPlus,
      barStepSeconds: TF_STEP_SEC[timeframe],
      lastBarTime:
        latestBar?.time ??
        (candles.length > 0 ? candles[candles.length - 1].time : null),
    });
  }, [analysis, candles, latestBar, timeframe, visibility, focusedZoneId, singleTpOnly, recommendedSlPlus]);

  const activeOhlc =
    hoverOhlc ??
    latestBar ??
    (candles.length > 0 ? candles[candles.length - 1] : null);
  const ohlcUp = activeOhlc ? activeOhlc.close >= activeOhlc.open : true;

  const handleResetView = () => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;
    const visibleBars = Math.min(110, candles.length);
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, candles.length - visibleBars),
      to: candles.length + 24,
    });
    chart.priceScale("right").applyOptions({ autoScale: true });
  };

  return (
    <div className="relative flex h-full w-full flex-col bg-[#09090B]">
      {/* Clean top-left OHLC & EMA legend */}
      <div className="pointer-events-none absolute top-2.5 right-[142px] left-3 z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums">
        <span className="font-semibold text-[#FAFAFA]">
          XAU/USD · {timeframe}
        </span>
        {activeOhlc && (
          <div className="flex items-center gap-2 text-[#71717A]">
            <span className="hidden sm:inline">
              O{" "}
              <span className={ohlcUp ? "text-[#00C087]" : "text-[#F6465D]"}>
                {activeOhlc.open.toFixed(2)}
              </span>
            </span>
            <span className="hidden sm:inline">
              H{" "}
              <span className={ohlcUp ? "text-[#00C087]" : "text-[#F6465D]"}>
                {activeOhlc.high.toFixed(2)}
              </span>
            </span>
            <span className="hidden sm:inline">
              L{" "}
              <span className={ohlcUp ? "text-[#00C087]" : "text-[#F6465D]"}>
                {activeOhlc.low.toFixed(2)}
              </span>
            </span>
            <span>
              <span className="hidden sm:inline">C </span>
              <span className={ohlcUp ? "text-[#00C087]" : "text-[#F6465D]"}>
                {activeOhlc.close.toFixed(2)}
              </span>
            </span>
          </div>
        )}
        {visibility.emas && analysis && (
          <div className="hidden items-center gap-2.5 text-[10px] sm:flex">
            {analysis.indicators.ema21 !== null && (
              <span className="text-[#F0B90B]">
                EMA21 {analysis.indicators.ema21.toFixed(2)}
              </span>
            )}
            {analysis.indicators.ema50 !== null && (
              <span className="text-[#2962FF]">
                EMA50 {analysis.indicators.ema50.toFixed(2)}
              </span>
            )}
            {analysis.indicators.ema200 !== null && (
              <span className="text-[#A1A1AA]">
                EMA200 {analysis.indicators.ema200.toFixed(2)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Crisp Reset View button */}
      <button
        type="button"
        onClick={handleResetView}
        title="Reset zoom & skala chart"
        className="absolute top-2 right-[76px] z-10 flex items-center gap-1 rounded border border-[#27272A] bg-[#111114]/95 px-2 py-1 text-[10px] font-medium text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#FAFAFA]"
      >
        <Maximize2 className="h-3 w-3" />
        Reset
      </button>

      {/* Chart Canvas Container */}
      <div
        ref={containerRef}
        data-testid="xauusd-candlestick-chart"
        className="h-full w-full flex-1"
      />

      {isLoading && candles.length === 0 && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#09090B]/92">
          <div className="flex items-center gap-2.5 rounded border border-[#27272A] bg-[#111114] px-4 py-2.5 font-mono text-xs text-[#A1A1AA]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#2962FF]" />
            Memuat data spot XAU/USD...
          </div>
        </div>
      )}
    </div>
  );
}
