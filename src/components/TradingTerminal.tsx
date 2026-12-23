"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import AppNavBar from "./AppNavBar";
import HeaderBar from "./HeaderBar";
import BotSidebar from "./BotSidebar";
import AuditDrawer from "./AuditDrawer";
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
    <div className="flex h-full w-full items-center justify-center bg-[#07090D] font-mono text-xs text-[#64748B]">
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

export default function TradingTerminal() {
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
  const [streamLive, setStreamLive] = useState<boolean>(false);
  const [statsOpen, setStatsOpen] = useState<boolean>(false);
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
        if (Date.now() - lastReanalyzeMsRef.current > 10000) {
          setAnalysis(analyzeXAUUSD(list, tf, price));
          lastReanalyzeMsRef.current = Date.now();
        }
      }

      setLatestBar(updatedBar);
    },
    []
  );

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
        setStreamLive(true);
        lastReanalyzeMsRef.current = Date.now();
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e instanceof Error ? e : new Error("Gagal memuat data XAU/USD");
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

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    wsConnectedRef.current = false;

    try {
      ws = new WebSocket("wss://ws.okx.com:8443/ws/v5/public");
      ws.onopen = () => {
        if (closed || !ws) return;
        wsConnectedRef.current = true;
        setStreamLive(true);
        ws.send(
          JSON.stringify({
            op: "subscribe",
            args: [{ channel: "index-tickers", instId: "XAU-USD" }],
          })
        );
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) ws.send("ping");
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
          // ignore
        }
      };

      ws.onerror = () => {
        wsConnectedRef.current = false;
      };
      ws.onclose = () => {
        wsConnectedRef.current = false;
      };
    } catch {
      wsConnectedRef.current = false;
    }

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
        const data = (await res.json()) as { quote?: LiveQuote };
        if (closed || !data.quote) return;

        setStreamLive(true);
        if (!wsUp) {
          applyLiveTick(data.quote.price, data.quote.timestampMs, timeframe);
        }
        setQuote((prev) => ({
          ...data.quote!,
          price: wsUp && prev ? prev.price : data.quote!.price,
        }));
      } catch {
        // silent retry
      } finally {
        pollInFlight = false;
      }
    }, 2200);

    return () => {
      closed = true;
      clearInterval(pollTimer);
      if (pingTimer) clearInterval(pingTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [timeframe, applyLiveTick]);

  const handleToggleOverlay = (key: keyof OverlayVisibility) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const displayPrice = livePrice ?? quote?.price ?? null;
  const open24h = quote?.open24h ?? displayPrice ?? 0;
  const changeUsd = displayPrice !== null && open24h > 0 ? displayPrice - open24h : null;
  const changePct =
    changeUsd !== null && open24h > 0 ? (changeUsd / open24h) * 100 : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#07090D] pb-16 md:pb-0 lg:h-screen lg:overflow-hidden">
      <AppNavBar
        livePrice={displayPrice}
        changeUsd={changeUsd}
        changePct={changePct}
        tickDir={tickDir}
        streamLive={streamLive}
        fullWidth
        rightSlot={
          <Link
            href="/trade"
            className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-b from-[#E5BA64] to-[#C89942] px-3.5 text-xs font-semibold text-[#080A0E] shadow-[0_4px_16px_rgba(212,168,83,0.25)] transition-all hover:brightness-110 sm:flex"
          >
            <span>Mulai Trading</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <HeaderBar
        quote={quote}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        visibility={visibility}
        onToggleOverlay={handleToggleOverlay}
        onOpenStats={() => setStatsOpen(true)}
      />

      {errorMsg && (
        <div className="flex items-center justify-between border-b border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-2 text-xs text-[#FCA5A5]">
          <span>Koneksi data pasar terganggu: {errorMsg}</span>
          <button
            type="button"
            onClick={() => loadFullAnalysis(timeframe)}
            className="rounded-md border border-[#EF4444]/40 px-2.5 py-0.5 text-[11px] font-medium hover:bg-[#EF4444]/20"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {/* Mobile Overlay + Quick Spread Strip */}
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#0C1017] px-3 py-1.5 sm:hidden">
        {quote ? (
          <span className="font-mono text-[10px] text-[#8F9AA9] tabular-nums">
            Spread <strong className="text-[#E7C374]">${quote.spreadUsd.toFixed(2)}</strong>
          </span>
        ) : (
          <span className="text-[11px] text-[#64748B]">Tampilan</span>
        )}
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
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                visibility[key]
                  ? "bg-[#1A2230] text-[#F8FAFC]"
                  : "text-[#5C6777]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-Column Institutional Chart Pro Workspace */}
      <main className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[1fr_372px] xl:grid-cols-[1fr_396px]">
        <div className="h-[58vh] min-h-[390px] lg:h-full lg:min-h-0">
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
        open={statsOpen}
        onClose={() => setStatsOpen(false)}
        analysis={analysis}
      />
    </div>
  );
}
