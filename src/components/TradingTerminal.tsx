"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import HeaderBar from "./HeaderBar";
import BotSidebar from "./BotSidebar";
import AuditDrawer from "./AuditDrawer";
import SimpleView, { SIMPLE_VISIBILITY } from "./SimpleView";
import { analyzeXAUUSD } from "@/lib/signalEngine";
import type {
  AnalysisResult,
  Candle,
  LiveQuote,
  MtfBiasItem,
  OverlayVisibility,
  Timeframe,
} from "@/lib/types";

const CandlestickChart = dynamic(() => import("./CandlestickChart"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#0B0D10] font-mono text-xs text-[#8F9AA9]">
      Menyiapkan chart candlestick XAU/USD...
    </div>
  ),
});

const TF_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1H": 3600,
  "4H": 14400,
  "1D": 86400,
};

interface AnalyzeApiResponse {
  timeframe: Timeframe;
  source: string;
  candles: Candle[];
  quote: LiveQuote;
  analysis: AnalysisResult;
  mtfConfluence: MtfBiasItem[];
  error?: string;
}

export default function TradingTerminal({ simple = false }: { simple?: boolean }) {
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [candles, setCandles] = useState<Candle[]>([]);
  const [latestBar, setLatestBar] = useState<Candle | null>(null);
  const [quote, setQuote] = useState<LiveQuote | null>(null);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [tickDir, setTickDir] = useState<"up" | "down" | "flat">("flat");
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [mtfConfluence, setMtfConfluence] = useState<MtfBiasItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [streamMode, setStreamMode] = useState<"WS" | "STREAM" | "CONNECTING">(
    "CONNECTING"
  );
  const [auditOpen, setAuditOpen] = useState<boolean>(false);
  const [focusedZoneId, setFocusedZoneId] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<OverlayVisibility>({
    srZones: true,
    tradePlan: true,
    signals: true,
    emas: true,
  });

  const candlesRef = useRef<Candle[]>([]);
  const prevPriceRef = useRef<number | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const lastReanalyzeMsRef = useRef<number>(0);

  // Merge an incoming live spot price into the currently forming candlestick in real time
  const applyLiveTick = useCallback(
    (price: number, tickTimeMs: number, tf: Timeframe) => {
      if (!Number.isFinite(price) || price <= 0) return;

      const prev = prevPriceRef.current;
      if (prev !== null && price !== prev) {
        setTickDir(price > prev ? "up" : "down");
      }
      prevPriceRef.current = price;
      setLivePrice(price);

      const list = candlesRef.current;
      if (list.length === 0) return;

      const step = TF_SECONDS[tf];
      const bucketSec = Math.floor(Math.floor(tickTimeMs / 1000) / step) * step;
      const last = list[list.length - 1];

      let updatedBar: Candle;
      if (bucketSec > last.time) {
        updatedBar = {
          time: bucketSec,
          open: last.close,
          high: Math.max(last.close, price),
          low: Math.min(last.close, price),
          close: price,
        };
        list.push(updatedBar);
        if (list.length > 600) list.shift();
        // Recalculate technical analysis on every newly opened bar!
        setAnalysis(analyzeXAUUSD(list, tf, price));
        lastReanalyzeMsRef.current = Date.now();
      } else {
        updatedBar = {
          time: last.time,
          open: last.open,
          high: Math.max(last.high, price),
          low: Math.min(last.low, price),
          close: price,
        };
        list[list.length - 1] = updatedBar;
        // Gently refresh indicator snapshot & S/R distances every 10 seconds
        if (Date.now() - lastReanalyzeMsRef.current > 10000) {
          setAnalysis(analyzeXAUUSD(list, tf, price));
          lastReanalyzeMsRef.current = Date.now();
        }
      }

      setLatestBar(updatedBar);
    },
    []
  );

  // Initial + Timeframe-Change Full Load from Vercel Server Route (ISP-proof!)
  const loadFullAnalysis = useCallback(async (tf: Timeframe) => {
    setIsLoading(true);
    setErrorMsg(null);
    setFocusedZoneId(null);

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`/api/analyze?tf=${encodeURIComponent(tf)}`, {
          cache: "no-store",
        });
        const ct = res.headers.get("content-type") ?? "";
        if (!ct.includes("application/json")) {
          throw new Error(`Respon server tidak valid (HTTP ${res.status})`);
        }
        const json = (await res.json()) as AnalyzeApiResponse;
        if (!res.ok || json.error) {
          throw new Error(json.error ?? `HTTP ${res.status}`);
        }
        candlesRef.current = json.candles;
        setCandles(json.candles);
        setLatestBar(
          json.candles.length > 0 ? json.candles[json.candles.length - 1] : null
        );
        setQuote(json.quote);
        setLivePrice(json.quote.price);
        prevPriceRef.current = json.quote.price;
        setAnalysis(json.analysis);
        setMtfConfluence(json.mtfConfluence ?? []);
        lastReanalyzeMsRef.current = Date.now();
        lastErr = null;
        break;
      } catch (e) {
        lastErr =
          e instanceof Error ? e : new Error("Gagal memuat data XAUUSD real-time");
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }

    if (lastErr) {
      setErrorMsg(lastErr.message);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadFullAnalysis(timeframe);
  }, [timeframe, loadFullAnalysis]);

  // Hybrid Real-Time Streaming:
  // 1) Direct OKX Institutional Spot XAU-USD WebSocket (sub-second ticks)
  // 2) Automatic ISP-safe Vercel Server Feed (/api/quote) fallback & Swissquote Bid/Ask sync
  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    wsConnectedRef.current = false;
    setStreamMode("CONNECTING");

    try {
      ws = new WebSocket("wss://ws.okx.com:8443/ws/v5/public");
      ws.onopen = () => {
        if (closed || !ws) return;
        wsConnectedRef.current = true;
        setStreamMode("WS");
        ws.send(
          JSON.stringify({
            op: "subscribe",
            args: [{ channel: "index-tickers", instId: "XAU-USD" }],
          })
        );
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 20000);
      };

      ws.onmessage = (ev) => {
        if (closed) return;
        const raw = String(ev.data);
        if (raw === "pong") return;
        try {
          const msg = JSON.parse(raw) as {
            data?: {
              idxPx: string;
              open24h?: string;
              high24h?: string;
              low24h?: string;
              ts?: string;
            }[];
          };
          const tick = msg.data?.[0];
          if (!tick?.idxPx) return;
          const px = Math.round(Number(tick.idxPx) * 100) / 100;
          const ts = Number(tick.ts) || Date.now();
          applyLiveTick(px, ts, timeframe);
          setQuote((prev) =>
            prev
              ? {
                  ...prev,
                  price: px,
                  open24h: tick.open24h ? Number(tick.open24h) : prev.open24h,
                  high24h: tick.high24h ? Number(tick.high24h) : prev.high24h,
                  low24h: tick.low24h ? Number(tick.low24h) : prev.low24h,
                  timestampMs: ts,
                }
              : prev
          );
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        wsConnectedRef.current = false;
        if (!closed) setStreamMode("STREAM");
      };

      ws.onclose = () => {
        wsConnectedRef.current = false;
        if (!closed) setStreamMode("STREAM");
      };
    } catch {
      wsConnectedRef.current = false;
      setStreamMode("STREAM");
    }

    // Server-side Vercel polling fallback (1.8s when WS unavailable, 6s for Swissquote Bid/Ask + DXY sync when WS active)
    let pollInFlight = false;
    const pollTimer = setInterval(async () => {
      if (closed || pollInFlight) return;
      pollInFlight = true;
      try {
        const wsUp = wsConnectedRef.current;
        const res = await fetch(
          `/api/quote?tf=${encodeURIComponent(timeframe)}&bar=${wsUp ? "0" : "1"}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          quote?: LiveQuote;
          latestBars?: Candle[];
        };
        if (closed || !data.quote) return;

        if (!wsUp) {
          setStreamMode("STREAM");
          applyLiveTick(data.quote.price, data.quote.timestampMs, timeframe);
        }
        setQuote((prev) => ({
          ...data.quote!,
          price: wsUp && prev ? prev.price : data.quote!.price,
        }));
      } catch {
        // Transient network hiccup; next tick recovers automatically
      } finally {
        pollInFlight = false;
      }
    }, 2000);

    // If WS doesn't open within 2.5s (e.g., ISP DNS block), switch indicator to Vercel LIVE FEED
    const fallbackNotice = setTimeout(() => {
      if (!closed && !wsConnectedRef.current) {
        setStreamMode("STREAM");
      }
    }, 2500);

    return () => {
      closed = true;
      clearTimeout(fallbackNotice);
      clearInterval(pollTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, [timeframe, applyLiveTick]);

  const handleToggleOverlay = (key: keyof OverlayVisibility) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (simple) {
    return (
      <SimpleView
        analysis={analysis}
        quote={quote}
        livePrice={livePrice}
        tickDir={tickDir}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        streamMode={streamMode}
        errorMsg={errorMsg}
        onRetry={() => loadFullAnalysis(timeframe)}
        chart={
          <CandlestickChart
            candles={candles}
            latestBar={latestBar}
            analysis={analysis}
            timeframe={timeframe}
            visibility={SIMPLE_VISIBILITY}
            focusedZoneId={null}
            isLoading={isLoading}
          />
        }
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0D10] lg:h-screen lg:overflow-hidden">
      <HeaderBar
        quote={quote}
        livePrice={livePrice}
        tickDirection={tickDir}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        visibility={visibility}
        onToggleOverlay={handleToggleOverlay}
        streamMode={streamMode}
        onOpenAudit={() => setAuditOpen(true)}
      />

      {errorMsg && (
        <div className="flex items-center justify-between border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2 text-xs text-[#FCA5A5]">
          <span>Gangguan koneksi data pasar: {errorMsg}</span>
          <button
            type="button"
            onClick={() => loadFullAnalysis(timeframe)}
            className="rounded border border-[#EF4444]/50 px-2.5 py-0.5 font-mono text-[11px] hover:bg-[#EF4444]/20"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {/* Mobile Overlay Toggle Strip */}
      <div className="flex items-center justify-between border-b border-[#1E242E] bg-[#101318] px-3 py-1.5 md:hidden">
        <span className="text-[10px] font-mono text-[#5C6777]">OVERLAY</span>
        <div className="flex items-center gap-1">
          {(
            [
              ["srZones", "S/R"],
              ["tradePlan", "TP/SL"],
              ["signals", "Sinyal"],
              ["emas", "EMA"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleToggleOverlay(key)}
              className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                visibility[key]
                  ? "bg-[#19202B] text-[#E6EAF0]"
                  : "text-[#5C6777]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-Column Institutional Workspace */}
      <main className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[1fr_360px] xl:grid-cols-[1fr_384px]">
        <div className="h-[58vh] min-h-[380px] lg:h-full lg:min-h-0">
          <CandlestickChart
            candles={candles}
            latestBar={latestBar}
            analysis={analysis}
            timeframe={timeframe}
            visibility={visibility}
            focusedZoneId={focusedZoneId}
            isLoading={isLoading}
          />
        </div>

        <BotSidebar
          analysis={analysis}
          quote={quote}
          mtfConfluence={mtfConfluence}
          focusedZoneId={focusedZoneId}
          onFocusZone={setFocusedZoneId}
          onSelectTimeframe={setTimeframe}
        />
      </main>

      <AuditDrawer
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        analysis={analysis}
        quote={quote}
      />
    </div>
  );
}
