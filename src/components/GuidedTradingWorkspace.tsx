"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Lock,
  Play,
  RefreshCw,
  Shield,
  SkipForward,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppNavBar from "./AppNavBar";
import { playAurumAlert } from "@/lib/audioAlert";
import {
  loadLocalPlans,
  loadLocalSessions,
  recomputeLocalSessionRollup,
  saveLocalPlans,
  saveLocalSessions,
} from "@/lib/localFallbackStore";
import {
  buildAsymmetricDailyDefaults,
  calculateLotSizing,
  calculateTradePnl,
  DEFAULT_BALANCE_IDR,
  DEFAULT_CENT_CONTRACT_OZ,
  DEFAULT_USD_IDR_RATE,
  evaluateSlPlusGuidance,
  formatIdr,
  formatUsc,
  idrToUsc,
  round2,
} from "@/lib/lotSizing";
import { TF_TO_SECONDS } from "@/lib/marketData";
import type {
  AccountMode,
  AnalysisResult,
  Candle,
  DailySessionRecord,
  GuidedScanResponse,
  LiveQuote,
  LotMode,
  OverlayVisibility,
  PlanStatus,
  StoredTradePlan,
  Timeframe,
} from "@/lib/types";
import {
  formatCountdownToWibReset,
  formatWibDateLabel,
  formatWibDateTime,
  getWibDateString,
  getWibIsoTimestamp,
} from "@/lib/wibTime";

const CandlestickChart = dynamic(() => import("./CandlestickChart"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#0B0D10] font-mono text-xs text-[#8F9AA9]">
      Menyiapkan chart candlestick XAU/USD...
    </div>
  ),
});

const GUIDED_CHART_VISIBILITY: OverlayVisibility = {
  srZones: false,
  tradePlan: true,
  signals: true,
  emas: false,
};

const TF_LABEL_ID: Record<Timeframe, string> = {
  "1m": "Candle 1 Menit",
  "5m": "Candle 5 Menit",
  "15m": "Candle 15 Menit",
  "30m": "Candle 30 Menit",
  "1H": "Candle 1 Jam",
  "4H": "Candle 4 Jam",
  "1D": "Candle Harian",
};

function CopyPriceRow({
  label,
  sublabel,
  valueText,
  copyValue,
  accentColor,
  rightExtra,
  copiedKey,
  itemKey,
  onCopy,
}: {
  label: string;
  sublabel: string;
  valueText: string;
  copyValue: string;
  accentColor: string;
  rightExtra?: string;
  copiedKey: string | null;
  itemKey: string;
  onCopy: (key: string, val: string) => void;
}) {
  const isCopied = copiedKey === itemKey;
  return (
    <div className="flex items-center justify-between gap-3 py-3.5">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8F9AA9]">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <span>{label}</span>
        </div>
        <div className="mt-1 pl-4 text-xs text-[#5C6777]">{sublabel}</div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <div className="text-right">
          <div
            className="font-mono text-xl font-bold tabular-nums tracking-tight"
            style={{ color: accentColor }}
          >
            {valueText}
          </div>
          {rightExtra && (
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#8F9AA9]">
              {rightExtra}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => onCopy(itemKey, copyValue)}
          aria-label={`Copy ${label}`}
          data-testid={`copy-${itemKey}`}
          className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border px-2.5 text-xs font-medium transition-colors ${
            isCopied
              ? "border-[#10B981]/60 bg-[#10B981]/15 text-[#34D399]"
              : "border-[#2A3342] bg-[#151A22] text-[#CBD5E1] hover:border-[#D4A853]/60 hover:text-[#F5D08A]"
          }`}
        >
          {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export default function GuidedTradingWorkspace() {
  // === Core session & persistence state ===
  const [todayWib, setTodayWib] = useState<string>(() => getWibDateString());
  const [resetCountdown, setResetCountdown] = useState<string>(() =>
    formatCountdownToWibReset()
  );
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("supabase");
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [session, setSession] = useState<DailySessionRecord | null>(null);
  const [todayPlans, setTodayPlans] = useState<StoredTradePlan[]>([]);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // === Optional PIN lock state ===
  const [pinRequired, setPinRequired] = useState<boolean>(false);
  const [pinUnlocked, setPinUnlocked] = useState<boolean>(true);
  const [pinInput, setPinInput] = useState<string>("");
  const [pinError, setPinError] = useState<string | null>(null);

  // === Setup form state (auto-restored from last session) ===
  const [accountMode, setAccountMode] = useState<AccountMode>("USC");
  const [balanceIdrStr, setBalanceIdrStr] = useState<string>(String(DEFAULT_BALANCE_IDR));
  const [usdIdrRateStr, setUsdIdrRateStr] = useState<string>(String(DEFAULT_USD_IDR_RATE));
  const [centContractOz, setCentContractOz] = useState<number>(DEFAULT_CENT_CONTRACT_OZ);
  const [lotMode, setLotMode] = useState<LotMode>("DYNAMIC");
  const [riskPerTradeStr, setRiskPerTradeStr] = useState<string>("3500");
  const [dailyProfitTargetStr, setDailyProfitTargetStr] = useState<string>("25000");
  const [dailyLossLimitStr, setDailyLossLimitStr] = useState<string>("8000");
  const [showAdvancedSetup, setShowAdvancedSetup] = useState<boolean>(false);

  // === Market scan & live feed state ===
  const [scanData, setScanData] = useState<GuidedScanResponse | null>(null);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [budgetHoldMsg, setBudgetHoldMsg] = useState<string | null>(null);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [tickDir, setTickDir] = useState<"up" | "down" | "flat">("flat");
  const [streamLive, setStreamLive] = useState<boolean>(false);

  // === Chart state ===
  const [chartTf, setChartTf] = useState<Timeframe>("15m");
  const [chartCandles, setChartCandles] = useState<Candle[]>([]);
  const [latestBar, setLatestBar] = useState<Candle | null>(null);
  const [chartAnalysis, setChartAnalysis] = useState<AnalysisResult | null>(null);
  const [chartLoading, setChartLoading] = useState<boolean>(true);

  // === Execution & UX controls ===
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [actualEntryInput, setActualEntryInput] = useState<string>("");
  const [manualCloseMode, setManualCloseMode] = useState<boolean>(false);
  const [manualExitInput, setManualExitInput] = useState<string>("");
  const [showPlanHistoryDrawer, setShowPlanHistoryDrawer] = useState<boolean>(false);

  const prevPriceRef = useRef<number | null>(null);
  const candlesRef = useRef<Candle[]>([]);
  const lastAlertStageRef = useRef<string>("HOLD");
  const lastAlertHitRef = useRef<string | null>(null);
  const slPlusPersistedRef = useRef<string | null>(null);
  const lastCreatedSigKeyRef = useRef<string | null>(null);

  const activePlan = useMemo(
    () => todayPlans.find((p) => p.status === "PENDING" || p.status === "EXECUTING") ?? null,
    [todayPlans]
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const handleCopy = useCallback(
    (key: string, val: string) => {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        navigator.clipboard.writeText(val).catch(() => {});
      }
      setCopiedKey(key);
      showToast(`Disalin ke clipboard: ${val}`);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
    },
    [showToast]
  );

  // Sync setup target suggestions when user edits balance
  const applyRecommendedTargets = useCallback((balIdr: number, rate: number) => {
    const def = buildAsymmetricDailyDefaults(balIdr, rate);
    setRiskPerTradeStr(String(def.riskPerTradeIdr));
    setDailyLossLimitStr(String(def.dailyLossLimitIdr));
    setDailyProfitTargetStr(String(def.dailyProfitTargetIdr));
  }, []);

  // === Load today's WIB session (Supabase with local fallback) ===
  const loadSessionState = useCallback(async () => {
    setSessionLoading(true);
    try {
      const res = await fetch("/api/session", { cache: "no-store" });
      const data = (await res.json()) as {
        storageMode?: "supabase" | "local";
        todayWib?: string;
        usdIdrRate?: number;
        pinRequired?: boolean;
        unlocked?: boolean;
        session?: DailySessionRecord | null;
        lastConfig?: DailySessionRecord | null;
        plans?: StoredTradePlan[];
      };

      const wibDate = data.todayWib ?? getWibDateString();
      setTodayWib(wibDate);
      const mode = data.storageMode ?? "local";
      setStorageMode(mode);
      setPinRequired(Boolean(data.pinRequired));
      setPinUnlocked(data.unlocked ?? true);

      const liveRate = data.usdIdrRate ?? DEFAULT_USD_IDR_RATE;
      setUsdIdrRateStr(String(liveRate));

      if (mode === "supabase") {
        setSession(data.session ?? null);
        setTodayPlans(data.plans ?? []);
        const cfg = data.session ?? data.lastConfig;
        if (cfg) {
          setAccountMode(cfg.account_mode);
          setBalanceIdrStr(String(Math.round(Number(cfg.starting_balance_idr))));
          setCentContractOz(Number(cfg.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ);
          setLotMode(cfg.lot_mode);
          setRiskPerTradeStr(String(Math.round(Number(cfg.risk_per_trade_idr))));
          setDailyProfitTargetStr(String(Math.round(Number(cfg.daily_profit_target_idr))));
          setDailyLossLimitStr(String(Math.round(Number(cfg.daily_loss_limit_idr))));
        } else {
          applyRecommendedTargets(DEFAULT_BALANCE_IDR, liveRate);
        }
      } else {
        const localSessions = loadLocalSessions();
        const localPlans = loadLocalPlans();
        const todaySess = localSessions.find((s) => s.session_date_wib === wibDate) ?? null;
        const lastCfg = todaySess ?? localSessions[0] ?? null;
        setSession(todaySess);
        setTodayPlans(
          todaySess
            ? localPlans
                .filter((p) => p.session_id === todaySess.id)
                .sort((a, b) => b.plan_number - a.plan_number)
            : []
        );
        if (lastCfg) {
          setAccountMode(lastCfg.account_mode);
          setBalanceIdrStr(String(Math.round(Number(lastCfg.starting_balance_idr))));
          setCentContractOz(Number(lastCfg.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ);
          setLotMode(lastCfg.lot_mode);
          setRiskPerTradeStr(String(Math.round(Number(lastCfg.risk_per_trade_idr))));
          setDailyProfitTargetStr(String(Math.round(Number(lastCfg.daily_profit_target_idr))));
          setDailyLossLimitStr(String(Math.round(Number(lastCfg.daily_loss_limit_idr))));
        } else {
          applyRecommendedTargets(DEFAULT_BALANCE_IDR, liveRate);
        }
      }
    } catch {
      setStorageMode("local");
    } finally {
      setSessionLoading(false);
    }
  }, [applyRecommendedTargets]);

  useEffect(() => {
    loadSessionState();
  }, [loadSessionState]);

  // === Strict 00:00 WIB Midnight Rollover Watcher ===
  useEffect(() => {
    const id = setInterval(() => {
      const nowWibDate = getWibDateString();
      setResetCountdown(formatCountdownToWibReset());
      if (nowWibDate !== todayWib) {
        setTodayWib(nowWibDate);
        loadSessionState();
      }
    }, 10_000);
    return () => clearInterval(id);
  }, [todayWib, loadSessionState]);

  // === Load candlestick chart for a given timeframe ===
  const loadChartForTimeframe = useCallback(async (tf: Timeframe) => {
    setChartLoading(true);
    try {
      const res = await fetch(`/api/analyze?tf=${encodeURIComponent(tf)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        candles: Candle[];
        quote: LiveQuote;
        analysis: AnalysisResult;
      };
      if (json.candles?.length) {
        candlesRef.current = json.candles;
        setChartCandles(json.candles);
        setLatestBar(json.candles[json.candles.length - 1]);
      }
      if (json.analysis) setChartAnalysis(json.analysis);
      if (json.quote?.price > 0) {
        setLivePrice(json.quote.price);
        prevPriceRef.current = json.quote.price;
      }
    } catch {
      // ignore transient
    } finally {
      setChartLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChartForTimeframe(chartTf);
  }, [chartTf, loadChartForTimeframe]);

  // === Live Spot XAUUSD Stream (OKX WebSocket + /api/quote fallback) ===
  const applyLiveTick = useCallback(
    (px: number, tsMs: number) => {
      if (!Number.isFinite(px) || px <= 0) return;
      const prev = prevPriceRef.current;
      if (prev !== null && px !== prev) {
        setTickDir(px > prev ? "up" : "down");
      }
      prevPriceRef.current = px;
      setLivePrice(px);

      const list = candlesRef.current;
      if (list.length === 0) return;
      const step = TF_TO_SECONDS[chartTf];
      const bucketSec = Math.floor(Math.floor(tsMs / 1000) / step) * step;
      const last = list[list.length - 1];
      let updated: Candle;
      if (bucketSec > last.time) {
        updated = {
          time: bucketSec,
          open: last.close,
          high: Math.max(last.close, px),
          low: Math.min(last.close, px),
          close: px,
        };
        list.push(updated);
      } else {
        updated = {
          time: last.time,
          open: last.open,
          high: Math.max(last.high, px),
          low: Math.min(last.low, px),
          close: px,
        };
        list[list.length - 1] = updated;
      }
      setLatestBar(updated);
    },
    [chartTf]
  );

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let wsUp = false;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    try {
      ws = new WebSocket("wss://ws.okx.com:8443/ws/v5/public");
      ws.onopen = () => {
        if (closed || !ws) return;
        wsUp = true;
        setStreamLive(true);
        ws.send(
          JSON.stringify({
            op: "subscribe",
            args: [{ channel: "index-tickers", instId: "XAU-USD" }],
          })
        );
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) ws.send("ping");
        }, 20_000);
      };
      ws.onmessage = (ev) => {
        if (closed) return;
        const raw = String(ev.data);
        if (raw === "pong") return;
        try {
          const parsed = JSON.parse(raw) as { data?: { idxPx?: string; ts?: string }[] };
          const t = parsed.data?.[0];
          if (!t?.idxPx) return;
          applyLiveTick(round2(Number(t.idxPx)), Number(t.ts) || Date.now());
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        wsUp = false;
      };
      ws.onerror = () => {
        wsUp = false;
      };
    } catch {
      wsUp = false;
    }

    const pollTimer = setInterval(async () => {
      if (closed) return;
      try {
        const res = await fetch(`/api/quote?tf=${chartTf}&bar=0`, { cache: "no-store" });
        if (!res.ok) return;
        const d = (await res.json()) as { quote?: LiveQuote };
        if (!d.quote || closed) return;
        setStreamLive(true);
        if (!wsUp) {
          applyLiveTick(d.quote.price, d.quote.timestampMs);
        }
      } catch {
        // ignore
      }
    }, 2500);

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
  }, [chartTf, applyLiveTick]);

  // === Create sequential plan (Supabase or local fallback) ===
  const createSequentialPlanFromScan = useCallback(
    async (
      sess: DailySessionRecord,
      candidate: NonNullable<GuidedScanResponse["bestCandidate"]>
    ) => {
      const sigKey = `${sess.id}-${candidate.timeframe}-${candidate.signalTime}-${candidate.action}`;
      if (lastCreatedSigKeyRef.current === sigKey) return;

      // Apply Budget SL Guard
      const sizing = calculateLotSizing({
        accountMode: sess.account_mode,
        balanceIdr: Number(sess.starting_balance_idr),
        usdIdrRate: Number(sess.usd_idr_rate),
        centContractOz: Number(sess.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
        lotMode: sess.lot_mode,
        riskPerTradeIdr: Number(sess.risk_per_trade_idr),
        slDistanceUsd: candidate.slDistanceUsd,
        tpDistanceUsd: candidate.tpDistanceUsd,
      });

      if (sizing.blockedByBudget) {
        setBudgetHoldMsg(sizing.budgetBlockReason);
        return;
      }
      setBudgetHoldMsg(null);
      lastCreatedSigKeyRef.current = sigKey;

      if (storageMode === "supabase") {
        const res = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            session_id: sess.id,
            timeframe: candidate.timeframe,
            side: candidate.action,
            setup_type: candidate.setupType,
            grade: candidate.grade,
            confidence: candidate.confidence,
            lot_size: sizing.lotSize,
            signal_entry: candidate.entry,
            stop_loss: candidate.stopLoss,
            take_profit: candidate.takeProfit,
            sl_distance_usd: candidate.slDistanceUsd,
            est_risk_idr: sizing.estRiskIdr,
            est_reward_idr: sizing.estRewardIdr,
            feature_snapshot: candidate.featureSnapshot,
          }),
        });
        if (res.status === 401) {
          setPinRequired(true);
          setPinUnlocked(false);
          lastCreatedSigKeyRef.current = null;
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            plan: StoredTradePlan;
            session: DailySessionRecord;
            already_active?: boolean;
          };
          setSession(data.session);
          setTodayPlans((prev) => {
            const exists = prev.some((p) => p.id === data.plan.id);
            return exists ? prev : [data.plan, ...prev];
          });
          setChartTf(candidate.timeframe);
          candlesRef.current = candidate.candles;
          setChartCandles(candidate.candles);
          setChartAnalysis(candidate.analysis);
          if (!data.already_active && audioEnabled) {
            playAurumAlert("SIGNAL");
          }
        }
      } else {
        const allPlans = loadLocalPlans();
        const existingActive = allPlans.find(
          (p) =>
            p.session_id === sess.id &&
            (p.status === "PENDING" || p.status === "EXECUTING")
        );
        if (existingActive) return;

        const nextNum =
          allPlans
            .filter((p) => p.session_id === sess.id)
            .reduce((m, p) => Math.max(m, p.plan_number), 0) + 1;

        const newPlan: StoredTradePlan = {
          id: crypto.randomUUID(),
          session_id: sess.id,
          session_date_wib: sess.session_date_wib,
          plan_number: nextNum,
          created_at_wib: getWibIsoTimestamp(),
          timeframe: candidate.timeframe,
          action: candidate.action,
          setup_type: candidate.setupType,
          grade: candidate.grade,
          confidence: candidate.confidence,
          lot_size: sizing.lotSize,
          signal_entry: candidate.entry,
          actual_mt5_entry: null,
          stop_loss: candidate.stopLoss,
          take_profit: candidate.takeProfit,
          sl_distance_usd: candidate.slDistanceUsd,
          est_risk_idr: sizing.estRiskIdr,
          est_reward_idr: sizing.estRewardIdr,
          sl_plus_reached: false,
          status: "PENDING",
          realized_pnl_idr: null,
          realized_pnl_usc: null,
          feature_snapshot: candidate.featureSnapshot,
          entered_at_wib: null,
          closed_at_wib: null,
        };
        const updatedPlans = [newPlan, ...allPlans];
        saveLocalPlans(updatedPlans);
        const updatedSess = recomputeLocalSessionRollup(sess, updatedPlans);
        const allSess = loadLocalSessions().map((s) =>
          s.id === updatedSess.id ? updatedSess : s
        );
        saveLocalSessions(allSess);
        setSession(updatedSess);
        setTodayPlans(
          updatedPlans
            .filter((p) => p.session_id === sess.id)
            .sort((a, b) => b.plan_number - a.plan_number)
        );
        setChartTf(candidate.timeframe);
        candlesRef.current = candidate.candles;
        setChartCandles(candidate.candles);
        setChartAnalysis(candidate.analysis);
        if (audioEnabled) playAurumAlert("SIGNAL");
      }
    },
    [storageMode, audioEnabled]
  );

  // === Parallel Guided Scan (Pre-Flight Readiness + Auto Best Setup) ===
  const runGuidedScan = useCallback(
    async (allowCreatePlan: boolean) => {
      setScanning(true);
      setScanError(null);
      try {
        const res = await fetch("/api/guided-scan", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as GuidedScanResponse;
        setScanData(data);
        if (data.quote?.price > 0) {
          setLivePrice(data.quote.price);
          prevPriceRef.current = data.quote.price;
          setStreamLive(true);
        }
        if (data.quote?.macro?.usdIdrRate && !session) {
          setUsdIdrRateStr(String(data.quote.macro.usdIdrRate));
        }

        if (
          allowCreatePlan &&
          session &&
          session.status === "ACTIVE" &&
          !activePlan &&
          data.bestCandidate &&
          pinUnlocked
        ) {
          await createSequentialPlanFromScan(session, data.bestCandidate);
        }
      } catch (e) {
        setScanError(e instanceof Error ? e.message : "Gagal memindai pasar");
      } finally {
        setScanning(false);
      }
    },
    [session, activePlan, pinUnlocked, createSequentialPlanFromScan]
  );

  const shouldMonitor = Boolean(
    session && session.status === "ACTIVE" && !activePlan
  );

  // Run initial Pre-Flight Readiness scan on mount, and auto-poll every 45s while monitoring!
  useEffect(() => {
    if (sessionLoading) return;
    runGuidedScan(shouldMonitor);

    if (shouldMonitor) {
      const timer = setInterval(() => {
        runGuidedScan(true);
      }, 45_000);
      return () => clearInterval(timer);
    }
  }, [sessionLoading, shouldMonitor, runGuidedScan]);

  // Sync chart timeframe to active plan when an active plan exists
  useEffect(() => {
    if (activePlan && activePlan.timeframe !== chartTf) {
      setChartTf(activePlan.timeframe);
    }
  }, [activePlan, chartTf]);

  // === Live SL+ Assistant Evaluation ===
  const slPlusGuidance = useMemo(() => {
    if (!activePlan || activePlan.status !== "EXECUTING" || !session || livePrice === null) {
      return null;
    }
    const entry = Number(activePlan.actual_mt5_entry ?? activePlan.signal_entry);
    const direction: 1 | -1 = activePlan.action === "BUY" ? 1 : -1;
    return evaluateSlPlusGuidance({
      direction,
      entryPrice: entry,
      stopLoss: Number(activePlan.stop_loss),
      takeProfit: Number(activePlan.take_profit),
      slDistanceUsd: Number(activePlan.sl_distance_usd),
      livePrice,
      spreadUsd: scanData?.quote?.spreadUsd ?? 0.45,
      lotSize: Number(activePlan.lot_size),
      accountMode: session.account_mode,
      usdIdrRate: Number(session.usd_idr_rate),
      centContractOz: Number(session.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
      slPlusAlreadyReached: activePlan.sl_plus_reached,
    });
  }, [activePlan, session, livePrice, scanData?.quote?.spreadUsd]);

  // Audio alerts + auto-persist `sl_plus_reached` when position reaches BE+ / SL+ / Hit
  useEffect(() => {
    if (!slPlusGuidance || !activePlan) {
      lastAlertStageRef.current = "HOLD";
      lastAlertHitRef.current = null;
      return;
    }

    if (
      slPlusGuidance.stage !== lastAlertStageRef.current &&
      (slPlusGuidance.stage === "BE_PLUS" || slPlusGuidance.stage === "SL_PLUS")
    ) {
      lastAlertStageRef.current = slPlusGuidance.stage;
      if (audioEnabled) playAurumAlert("SL_PLUS");
    }

    if (slPlusGuidance.hitAlert && slPlusGuidance.hitAlert !== lastAlertHitRef.current) {
      lastAlertHitRef.current = slPlusGuidance.hitAlert;
      if (audioEnabled) playAurumAlert("HIT");
    }

    if (
      slPlusGuidance.stage === "SL_PLUS" &&
      !activePlan.sl_plus_reached &&
      slPlusPersistedRef.current !== activePlan.id
    ) {
      slPlusPersistedRef.current = activePlan.id;
      if (storageMode === "supabase") {
        fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "mark_sl_plus", plan_id: activePlan.id }),
        }).catch(() => {});
      }
      setTodayPlans((prev) =>
        prev.map((p) => (p.id === activePlan.id ? { ...p, sl_plus_reached: true } : p))
      );
    }
  }, [slPlusGuidance, activePlan, audioEnabled, storageMode]);

  // === Build chart TradePlan overlay reflecting ONLY active sequential plan (1 TP tunggal!) ===
  const chartAnalysisWithActivePlan = useMemo<AnalysisResult | null>(() => {
    if (!chartAnalysis) return null;
    if (!activePlan) {
      return {
        ...chartAnalysis,
        tradePlan: {
          ...chartAnalysis.tradePlan,
          direction: 0,
        },
      };
    }
    const entry = Number(activePlan.actual_mt5_entry ?? activePlan.signal_entry);
    const sl = Number(activePlan.stop_loss);
    const tp = Number(activePlan.take_profit);
    const slDist = Number(activePlan.sl_distance_usd) || Math.abs(entry - sl);
    const rr = slDist > 0 ? round2(Math.abs(tp - entry) / slDist) : 2.2;
    return {
      ...chartAnalysis,
      tradePlan: {
        ...chartAnalysis.tradePlan,
        action: activePlan.action,
        status: "ACTIVE_SIGNAL",
        direction: activePlan.action === "BUY" ? 1 : -1,
        entry,
        stopLoss: sl,
        tp1: tp,
        tp2: tp,
        tp3: tp,
        singleTp: tp,
        singleTpR: rr,
        rrTp2: rr,
        slDistanceUsd: slDist,
        signalTime: Math.floor(new Date(activePlan.created_at_wib).getTime() / 1000),
      },
    };
  }, [chartAnalysis, activePlan]);

  // === Handlers: PIN Unlock, Start Session, Enter MT5, Close / Skip Plan ===
  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    const res = await fetch("/api/auth/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: pinInput }),
    });
    if (!res.ok) {
      setPinError("PIN salah. Coba lagi.");
      return;
    }
    setPinUnlocked(true);
    setPinInput("");
    showToast("Akses pemilik terbuka.");
  };

  const handleStartTodaySession = async () => {
    setActionBusy(true);
    try {
      const balanceIdr = Math.max(10_000, Number(balanceIdrStr) || DEFAULT_BALANCE_IDR);
      const rate = Math.max(1000, Number(usdIdrRateStr) || DEFAULT_USD_IDR_RATE);
      const riskIdr = Math.max(500, Number(riskPerTradeStr) || 3500);
      const profitTarget = Math.max(1000, Number(dailyProfitTargetStr) || 25000);
      const lossLimit = Math.max(1000, Number(dailyLossLimitStr) || 8000);

      if (storageMode === "supabase") {
        const res = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "start",
            account_mode: accountMode,
            starting_balance_idr: balanceIdr,
            usd_idr_rate: rate,
            cent_contract_oz: centContractOz,
            lot_mode: lotMode,
            risk_per_trade_idr: riskIdr,
            daily_profit_target_idr: profitTarget,
            daily_loss_limit_idr: lossLimit,
          }),
        });
        if (res.status === 401) {
          setPinRequired(true);
          setPinUnlocked(false);
          return;
        }
        const data = (await res.json()) as {
          session?: DailySessionRecord;
          plans?: StoredTradePlan[];
          error?: string;
        };
        if (!res.ok || !data.session) throw new Error(data.error ?? "Gagal memulai sesi");
        setSession(data.session);
        setTodayPlans(data.plans ?? []);
      } else {
        const newSess: DailySessionRecord = {
          id: crypto.randomUUID(),
          session_date_wib: todayWib,
          account_mode: accountMode,
          starting_balance_idr: balanceIdr,
          starting_balance_usc: idrToUsc(balanceIdr, rate),
          usd_idr_rate: rate,
          cent_contract_oz: centContractOz,
          lot_mode: lotMode,
          risk_per_trade_idr: riskIdr,
          daily_profit_target_idr: profitTarget,
          daily_loss_limit_idr: lossLimit,
          total_plans_generated: 0,
          total_executed: 0,
          total_skipped: 0,
          count_tp: 0,
          count_sl_plus: 0,
          count_sl: 0,
          net_pnl_idr: 0,
          net_pnl_usc: 0,
          status: "ACTIVE",
          locked_at_wib: null,
          created_at: new Date().toISOString(),
        };
        const existing = loadLocalSessions().filter((s) => s.session_date_wib !== todayWib);
        saveLocalSessions([newSess, ...existing]);
        setSession(newSess);
        setTodayPlans([]);
      }
      showToast("Sesi trading hari ini dimulai — bot mulai memindai pasar.");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal memulai sesi");
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmEntry = async () => {
    if (!activePlan || !session) return;
    setActionBusy(true);
    try {
      const parsedActual = Number(actualEntryInput.replace(",", "."));
      const actualEntry =
        Number.isFinite(parsedActual) && parsedActual > 100
          ? round2(parsedActual)
          : Number(activePlan.signal_entry);

      if (storageMode === "supabase") {
        const res = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "enter",
            plan_id: activePlan.id,
            actual_mt5_entry: actualEntry,
          }),
        });
        if (res.status === 401) {
          setPinRequired(true);
          setPinUnlocked(false);
          return;
        }
        const data = (await res.json()) as {
          plan: StoredTradePlan;
          session: DailySessionRecord;
        };
        setSession(data.session);
        setTodayPlans((prev) =>
          prev.map((p) => (p.id === data.plan.id ? data.plan : p))
        );
      } else {
        const all = loadLocalPlans().map((p) =>
          p.id === activePlan.id
            ? {
                ...p,
                status: "EXECUTING" as PlanStatus,
                actual_mt5_entry: actualEntry,
                entered_at_wib: getWibIsoTimestamp(),
              }
            : p
        );
        saveLocalPlans(all);
        const updSess = recomputeLocalSessionRollup(session, all);
        saveLocalSessions(loadLocalSessions().map((s) => (s.id === updSess.id ? updSess : s)));
        setSession(updSess);
        setTodayPlans(
          all
            .filter((p) => p.session_id === session.id)
            .sort((a, b) => b.plan_number - a.plan_number)
        );
      }
      setActualEntryInput("");
      showToast("Posisi aktif dicatat — Asisten SL+ mulai mengawal.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleCloseOrSkipPlan = async (
    outcomeStatus: "HIT_TP" | "HIT_SL_PLUS" | "HIT_SL" | "CLOSED_MANUAL" | "SKIPPED",
    customExitPrice?: number
  ) => {
    if (!activePlan || !session) return;
    setActionBusy(true);
    try {
      const dir: 1 | -1 = activePlan.action === "BUY" ? 1 : -1;
      const entry = Number(activePlan.actual_mt5_entry ?? activePlan.signal_entry);
      const slDist = Number(activePlan.sl_distance_usd);
      let exitPx = entry;

      if (outcomeStatus === "HIT_TP") {
        exitPx = Number(activePlan.take_profit);
      } else if (outcomeStatus === "HIT_SL") {
        exitPx = Number(activePlan.stop_loss);
      } else if (outcomeStatus === "HIT_SL_PLUS") {
        exitPx =
          slPlusGuidance?.recommendedSl ??
          round2(entry + dir * slDist * 0.65);
      } else if (outcomeStatus === "CLOSED_MANUAL") {
        exitPx = customExitPrice ?? livePrice ?? entry;
      }

      const pnl =
        outcomeStatus === "SKIPPED"
          ? { pnlIdr: 0, pnlUsc: 0 }
          : calculateTradePnl({
              direction: dir,
              entryPrice: entry,
              exitPrice: exitPx,
              lotSize: Number(activePlan.lot_size),
              accountMode: session.account_mode,
              usdIdrRate: Number(session.usd_idr_rate),
              centContractOz: Number(session.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
              slDistanceUsd: slDist,
            });

      if (storageMode === "supabase") {
        const res = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "close",
            plan_id: activePlan.id,
            status: outcomeStatus,
            realized_pnl_idr: pnl.pnlIdr,
            realized_pnl_usc: pnl.pnlUsc,
            sl_plus_reached:
              outcomeStatus === "HIT_SL_PLUS" ? true : activePlan.sl_plus_reached,
          }),
        });
        if (res.status === 401) {
          setPinRequired(true);
          setPinUnlocked(false);
          return;
        }
        const data = (await res.json()) as {
          plan: StoredTradePlan;
          session: DailySessionRecord;
        };
        setSession(data.session);
        setTodayPlans((prev) =>
          prev.map((p) => (p.id === data.plan.id ? data.plan : p))
        );
      } else {
        const all = loadLocalPlans().map((p) =>
          p.id === activePlan.id
            ? {
                ...p,
                status: outcomeStatus,
                realized_pnl_idr: pnl.pnlIdr,
                realized_pnl_usc: pnl.pnlUsc,
                sl_plus_reached:
                  outcomeStatus === "HIT_SL_PLUS" ? true : p.sl_plus_reached,
                closed_at_wib: getWibIsoTimestamp(),
              }
            : p
        );
        saveLocalPlans(all);
        const updSess = recomputeLocalSessionRollup(session, all);
        saveLocalSessions(loadLocalSessions().map((s) => (s.id === updSess.id ? updSess : s)));
        setSession(updSess);
        setTodayPlans(
          all
            .filter((p) => p.session_id === session.id)
            .sort((a, b) => b.plan_number - a.plan_number)
        );
      }

      setManualCloseMode(false);
      setManualExitInput("");
      lastAlertStageRef.current = "HOLD";
      lastAlertHitRef.current = null;
      showToast(
        outcomeStatus === "SKIPPED"
          ? "Rencana dilewati — bot mencari peluang berikutnya."
          : `Hasil ${outcomeStatus.replace("_", " ")} (${formatIdr(pnl.pnlIdr, true)}) tersimpan & dipelajari bot.`
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleCloseSessionManual = async () => {
    if (!session) return;
    setActionBusy(true);
    try {
      if (storageMode === "supabase") {
        const res = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "close_manual", session_id: session.id }),
        });
        if (res.ok) {
          const d = (await res.json()) as { session: DailySessionRecord };
          setSession(d.session);
        }
      } else {
        const upd: DailySessionRecord = {
          ...session,
          status: "CLOSED_MANUAL",
          locked_at_wib: new Date().toISOString(),
        };
        saveLocalSessions(loadLocalSessions().map((s) => (s.id === upd.id ? upd : s)));
        setSession(upd);
      }
      showToast("Sesi hari ini ditutup. Reset otomatis jam 00:00 WIB.");
    } finally {
      setActionBusy(false);
    }
  };

  // === Setup preview calculations ===
  const setupBalanceNum = Math.max(10_000, Number(balanceIdrStr) || DEFAULT_BALANCE_IDR);
  const setupRateNum = Math.max(1000, Number(usdIdrRateStr) || DEFAULT_USD_IDR_RATE);
  const setupUscPreview = idrToUsc(setupBalanceNum, setupRateNum);
  const setupPreviewSizing = calculateLotSizing({
    accountMode,
    balanceIdr: setupBalanceNum,
    usdIdrRate: setupRateNum,
    centContractOz,
    lotMode,
    riskPerTradeIdr: Math.max(500, Number(riskPerTradeStr) || 3500),
    slDistanceUsd: 5.0,
    tpDistanceUsd: 11.0,
  });

  const dailyTargetPct = session
    ? Math.min(
        100,
        Math.max(
          0,
          (Number(session.net_pnl_idr) /
            Math.max(1, Number(session.daily_profit_target_idr))) *
            100
        )
      )
    : 0;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#0B0D10] pb-[72px] text-[#E6EAF0] md:pb-6">
      <AppNavBar
        livePrice={livePrice}
        tickDir={tickDir}
        streamLive={streamLive}
        rightSlot={
          <button
            type="button"
            onClick={() => {
              const next = !audioEnabled;
              setAudioEnabled(next);
              if (next) playAurumAlert("SIGNAL");
            }}
            aria-label={audioEnabled ? "Matikan notifikasi bunyi" : "Aktifkan notifikasi bunyi"}
            title={audioEnabled ? "Notifikasi bunyi aktif" : "Notifikasi bunyi nonaktif"}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
              audioEnabled
                ? "border-[#D4A853]/45 bg-[#D4A853]/10 text-[#F5D08A]"
                : "border-[#1E242E] bg-[#101318] text-[#8F9AA9]"
            }`}
          >
            {audioEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{audioEnabled ? "Bunyi" : "Senyap"}</span>
          </button>
        }
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-16 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-md border border-[#D4A853]/50 bg-[#151A22]/95 px-4 py-2.5 text-center text-xs font-medium text-[#F5D08A] shadow-lg backdrop-blur">
          {toastMsg}
        </div>
      )}

      {/* Optional Owner PIN Gate Banner */}
      {pinRequired && !pinUnlocked && (
        <div className="mx-auto mt-3 w-full max-w-6xl px-3 sm:px-4">
          <form
            onSubmit={handleUnlockPin}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D4A853]/40 bg-[#151A22] px-4 py-3"
          >
            <div className="flex items-center gap-2 text-xs text-[#E6EAF0]">
              <Lock className="h-4 w-4 text-[#D4A853]" />
              <span>Mode Kunci Pemilik aktif — masukkan PIN untuk mulai sesi atau simpan hasil.</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                placeholder="PIN"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className="h-10 w-28 rounded border border-[#2A3342] bg-[#0B0D10] px-3 font-mono text-sm text-[#E6EAF0] focus:border-[#D4A853] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[40px] rounded bg-[#D4A853] px-4 text-xs font-semibold text-[#0B0D10]"
              >
                Buka
              </button>
            </div>
            {pinError && <div className="w-full text-xs text-[#FCA5A5]">{pinError}</div>}
          </form>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-3 pt-4 sm:px-4">
        {/* === 1. PRE-FLIGHT DAILY READINESS STRIP (1-2s parallel scan) === */}
        <section
          aria-label="Kesiapan pasar hari ini"
          data-testid="preflight-readiness"
          className="rounded-lg border border-[#1E242E] bg-[#101318] p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E242E] pb-2.5">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#D4A853]" />
              <span className="text-xs font-semibold tracking-wide text-[#E6EAF0]">
                Kesiapan Pasar · {formatWibDateLabel(todayWib)}
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px] text-[#5C6777]">
              <span>
                {storageMode === "supabase" ? "Cloud Sync" : "Mode Lokal"}
              </span>
              {scanData && (
                <span>
                  · Scan {(scanData.scanDurationMs / 1000).toFixed(1)} dtk
                </span>
              )}
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {/* Session */}
            <div className="rounded border border-[#1E242E] bg-[#0B0D10] px-3 py-2">
              <div className="text-[10px] font-mono uppercase text-[#5C6777]">Sesi Aktif</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-[#E6EAF0]">
                <span>{scanData?.readiness.sessionName ?? "Memeriksa..."}</span>
                {scanData?.readiness.isKillzone && (
                  <span className="rounded-sm bg-[#D4A853]/15 px-1.5 py-0.5 font-mono text-[9px] text-[#D4A853]">
                    PRIME
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8F9AA9]">
                {scanData?.readiness.sessionLabelId ?? "Mengambil jam likuiditas..."}
              </div>
            </div>

            {/* Live Spread */}
            <div className="rounded border border-[#1E242E] bg-[#0B0D10] px-3 py-2">
              <div className="text-[10px] font-mono uppercase text-[#5C6777]">Spread Swissquote</div>
              <div
                className={`mt-0.5 text-xs font-semibold ${
                  scanData?.readiness.spreadStatus === "WIDE"
                    ? "text-[#F87171]"
                    : "text-[#34D399]"
                }`}
              >
                {scanData?.readiness.spreadLabelId ?? "Memeriksa spread..."}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8F9AA9]">
                {scanData?.readiness.spreadStatus === "WIDE"
                  ? "Bot otomatis menahan entry"
                  : "Aman untuk eksekusi MT5"}
              </div>
            </div>

            {/* Macro 4H/1D & DXY */}
            <div className="rounded border border-[#1E242E] bg-[#0B0D10] px-3 py-2">
              <div className="text-[10px] font-mono uppercase text-[#5C6777]">Tren Makro & DXY</div>
              <div className="mt-0.5 text-xs font-semibold text-[#E6EAF0]">
                {scanData?.readiness.macroLabelId ?? "Menghitung 4H / 1D..."}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[#8F9AA9]">
                {scanData?.readiness.dxyLabelId ?? "Memeriksa korelasi DXY..."}
              </div>
            </div>
          </div>
        </section>

        {/* === 2. MAIN WORKSPACE BY DAILY SESSION STATE === */}
        {sessionLoading ? (
          <div className="space-y-3">
            <div className="h-48 animate-pulse rounded-lg border border-[#1E242E] bg-[#101318]" />
            <div className="h-72 animate-pulse rounded-lg border border-[#1E242E] bg-[#101318]" />
          </div>
        ) : !session ? (
          /* === STATE A: DAILY SETUP ("Mulai Trading Hari Ini") === */
          <section
            data-testid="daily-setup-card"
            className="mx-auto max-w-2xl rounded-lg border border-[#1E242E] bg-[#101318] p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#D4A853]">
                  SESI BARU · {todayWib} WIB
                </div>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#E6EAF0]">
                  Mulai Trading Hari Ini
                </h1>
                <p className="mt-1 text-sm text-[#8F9AA9]">
                  Atur modal & batas harian sekali saja. Bot akan mencari 1 rencana terbaik dalam 1 waktu, menjaga SL tetap tipis, dan mengawal SL+.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-5">
              {/* Account Mode */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#8F9AA9]">
                  1. Mode Akun MT5
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountMode("USC")}
                    className={`min-h-[48px] rounded-md border px-3 py-2 text-left transition-colors ${
                      accountMode === "USC"
                        ? "border-[#D4A853] bg-[#D4A853]/10 text-[#F5D08A]"
                        : "border-[#1E242E] bg-[#0B0D10] text-[#8F9AA9]"
                    }`}
                  >
                    <div className="text-sm font-semibold">USC (Cent)</div>
                    <div className="text-[11px] opacity-80">Rekomendasi modal kecil</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountMode("IDR")}
                    className={`min-h-[48px] rounded-md border px-3 py-2 text-left transition-colors ${
                      accountMode === "IDR"
                        ? "border-[#EF4444]/70 bg-[#EF4444]/10 text-[#FCA5A5]"
                        : "border-[#1E242E] bg-[#0B0D10] text-[#8F9AA9]"
                    }`}
                  >
                    <div className="text-sm font-semibold">IDR (Standard)</div>
                    <div className="text-[11px] opacity-80">Untuk modal besar</div>
                  </button>
                </div>

                {/* Automatic Standard Small-Capital MC Warning */}
                {setupPreviewSizing.standardAccountWarning && (
                  <div
                    data-testid="standard-mc-warning"
                    className="mt-3 rounded-md border border-[#EF4444]/50 bg-[#EF4444]/10 p-3.5 text-xs leading-relaxed text-[#FCA5A5]"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                      <div className="flex-1">
                        <p>{setupPreviewSizing.standardAccountWarning}</p>
                        <button
                          type="button"
                          onClick={() => setAccountMode("USC")}
                          className="mt-2.5 min-h-[36px] rounded bg-[#D4A853] px-3 py-1.5 text-xs font-semibold text-[#0B0D10]"
                        >
                          Pindah ke USC (Cent) Sekarang
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Starting Balance */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="modal-idr"
                    className="text-xs font-semibold uppercase tracking-wider text-[#8F9AA9]"
                  >
                    2. Modal Hari Ini (Rupiah)
                  </label>
                  <span className="font-mono text-xs text-[#D4A853] tabular-nums">
                    ≈ {formatUsc(setupUscPreview)}
                  </span>
                </div>
                <input
                  id="modal-idr"
                  type="number"
                  min={10000}
                  step={10000}
                  value={balanceIdrStr}
                  onChange={(e) => {
                    setBalanceIdrStr(e.target.value);
                    const n = Number(e.target.value);
                    if (n >= 10_000) applyRecommendedTargets(n, setupRateNum);
                  }}
                  className="mt-2 h-12 w-full rounded-md border border-[#2A3342] bg-[#0B0D10] px-3.5 font-mono text-lg font-semibold text-[#E6EAF0] tabular-nums focus:border-[#D4A853] focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[50_000, 100_000, 250_000, 500_000, 1_000_000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setBalanceIdrStr(String(preset));
                        applyRecommendedTargets(preset, setupRateNum);
                      }}
                      className="min-h-[34px] rounded border border-[#1E242E] bg-[#0B0D10] px-2.5 font-mono text-xs text-[#8F9AA9] hover:border-[#2A3342] hover:text-[#E6EAF0]"
                    >
                      {preset >= 1_000_000 ? `${preset / 1_000_000} jt` : `${preset / 1000} rb`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lot Mode */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#8F9AA9]">
                  3. Pengaturan Lot MT5
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setLotMode("DYNAMIC")}
                    className={`min-h-[48px] rounded-md border px-3 py-2 text-left transition-colors ${
                      lotMode === "DYNAMIC"
                        ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#6EE7B7]"
                        : "border-[#1E242E] bg-[#0B0D10] text-[#8F9AA9]"
                    }`}
                  >
                    <div className="text-sm font-semibold">Lot Dinamis</div>
                    <div className="text-[11px] opacity-80">Kunci risiko Rp tetap tipis</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLotMode("FIXED_001")}
                    className={`min-h-[48px] rounded-md border px-3 py-2 text-left transition-colors ${
                      lotMode === "FIXED_001"
                        ? "border-[#D4A853]/60 bg-[#D4A853]/10 text-[#F5D08A]"
                        : "border-[#1E242E] bg-[#0B0D10] text-[#8F9AA9]"
                    }`}
                  >
                    <div className="text-sm font-semibold">Lot Tetap 0,01</div>
                    <div className="text-[11px] opacity-80">Selalu paling kecil</div>
                  </button>
                </div>
              </div>

              {/* Asymmetric Targets (Editable) */}
              <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]">
                    4. Target & Batas Rugi Asimetris
                  </span>
                  <span className="font-mono text-[11px] text-[#34D399]">
                    Rasio {(Math.max(1, Number(dailyProfitTargetStr) || 1) / Math.max(1, Number(dailyLossLimitStr) || 1)).toFixed(1)}× lipat
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5C6777]">
                  Sesi otomatis terkunci begitu salah satu tercapai, lalu reset jam 00:00 WIB.
                </p>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] text-[#8F9AA9]">Risiko / Rencana (Rp)</label>
                    <input
                      type="number"
                      min={500}
                      step={500}
                      value={riskPerTradeStr}
                      onChange={(e) => setRiskPerTradeStr(e.target.value)}
                      className="mt-1 h-11 w-full rounded border border-[#2A3342] bg-[#101318] px-3 font-mono text-sm font-semibold text-[#E6EAF0] tabular-nums focus:border-[#D4A853] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#FCA5A5]">Batas Rugi Harian (Rp)</label>
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      value={dailyLossLimitStr}
                      onChange={(e) => setDailyLossLimitStr(e.target.value)}
                      className="mt-1 h-11 w-full rounded border border-[#EF4444]/40 bg-[#101318] px-3 font-mono text-sm font-semibold text-[#FCA5A5] tabular-nums focus:border-[#EF4444] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#6EE7B7]">Target Profit Harian (Rp)</label>
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      value={dailyProfitTargetStr}
                      onChange={(e) => setDailyProfitTargetStr(e.target.value)}
                      className="mt-1 h-11 w-full rounded border border-[#10B981]/40 bg-[#101318] px-3 font-mono text-sm font-semibold text-[#6EE7B7] tabular-nums focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Optional Broker Calibration (USD/IDR & Cent Contract Oz) */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvancedSetup((v) => !v)}
                  className="flex items-center gap-1.5 text-xs text-[#8F9AA9] hover:text-[#E6EAF0]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Kalibrasi Kurs USD/IDR & Spesifikasi Broker Cent</span>
                  {showAdvancedSetup ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                {showAdvancedSetup && (
                  <div className="mt-2.5 grid grid-cols-1 gap-3 rounded-md border border-[#1E242E] bg-[#0B0D10] p-3.5 sm:grid-cols-2">
                    <div>
                      <label className="text-[11px] text-[#8F9AA9]">Kurs USD / IDR</label>
                      <input
                        type="number"
                        min={10000}
                        step={100}
                        value={usdIdrRateStr}
                        onChange={(e) => setUsdIdrRateStr(e.target.value)}
                        className="mt-1 h-10 w-full rounded border border-[#2A3342] bg-[#101318] px-3 font-mono text-sm text-[#E6EAF0]"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[#8F9AA9]">
                        Contract Size Cent (oz per 1.00 lot)
                      </label>
                      <select
                        value={String(centContractOz)}
                        onChange={(e) => setCentContractOz(Number(e.target.value))}
                        className="mt-1 h-10 w-full rounded border border-[#2A3342] bg-[#101318] px-3 font-mono text-xs text-[#E6EAF0]"
                      >
                        <option value="1">1 oz (Standar: 0,01 lot = 1 USC / $1 — Exness/VT/umum)</option>
                        <option value="10">10 oz (0,01 lot = 10 USC / $1 — broker tertentu)</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={actionBusy}
                onClick={handleStartTodaySession}
                data-testid="start-session-btn"
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-md bg-[#D4A853] px-5 text-sm font-bold text-[#0B0D10] transition-opacity hover:opacity-95 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{actionBusy ? "Menyiapkan Sesi..." : "Mulai Trading Hari Ini"}</span>
              </button>
            </div>
          </section>
        ) : session.status !== "ACTIVE" ? (
          /* === STATE B: HARD DAILY LOCK (Target / Loss / Manual Closed) === */
          <section
            data-testid="hard-daily-lock-card"
            className="mx-auto max-w-2xl rounded-lg border border-[#1E242E] bg-[#101318] p-6"
            style={{
              borderTopWidth: 3,
              borderTopColor:
                session.status === "LOCKED_TARGET"
                  ? "#10B981"
                  : session.status === "LOCKED_LOSS"
                    ? "#EF4444"
                    : "#D4A853",
            }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em]">
              <Lock
                className="h-4 w-4"
                style={{
                  color:
                    session.status === "LOCKED_TARGET"
                      ? "#10B981"
                      : session.status === "LOCKED_LOSS"
                        ? "#EF4444"
                        : "#D4A853",
                }}
              />
              <span
                style={{
                  color:
                    session.status === "LOCKED_TARGET"
                      ? "#34D399"
                      : session.status === "LOCKED_LOSS"
                        ? "#F87171"
                        : "#D4A853",
                }}
              >
                {session.status === "LOCKED_TARGET"
                  ? "TARGET PROFIT HARIAN TERCAPAI — SESI DIKUNCI"
                  : session.status === "LOCKED_LOSS"
                    ? "BATAS RUGI HARIAN TERCAPAI — MODAL TERLINDUNGI"
                    : "SESI HARI INI DITUTUP"}
              </span>
            </div>

            <h2 className="mt-2 text-2xl font-bold text-[#E6EAF0]">
              Rekap {formatWibDateLabel(session.session_date_wib)}
            </h2>
            <p className="mt-1 text-sm text-[#8F9AA9]">
              {session.status === "LOCKED_TARGET"
                ? "Target harian sudah masuk kantong. Tutup MT5, istirahat, dan amankan profitmu dari overtrading."
                : session.status === "LOCKED_LOSS"
                  ? "Disiplin adalah pelindung akun terbaik. Berhenti hari ini mencegah kerugian membesar — besok peluang baru menanti."
                  : "Sesi trading hari ini sudah selesai dicatat."}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3">
                <div className="text-[10px] font-mono uppercase text-[#5C6777]">Hasil Bersih</div>
                <div
                  className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                    Number(session.net_pnl_idr) >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                  }`}
                >
                  {formatIdr(Number(session.net_pnl_idr), true)}
                </div>
                <div className="font-mono text-[11px] text-[#8F9AA9] tabular-nums">
                  {formatUsc(Number(session.net_pnl_usc), true)}
                </div>
              </div>

              <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3">
                <div className="text-[10px] font-mono uppercase text-[#5C6777]">Total Rencana</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#E6EAF0] tabular-nums">
                  {session.total_plans_generated}
                </div>
                <div className="text-[11px] text-[#8F9AA9]">
                  {session.total_executed} masuk · {session.total_skipped} skip
                </div>
              </div>

              <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3">
                <div className="text-[10px] font-mono uppercase text-[#5C6777]">TP / SL+</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#34D399] tabular-nums">
                  {session.count_tp} / {session.count_sl_plus}
                </div>
                <div className="text-[11px] text-[#8F9AA9]">Profit / Impas+</div>
              </div>

              <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3">
                <div className="text-[10px] font-mono uppercase text-[#5C6777]">Hit SL</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#F87171] tabular-nums">
                  {session.count_sl}
                </div>
                <div className="text-[11px] text-[#8F9AA9]">Rugi terkendali</div>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2.5 rounded-md border border-[#D4A853]/30 bg-[#D4A853]/5 px-4 py-3 text-xs text-[#F5D08A]">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                Sesi baru otomatis terbuka pada <strong>00:00 WIB</strong> (tersisa{" "}
                <strong className="font-mono tabular-nums">{resetCountdown}</strong>).
              </span>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link
                href="/history"
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-md bg-[#19202B] px-4 text-xs font-semibold text-[#E6EAF0] hover:bg-[#232D3D]"
              >
                Lihat Riwayat & Belajar
              </Link>
              <Link
                href="/pro"
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-md border border-[#2A3342] px-4 text-xs font-semibold text-[#8F9AA9] hover:text-[#E6EAF0]"
              >
                Lihat Chart Pro
              </Link>
            </div>
          </section>
        ) : (
          /* === STATE C: ACTIVE SESSION (1 Plan at a time + Live Chart) === */
          <div className="space-y-4">
            {/* Daily Session Progress Strip */}
            <section
              data-testid="active-session-bar"
              className="rounded-lg border border-[#1E242E] bg-[#101318] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-[#5C6777]">
                      PnL Hari Ini
                    </span>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span
                        className={`text-base font-bold ${
                          Number(session.net_pnl_idr) >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                        }`}
                      >
                        {formatIdr(Number(session.net_pnl_idr), true)}
                      </span>
                      <span className="text-xs text-[#8F9AA9]">
                        ({formatUsc(Number(session.net_pnl_usc), true)})
                      </span>
                    </div>
                  </div>
                  <div className="hidden h-7 w-px bg-[#1E242E] sm:block" />
                  <div className="flex items-center gap-3 font-mono text-xs text-[#8F9AA9] tabular-nums">
                    <span>
                      Rencana <strong className="text-[#E6EAF0]">{session.total_plans_generated}</strong>
                    </span>
                    <span>
                      TP <strong className="text-[#34D399]">{session.count_tp}</strong>
                    </span>
                    <span>
                      SL+ <strong className="text-[#D4A853]">{session.count_sl_plus}</strong>
                    </span>
                    <span>
                      SL <strong className="text-[#F87171]">{session.count_sl}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="rounded border border-[#1E242E] bg-[#0B0D10] px-2 py-1 font-mono text-[10px] text-[#8F9AA9]">
                    {session.account_mode} · Target +{formatIdr(Number(session.daily_profit_target_idr))} / Batas -{formatIdr(Number(session.daily_loss_limit_idr))}
                  </span>
                  {!activePlan && (
                    <button
                      type="button"
                      onClick={handleCloseSessionManual}
                      disabled={actionBusy}
                      className="min-h-[32px] rounded border border-[#2A3342] px-2.5 text-[11px] text-[#8F9AA9] hover:border-[#EF4444]/50 hover:text-[#FCA5A5]"
                    >
                      Selesai Hari Ini
                    </button>
                  )}
                </div>
              </div>

              {/* Clean progress bar toward Daily Profit Target */}
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1E242E]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(2, dailyTargetPct)}%`,
                    backgroundColor: Number(session.net_pnl_idr) < 0 ? "#EF4444" : "#10B981",
                  }}
                />
              </div>
            </section>

            {/* Two-Column Mobile-First Main Grid: Action Card ON TOP on Mobile, RIGHT on Desktop */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_410px] lg:items-start">
              {/* === ACTION / PLAN / SL+ COLUMN === */}
              <section className="order-1 space-y-4 lg:order-2">
                {!activePlan ? (
                  /* --- SUB-STATE C1: MONITORING / WAITING --- */
                  <div
                    data-testid="waiting-monitor-card"
                    className="rounded-lg border border-[#1E242E] bg-[#101318] p-5"
                    style={{ borderTopWidth: 3, borderTopColor: "#5C6777" }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8F9AA9]">
                        MEMANTAU PASAR · RENCANA #{session.total_plans_generated + 1}
                      </span>
                      <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#10B981]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                        AUTO 45d
                      </span>
                    </div>

                    <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#E6EAF0] sm:text-3xl">
                      TUNGGU DULU
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#A8B2C0]">
                      {budgetHoldMsg ??
                        scanData?.waitReason ??
                        "Bot QUANT V4 sedang memindai 5m, 15m, 1H, dan 4H secara paralel untuk memilihkan 1 setup terbaik."}
                    </p>

                    {budgetHoldMsg && (
                      <div className="mt-3 rounded border border-[#D4A853]/40 bg-[#D4A853]/10 p-3 text-xs text-[#F5D08A]">
                        <strong>Budget SL Guard Aktif:</strong> {budgetHoldMsg}
                      </div>
                    )}

                    {scanError && (
                      <div className="mt-3 rounded border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-xs text-[#FCA5A5]">
                        Gangguan pemindaian: {scanError}
                      </div>
                    )}

                    {/* Multi-Timeframe Scan Radar (5m / 15m / 1H / 4H) */}
                    {scanData?.timeframeSummaries && (
                      <div className="mt-4 divide-y divide-[#1E242E] rounded-md border border-[#1E242E] bg-[#0B0D10]">
                        {scanData.timeframeSummaries.map((row) => (
                          <div
                            key={row.timeframe}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-8 font-mono font-semibold text-[#D4A853]">
                                {row.timeframe}
                              </span>
                              <span className="text-[#8F9AA9]">{row.reason}</span>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[10px] font-semibold ${
                                row.bias === "BULLISH"
                                  ? "text-[#10B981]"
                                  : row.bias === "BEARISH"
                                    ? "text-[#EF4444]"
                                    : "text-[#5C6777]"
                              }`}
                            >
                              {row.bias === "BULLISH"
                                ? "NAIK"
                                : row.bias === "BEARISH"
                                  ? "TURUN"
                                  : "DATAR"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={scanning}
                      onClick={() => runGuidedScan(true)}
                      data-testid="rescan-btn"
                      className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md border border-[#2A3342] bg-[#151A22] px-4 text-sm font-semibold text-[#E6EAF0] transition-colors hover:border-[#D4A853]/60 hover:text-[#F5D08A] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-4 w-4 ${scanning ? "animate-spin" : ""}`} />
                      <span>{scanning ? "Menganalisa 4 Timeframe..." : "Pindai Ulang Sekarang"}</span>
                    </button>
                  </div>
                ) : activePlan.status === "PENDING" ? (
                  /* --- SUB-STATE C2: 1 SINGLE PLAN CARD (PENDING MT5 ENTRY) --- */
                  <div
                    data-testid="single-plan-card"
                    className="rounded-lg border border-[#1E242E] bg-[#101318] p-5"
                    style={{
                      borderTopWidth: 3,
                      borderTopColor: activePlan.action === "BUY" ? "#10B981" : "#EF4444",
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#19202B] px-2 py-0.5 font-mono text-xs font-bold text-[#D4A853]">
                          RENCANA #{activePlan.plan_number}
                        </span>
                        <span className="rounded border border-[#D4A853]/40 bg-[#D4A853]/10 px-2 py-0.5 font-mono text-xs font-bold text-[#F5D08A]">
                          Grade {activePlan.grade}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[#8F9AA9]">
                        {TF_LABEL_ID[activePlan.timeframe]}
                      </span>
                    </div>

                    {/* Big Plain Action Headline */}
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {activePlan.action === "BUY" ? (
                          <ArrowUpRight className="h-8 w-8 text-[#10B981]" />
                        ) : (
                          <ArrowDownRight className="h-8 w-8 text-[#EF4444]" />
                        )}
                        <div>
                          <div
                            className={`text-3xl font-bold tracking-tight ${
                              activePlan.action === "BUY" ? "text-[#10B981]" : "text-[#EF4444]"
                            }`}
                          >
                            {activePlan.action} SEKARANG
                          </div>
                          <div className="text-xs text-[#8F9AA9]">
                            Buka <strong>{TF_LABEL_ID[activePlan.timeframe]}</strong> di MT5 · Keyakinan{" "}
                            <span className="font-mono text-[#E6EAF0]">{activePlan.confidence}%</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Lot Banner with 1-Tap Copy */}
                    <div className="mt-4 flex items-center justify-between rounded-md border border-[#D4A853]/35 bg-[#D4A853]/10 px-3.5 py-2.5">
                      <div>
                        <div className="text-[10px] font-mono uppercase text-[#D4A853]">
                          Ukuran Lot MT5 ({session.account_mode})
                        </div>
                        <div className="font-mono text-lg font-bold text-[#F5D08A] tabular-nums">
                          {Number(activePlan.lot_size).toFixed(2)} lot
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy("lot", Number(activePlan.lot_size).toFixed(2))
                        }
                        className="flex min-h-[40px] items-center gap-1.5 rounded border border-[#D4A853]/50 bg-[#0B0D10]/70 px-3 text-xs font-semibold text-[#F5D08A]"
                      >
                        {copiedKey === "lot" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>Copy Lot</span>
                      </button>
                    </div>

                    {/* ONLY 3 KEY NUMBERS: ENTRY, SL, SINGLE TP (+ 1-Tap Copy!) */}
                    <div className="mt-3 divide-y divide-[#1E242E] rounded-md border border-[#1E242E] bg-[#0B0D10] px-4">
                      <CopyPriceRow
                        itemKey="entry"
                        label="1. Entry (Harga Masuk)"
                        sublabel="Masuk sekitar harga ini di MT5"
                        valueText={Number(activePlan.signal_entry).toFixed(2)}
                        copyValue={Number(activePlan.signal_entry).toFixed(2)}
                        accentColor="#E6EAF0"
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                      <CopyPriceRow
                        itemKey="sl"
                        label="2. SL (Batas Rugi)"
                        sublabel={`Jarak $${Number(activePlan.sl_distance_usd).toFixed(2)} · Anti-MC`}
                        valueText={Number(activePlan.stop_loss).toFixed(2)}
                        copyValue={Number(activePlan.stop_loss).toFixed(2)}
                        accentColor="#EF4444"
                        rightExtra={`-${formatIdr(Number(activePlan.est_risk_idr))} (${formatUsc(-idrToUsc(Number(activePlan.est_risk_idr), Number(session.usd_idr_rate)))})`}
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                      <CopyPriceRow
                        itemKey="tp"
                        label="3. TP (1 Target Tunggal)"
                        sublabel={`Rasio 1 : ${(Math.abs(Number(activePlan.take_profit) - Number(activePlan.signal_entry)) / Math.max(0.5, Number(activePlan.sl_distance_usd))).toFixed(2)}R`}
                        valueText={Number(activePlan.take_profit).toFixed(2)}
                        copyValue={Number(activePlan.take_profit).toFixed(2)}
                        accentColor="#10B981"
                        rightExtra={`+${formatIdr(Number(activePlan.est_reward_idr))} (${formatUsc(idrToUsc(Number(activePlan.est_reward_idr), Number(session.usd_idr_rate)), true)})`}
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                    </div>

                    {/* Optional actual MT5 entry override */}
                    <div className="mt-4">
                      <label className="text-[11px] text-[#8F9AA9]">
                        Harga entry aktual di MT5 (opsional — kosongkan jika sama)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder={Number(activePlan.signal_entry).toFixed(2)}
                        value={actualEntryInput}
                        onChange={(e) => setActualEntryInput(e.target.value)}
                        className="mt-1 h-11 w-full rounded-md border border-[#2A3342] bg-[#0B0D10] px-3 font-mono text-sm text-[#E6EAF0] placeholder:text-[#5C6777] focus:border-[#D4A853] focus:outline-none"
                      />
                    </div>

                    {/* Primary 1-Tap MT5 Sync CTA + Skip */}
                    <div className="mt-4 space-y-2.5">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleConfirmEntry}
                        data-testid="confirm-entry-btn"
                        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-md bg-[#10B981] px-4 text-sm font-bold text-[#051811] transition-opacity hover:opacity-95 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Saya Sudah Entry di MT5</span>
                      </button>

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleCloseOrSkipPlan("SKIPPED")}
                        data-testid="skip-plan-btn"
                        className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-[#1E242E] bg-[#0B0D10] px-4 text-xs font-medium text-[#8F9AA9] hover:border-[#2A3342] hover:text-[#E6EAF0]"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        <span>Lewati Rencana (Skip)</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  /* --- SUB-STATE C3: LIVE POSITION GUARDIAN & SL+ ASSISTANT --- */
                  <div
                    data-testid="executing-sl-plus-card"
                    className="rounded-lg border border-[#1E242E] bg-[#101318] p-5"
                    style={{
                      borderTopWidth: 3,
                      borderTopColor:
                        slPlusGuidance?.stage === "SL_PLUS"
                          ? "#D4A853"
                          : slPlusGuidance?.stage === "BE_PLUS"
                            ? "#FACC15"
                            : "#3B82F6",
                    }}
                  >
                    {/* Quick Hit Confirmation Banner */}
                    {slPlusGuidance?.hitAlert && (
                      <div
                        data-testid="level-hit-banner"
                        className={`mb-4 rounded-md border p-3.5 text-xs font-medium ${
                          slPlusGuidance.hitAlert === "TP"
                            ? "border-[#10B981]/60 bg-[#10B981]/15 text-[#6EE7B7]"
                            : slPlusGuidance.hitAlert === "SL_PLUS"
                              ? "border-[#D4A853]/60 bg-[#D4A853]/15 text-[#F5D08A]"
                              : "border-[#EF4444]/60 bg-[#EF4444]/15 text-[#FCA5A5]"
                        }`}
                      >
                        {slPlusGuidance.hitAlertMessage}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#19202B] px-2 py-0.5 font-mono text-xs font-bold text-[#D4A853]">
                          RENCANA #{activePlan.plan_number} · AKTIF
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-xs font-bold ${
                            activePlan.action === "BUY"
                              ? "bg-[#10B981]/15 text-[#34D399]"
                              : "bg-[#EF4444]/15 text-[#F87171]"
                          }`}
                        >
                          {activePlan.action} {Number(activePlan.lot_size).toFixed(2)} lot
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[#8F9AA9]">
                        {activePlan.timeframe}
                      </span>
                    </div>

                    {/* Floating PnL Live Telemetry */}
                    {slPlusGuidance && (
                      <div className="mt-4 rounded-md border border-[#1E242E] bg-[#0B0D10] p-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs text-[#8F9AA9]">Floating Live</span>
                          <span
                            className={`font-mono text-sm font-semibold tabular-nums ${
                              slPlusGuidance.currentR >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                            }`}
                          >
                            {slPlusGuidance.currentR >= 0 ? "+" : ""}
                            {slPlusGuidance.currentR.toFixed(2)}R
                          </span>
                        </div>
                        <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
                          <span
                            className={`text-2xl font-bold ${
                              slPlusGuidance.floatingPnlIdr >= 0
                                ? "text-[#34D399]"
                                : "text-[#F87171]"
                            }`}
                          >
                            {formatIdr(slPlusGuidance.floatingPnlIdr, true)}
                          </span>
                          <span className="text-xs text-[#8F9AA9]">
                            {formatUsc(slPlusGuidance.floatingPnlUsc, true)}
                          </span>
                        </div>

                        {/* Visual SL -> Entry -> BE+ -> SL+ -> TP progress meter */}
                        <div className="mt-3">
                          <div className="flex justify-between font-mono text-[10px] text-[#5C6777]">
                            <span>SL {Number(activePlan.stop_loss).toFixed(1)}</span>
                            <span>Entry {Number(activePlan.actual_mt5_entry ?? activePlan.signal_entry).toFixed(1)}</span>
                            <span>TP {Number(activePlan.take_profit).toFixed(1)}</span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#1E242E]">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.min(100, Math.max(4, ((slPlusGuidance.currentR + 1) / 3.2) * 100))}%`,
                                backgroundColor:
                                  slPlusGuidance.stage === "SL_PLUS"
                                    ? "#D4A853"
                                    : slPlusGuidance.currentR >= 0
                                      ? "#10B981"
                                      : "#EF4444",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* === ASISTEN SL+ LIVE GUIDANCE CARD === */}
                    {slPlusGuidance && (
                      <div
                        data-testid="sl-plus-guidance"
                        className={`mt-4 rounded-md border p-4 ${
                          slPlusGuidance.stage === "SL_PLUS"
                            ? "border-[#D4A853]/60 bg-[#D4A853]/12"
                            : slPlusGuidance.stage === "BE_PLUS"
                              ? "border-[#FACC15]/55 bg-[#FACC15]/10"
                              : "border-[#1E242E] bg-[#0B0D10]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-sm px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider ${
                              slPlusGuidance.stage === "SL_PLUS"
                                ? "bg-[#D4A853] text-[#0B0D10]"
                                : slPlusGuidance.stage === "BE_PLUS"
                                  ? "bg-[#FACC15] text-[#0B0D10]"
                                  : "bg-[#19202B] text-[#CBD5E1]"
                            }`}
                          >
                            {slPlusGuidance.badgeText}
                          </span>
                          <span className="font-mono text-[10px] text-[#8F9AA9]">
                            Asisten SL+
                          </span>
                        </div>

                        <div className="mt-2 text-lg font-bold text-[#E6EAF0]">
                          {slPlusGuidance.headline}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">
                          {slPlusGuidance.detail}
                        </p>

                        {slPlusGuidance.recommendedSl !== null && (
                          <div className="mt-3 flex items-center justify-between gap-2 rounded border border-[#2A3342] bg-[#0B0D10] px-3 py-2">
                            <div>
                              <div className="text-[10px] font-mono uppercase text-[#8F9AA9]">
                                Angka SL Baru di MT5
                              </div>
                              <div className="font-mono text-xl font-bold text-[#F5D08A] tabular-nums">
                                {slPlusGuidance.recommendedSl.toFixed(2)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  "slplus",
                                  slPlusGuidance.recommendedSl!.toFixed(2)
                                )
                              }
                              className="flex min-h-[44px] items-center gap-1.5 rounded bg-[#D4A853] px-3.5 text-xs font-bold text-[#0B0D10]"
                            >
                              {copiedKey === "slplus" ? (
                                <Check className="h-4 w-4" />
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                              <span>Copy SL+</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* === COMPLETE PLAN & CONTINUE TO NEXT PLAN === */}
                    <div className="mt-5 border-t border-[#1E242E] pt-4">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#8F9AA9]">
                        Posisi sudah tertutup di MT5? Catat hasilnya:
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleCloseOrSkipPlan("HIT_TP")}
                          data-testid="close-hit-tp"
                          className="min-h-[48px] rounded-md border border-[#10B981]/60 bg-[#10B981]/15 px-3 text-xs font-bold text-[#34D399] hover:bg-[#10B981]/25"
                        >
                          Hit TP
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleCloseOrSkipPlan("HIT_SL_PLUS")}
                          data-testid="close-hit-sl-plus"
                          className="min-h-[48px] rounded-md border border-[#D4A853]/60 bg-[#D4A853]/15 px-3 text-xs font-bold text-[#F5D08A] hover:bg-[#D4A853]/25"
                        >
                          Hit SL+ / BE+
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleCloseOrSkipPlan("HIT_SL")}
                          data-testid="close-hit-sl"
                          className="min-h-[48px] rounded-md border border-[#EF4444]/60 bg-[#EF4444]/15 px-3 text-xs font-bold text-[#FCA5A5] hover:bg-[#EF4444]/25"
                        >
                          Hit SL
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => {
                            setManualCloseMode((v) => !v);
                            if (livePrice) setManualExitInput(livePrice.toFixed(2));
                          }}
                          data-testid="close-manual-toggle"
                          className="min-h-[48px] rounded-md border border-[#2A3342] bg-[#151A22] px-3 text-xs font-semibold text-[#CBD5E1] hover:border-[#8F9AA9]"
                        >
                          Tutup Manual
                        </button>
                      </div>

                      {manualCloseMode && (
                        <div className="mt-3 flex items-center gap-2 rounded-md border border-[#2A3342] bg-[#0B0D10] p-2.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="Harga tutup MT5"
                            value={manualExitInput}
                            onChange={(e) => setManualExitInput(e.target.value)}
                            className="h-10 flex-1 rounded border border-[#1E242E] bg-[#101318] px-3 font-mono text-sm text-[#E6EAF0]"
                          />
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => {
                              const px = Number(manualExitInput.replace(",", "."));
                              handleCloseOrSkipPlan(
                                "CLOSED_MANUAL",
                                Number.isFinite(px) && px > 100 ? px : undefined
                              );
                            }}
                            className="min-h-[40px] rounded bg-[#E6EAF0] px-4 text-xs font-bold text-[#0B0D10]"
                          >
                            Simpan
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Collapsible Today's Sequential Plan Log */}
                {todayPlans.length > 0 && (
                  <div className="rounded-lg border border-[#1E242E] bg-[#101318]">
                    <button
                      type="button"
                      onClick={() => setShowPlanHistoryDrawer((v) => !v)}
                      className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-[#CBD5E1]"
                    >
                      <span>Daftar Rencana Hari Ini ({todayPlans.length})</span>
                      {showPlanHistoryDrawer ? (
                        <ChevronUp className="h-4 w-4 text-[#8F9AA9]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#8F9AA9]" />
                      )}
                    </button>
                    {showPlanHistoryDrawer && (
                      <div className="divide-y divide-[#1E242E] border-t border-[#1E242E] px-4">
                        {todayPlans.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 py-2.5 text-xs"
                          >
                            <div>
                              <span className="font-mono font-bold text-[#D4A853]">
                                #{p.plan_number}
                              </span>{" "}
                              <span
                                className={
                                  p.action === "BUY" ? "text-[#34D399]" : "text-[#F87171]"
                                }
                              >
                                {p.action}
                              </span>{" "}
                              <span className="font-mono text-[#8F9AA9]">{p.timeframe}</span>
                              <div className="text-[10px] text-[#5C6777]">
                                {formatWibDateTime(p.created_at_wib)}
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              <div className="text-[11px] font-semibold text-[#E6EAF0]">
                                {p.status.replace("_", " ")}
                              </div>
                              {p.realized_pnl_idr !== null && p.status !== "SKIPPED" && (
                                <div
                                  className={`text-[11px] ${
                                    Number(p.realized_pnl_idr) >= 0
                                      ? "text-[#34D399]"
                                      : "text-[#F87171]"
                                  }`}
                                >
                                  {formatIdr(Number(p.realized_pnl_idr), true)}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* === CLEAN CANDLESTICK CHART COLUMN (1 Entry, 1 SL, 1 TP + SL+) === */}
              <section className="order-2 lg:order-1">
                <div className="overflow-hidden rounded-lg border border-[#1E242E] bg-[#0B0D10]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E242E] bg-[#101318] px-3 py-2">
                    <div className="flex items-center gap-2 text-xs text-[#8F9AA9]">
                      <TrendingUp className="h-3.5 w-3.5 text-[#D4A853]" />
                      <span>
                        {activePlan
                          ? `Chart Rencana #${activePlan.plan_number} (${TF_LABEL_ID[activePlan.timeframe]})`
                          : "Grafik Candlestick Live"}
                      </span>
                    </div>
                    <div className="flex rounded border border-[#1E242E] bg-[#0B0D10] p-0.5 text-[11px] font-mono">
                      {(["5m", "15m", "1H", "4H"] as const).map((tf) => (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => setChartTf(tf)}
                          className={`min-h-[30px] rounded px-2.5 transition-colors ${
                            chartTf === tf
                              ? "bg-[#19202B] text-[#D4A853]"
                              : "text-[#8F9AA9] hover:text-[#E6EAF0]"
                          }`}
                        >
                          {tf}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="h-[44dvh] min-h-[320px] lg:h-[600px]">
                    <CandlestickChart
                      candles={chartCandles}
                      latestBar={latestBar}
                      analysis={chartAnalysisWithActivePlan}
                      timeframe={chartTf}
                      visibility={GUIDED_CHART_VISIBILITY}
                      focusedZoneId={null}
                      isLoading={chartLoading}
                      singleTpOnly
                      recommendedSlPlus={slPlusGuidance?.recommendedSl ?? null}
                    />
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      <footer className="mx-auto mt-6 w-full max-w-6xl px-3 text-[11px] leading-relaxed text-[#5C6777] sm:px-4">
        AURUM QUANT V4 adalah asisten analisa teknikal & manajemen risiko pribadi untuk eksekusi manual di MT5 — bukan jaminan profit. Selalu pasang SL dan patuhi batas rugi harian.
      </footer>
    </div>
  );
}
