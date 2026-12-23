"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  HelpCircle,
  Lock,
  PauseCircle,
  Pencil,
  Play,
  Radio,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppNavBar from "./AppNavBar";
import InfoTooltip from "./InfoTooltip";
import {
  loadLocalPlans,
  loadLocalSessions,
  recomputeLocalSessionRollup,
  saveLocalPlans,
  saveLocalSessions,
} from "@/lib/localFallbackStore";
import {
  buildNativeDailyDefaults,
  calculateLotSizing,
  calculateTradePnl,
  DEFAULT_BALANCE_DEMO_USD,
  DEFAULT_BALANCE_IDR,
  DEFAULT_BALANCE_USC,
  DEFAULT_CENT_CONTRACT_OZ,
  DEFAULT_USD_IDR_RATE,
  evaluateSlPlusGuidance,
  formatIdr,
  formatNativeAmount,
  formatUsc,
  formatUsd,
  idrToUsc,
  round2,
  roundIdr,
  uscToIdr,
  usdToIdr,
} from "@/lib/lotSizing";
import { TF_TO_SECONDS } from "@/lib/marketData";
import { emitInAppNotification } from "@/lib/notificationBus";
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
  formatWibClock,
  formatWibDateLabel,
  formatWibDateTime,
  getWibDateString,
  getWibIsoTimestamp,
  getWibSessionSchedule,
} from "@/lib/wibTime";

const CandlestickChart = dynamic(() => import("./CandlestickChart"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#09090B] font-mono text-xs text-[#71717A]">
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

const ACCOUNT_MODES: { id: AccountMode; label: string; short: string }[] = [
  { id: "USC", label: "USC (Cent)", short: "USC" },
  { id: "IDR", label: "IDR (Standard)", short: "IDR" },
  { id: "DEMO_USD", label: "Demo USD", short: "Demo USD" },
];

const BALANCE_PRESETS: Record<AccountMode, { label: string; value: number }[]> = {
  USC: [
    { label: "200 USC", value: 200 },
    { label: "500 USC", value: 500 },
    { label: "1.000 USC", value: 1000 },
    { label: "2.000 USC", value: 2000 },
  ],
  IDR: [
    { label: "Rp 500 rb", value: 500_000 },
    { label: "Rp 1 jt", value: 1_000_000 },
    { label: "Rp 2 jt", value: 2_000_000 },
    { label: "Rp 5 jt", value: 5_000_000 },
  ],
  DEMO_USD: [
    { label: "$500", value: 500 },
    { label: "$1.000", value: 1_000 },
    { label: "$5.000", value: 5_000 },
    { label: "$10.000", value: 10_000 },
  ],
};

const BROKER_GUIDE_SEEN_KEY = "aurum_usc_broker_guide_seen";

function getSessionNativeMetrics(session: DailySessionRecord) {
  const rate = Math.max(1000, Number(session.usd_idr_rate) || DEFAULT_USD_IDR_RATE);
  const mode = session.account_mode;

  if (mode === "DEMO_USD") {
    const balance = Number(
      session.starting_balance_usd ?? Number(session.starting_balance_usc) / 100
    );
    const pnl = Number(session.net_pnl_usd ?? Number(session.net_pnl_usc) / 100);
    const target = Number(
      session.daily_profit_target_native ?? Number(session.daily_profit_target_idr) / rate
    );
    const loss = Number(
      session.daily_loss_limit_native ?? Number(session.daily_loss_limit_idr) / rate
    );
    const risk = Number(
      session.risk_per_trade_native ?? Number(session.risk_per_trade_idr) / rate
    );
    return {
      balance,
      pnl,
      target,
      loss,
      risk,
      balanceLabel: formatUsd(balance),
      pnlLabel: formatUsd(pnl, true),
      pnlSubLabel: "Mode Latihan",
      targetLabel: formatUsd(target),
      lossLabel: formatUsd(loss),
      riskUsd: risk,
      targetUsd: target,
      balanceUsd: balance,
    };
  }

  if (mode === "USC") {
    const balance = Number(session.starting_balance_usc);
    const pnl = Number(session.net_pnl_usc);
    const target = Number(
      session.daily_profit_target_native ??
        idrToUsc(Number(session.daily_profit_target_idr), rate)
    );
    const loss = Number(
      session.daily_loss_limit_native ??
        idrToUsc(Number(session.daily_loss_limit_idr), rate)
    );
    const risk = Number(
      session.risk_per_trade_native ??
        idrToUsc(Number(session.risk_per_trade_idr), rate)
    );
    return {
      balance,
      pnl,
      target,
      loss,
      risk,
      balanceLabel: formatUsc(balance),
      pnlLabel: formatUsc(pnl, true),
      pnlSubLabel: `≈ ${formatIdr(Number(session.net_pnl_idr), true)}`,
      targetLabel: formatUsc(target),
      lossLabel: formatUsc(loss),
      riskUsd: risk / 100,
      targetUsd: target / 100,
      balanceUsd: balance / 100,
    };
  }

  const balance = Number(session.starting_balance_idr);
  const pnl = Number(session.net_pnl_idr);
  const target = Number(session.daily_profit_target_idr);
  const loss = Number(session.daily_loss_limit_idr);
  const risk = Number(session.risk_per_trade_idr);
  return {
    balance,
    pnl,
    target,
    loss,
    risk,
    balanceLabel: formatIdr(balance),
    pnlLabel: formatIdr(pnl, true),
    pnlSubLabel: null,
    targetLabel: formatIdr(target),
    lossLabel: formatIdr(loss),
    riskUsd: risk / rate,
    targetUsd: target / rate,
    balanceUsd: balance / rate,
  };
}

function CopyLevelRow({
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
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#FAFAFA]">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <span>{label}</span>
        </div>
        <div className="mt-0.5 pl-4 text-[11px] text-[#71717A]">{sublabel}</div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <div className="text-right">
          <div
            className="font-mono text-lg font-bold tabular-nums tracking-tight"
            style={{ color: accentColor }}
          >
            {valueText}
          </div>
          {rightExtra && (
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#A1A1AA]">
              {rightExtra}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => onCopy(itemKey, copyValue)}
          aria-label={`Salin ${label}`}
          data-testid={`copy-${itemKey}`}
          className={`flex h-9 w-9 items-center justify-center rounded-md border transition-colors ${
            isCopied
              ? "border-[#00C087] bg-[#00C087]/15 text-[#00C087]"
              : "border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA]"
          }`}
        >
          {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export default function GuidedTradingWorkspace() {
  // === Core session state ===
  const [todayWib, setTodayWib] = useState<string>(() => getWibDateString());
  const [resetCountdown, setResetCountdown] = useState<string>(() =>
    formatCountdownToWibReset()
  );
  const [sessionSchedule, setSessionSchedule] = useState(() =>
    getWibSessionSchedule()
  );
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("supabase");
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [session, setSession] = useState<DailySessionRecord | null>(null);
  const [todayPlans, setTodayPlans] = useState<StoredTradePlan[]>([]);
  const [reconfiguring, setReconfiguring] = useState<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // === Optional PIN lock state ===
  const [pinRequired, setPinRequired] = useState<boolean>(false);
  const [pinUnlocked, setPinUnlocked] = useState<boolean>(true);
  const [pinInput, setPinInput] = useState<string>("");
  const [pinError, setPinError] = useState<string | null>(null);

  // === 3-Mode Setup Form ===
  const [accountMode, setAccountMode] = useState<AccountMode>("USC");
  const [balanceNativeStr, setBalanceNativeStr] = useState<string>(
    String(DEFAULT_BALANCE_USC)
  );
  const [riskNativeStr, setRiskNativeStr] = useState<string>("18");
  const [lossLimitNativeStr, setLossLimitNativeStr] = useState<string>("40");
  const [profitTargetNativeStr, setProfitTargetNativeStr] = useState<string>("125");
  const [usdIdrRateStr, setUsdIdrRateStr] = useState<string>(
    String(DEFAULT_USD_IDR_RATE)
  );
  const [centContractOz, setCentContractOz] = useState<number>(
    DEFAULT_CENT_CONTRACT_OZ
  );
  const [lotMode, setLotMode] = useState<LotMode>("DYNAMIC");
  const [showBrokerSettings, setShowBrokerSettings] = useState<boolean>(false);
  const [showBrokerCalGuide, setShowBrokerCalGuide] = useState<boolean>(false);

  // === Autonomous Live Radar & Feed state ===
  const [scanData, setScanData] = useState<GuidedScanResponse | null>(null);
  const [lastCheckedClock, setLastCheckedClock] = useState<string>("");
  const [scanError, setScanError] = useState<string | null>(null);
  const [budgetHoldMsg, setBudgetHoldMsg] = useState<string | null>(null);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [tickDir, setTickDir] = useState<"up" | "down" | "flat">("flat");
  const [streamLive, setStreamLive] = useState<boolean>(false);

  // === Embedded chart state ===
  const [chartTf, setChartTf] = useState<Timeframe>("15m");
  const [chartCandles, setChartCandles] = useState<Candle[]>([]);
  const [latestBar, setLatestBar] = useState<Candle | null>(null);
  const [chartAnalysis, setChartAnalysis] = useState<AnalysisResult | null>(null);
  const [chartLoading, setChartLoading] = useState<boolean>(true);

  // === Execution & Quick-Edit controls ===
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [actualEntryInput, setActualEntryInput] = useState<string>("");
  const [manualCloseMode, setManualCloseMode] = useState<boolean>(false);
  const [manualExitInput, setManualExitInput] = useState<string>("");
  const [showTodayPlans, setShowTodayPlans] = useState<boolean>(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<PlanStatus>("HIT_TP");
  const [editEntryStr, setEditEntryStr] = useState<string>("");
  const [editExitStr, setEditExitStr] = useState<string>("");

  const prevPriceRef = useRef<number | null>(null);
  const candlesRef = useRef<Candle[]>([]);
  const todayPlansRef = useRef<StoredTradePlan[]>([]);
  const lastAlertStageRef = useRef<string>("HOLD");
  const lastAlertHitRef = useRef<string | null>(null);
  const slPlusPersistedRef = useRef<string | null>(null);
  const lastCreatedSigKeyRef = useRef<string | null>(null);
  const scanInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    todayPlansRef.current = todayPlans;
  }, [todayPlans]);

  const activePlan = useMemo(
    () =>
      todayPlans.find((p) => p.status === "PENDING" || p.status === "EXECUTING") ??
      null,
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
      showToast(`Disalin: ${val}`);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
    },
    [showToast]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (accountMode === "USC" && !localStorage.getItem(BROKER_GUIDE_SEEN_KEY)) {
      setShowBrokerCalGuide(true);
    }
  }, [accountMode]);

  const dismissBrokerGuide = () => {
    setShowBrokerCalGuide(false);
    if (typeof window !== "undefined") {
      localStorage.setItem(BROKER_GUIDE_SEEN_KEY, "1");
    }
  };

  const applyDefaultsForModeAndBalance = useCallback(
    (mode: AccountMode, balance: number) => {
      const d = buildNativeDailyDefaults(mode, balance);
      setBalanceNativeStr(String(d.balanceNative));
      setRiskNativeStr(String(d.riskPerTrade));
      setLossLimitNativeStr(String(d.dailyLossLimit));
      setProfitTargetNativeStr(String(d.dailyProfitTarget));
    },
    []
  );

  const handleSwitchAccountMode = (nextMode: AccountMode) => {
    setAccountMode(nextMode);
    const defaultBal =
      nextMode === "USC"
        ? DEFAULT_BALANCE_USC
        : nextMode === "DEMO_USD"
          ? DEFAULT_BALANCE_DEMO_USD
          : DEFAULT_BALANCE_IDR;
    applyDefaultsForModeAndBalance(nextMode, defaultBal);
  };

  const hydrateFormFromConfig = useCallback(
    (cfg: DailySessionRecord | null) => {
      if (!cfg) {
        setAccountMode("USC");
        applyDefaultsForModeAndBalance("USC", DEFAULT_BALANCE_USC);
        return;
      }
      const mode: AccountMode =
        cfg.account_mode === "IDR" || cfg.account_mode === "DEMO_USD"
          ? cfg.account_mode
          : "USC";
      setAccountMode(mode);
      setCentContractOz(Number(cfg.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ);
      setLotMode(cfg.lot_mode === "FIXED_001" ? "FIXED_001" : "DYNAMIC");

      const m = getSessionNativeMetrics(cfg);
      setBalanceNativeStr(
        String(mode === "DEMO_USD" ? round2(m.balance) : Math.round(m.balance))
      );
      setRiskNativeStr(
        String(mode === "DEMO_USD" ? round2(m.risk) : Math.round(m.risk))
      );
      setLossLimitNativeStr(
        String(mode === "DEMO_USD" ? round2(m.loss) : Math.round(m.loss))
      );
      setProfitTargetNativeStr(
        String(mode === "DEMO_USD" ? round2(m.target) : Math.round(m.target))
      );
    },
    [applyDefaultsForModeAndBalance]
  );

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
        hydrateFormFromConfig(data.session ?? data.lastConfig ?? null);
      } else {
        const localSessions = loadLocalSessions();
        const localPlans = loadLocalPlans();
        const todaySess =
          localSessions.find((s) => s.session_date_wib === wibDate) ?? null;
        setSession(todaySess);
        setTodayPlans(
          todaySess
            ? localPlans
                .filter((p) => p.session_id === todaySess.id)
                .sort((a, b) => b.plan_number - a.plan_number)
            : []
        );
        hydrateFormFromConfig(todaySess ?? localSessions[0] ?? null);
      }
    } catch {
      setStorageMode("local");
    } finally {
      setSessionLoading(false);
    }
  }, [hydrateFormFromConfig]);

  useEffect(() => {
    loadSessionState();
  }, [loadSessionState]);

  useEffect(() => {
    const id = setInterval(() => {
      const nowWibDate = getWibDateString();
      setResetCountdown(formatCountdownToWibReset());
      setSessionSchedule(getWibSessionSchedule());
      if (nowWibDate !== todayWib) {
        setTodayWib(nowWibDate);
        setReconfiguring(false);
        loadSessionState();
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [todayWib, loadSessionState]);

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
          const parsed = JSON.parse(raw) as {
            data?: { idxPx?: string; ts?: string }[];
          };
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
        const res = await fetch(`/api/quote?tf=${chartTf}&bar=0`, {
          cache: "no-store",
        });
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
  }, [chartTf, applyLiveTick]);

  // === Create sequential 1-at-a-time plan with Daily Target slice cap & Duplicate Signal Guard ===
  const createSequentialPlanFromScan = useCallback(
    async (
      sess: DailySessionRecord,
      candidate: NonNullable<GuidedScanResponse["bestCandidate"]>
    ) => {
      const sigKey = `${sess.id}-${candidate.timeframe}-${candidate.signalTime}-${candidate.action}`;
      if (lastCreatedSigKeyRef.current === sigKey) return;

      // Never recreate an already-skipped or already-executed signal with the same Entry/SL!
      const alreadySeenToday = todayPlansRef.current.some(
        (p) =>
          p.timeframe === candidate.timeframe &&
          p.action === candidate.action &&
          Math.abs(Number(p.signal_entry) - candidate.entry) < 0.75 &&
          Math.abs(Number(p.stop_loss) - candidate.stopLoss) < 0.75
      );
      if (alreadySeenToday) {
        lastCreatedSigKeyRef.current = sigKey;
        return;
      }

      const metrics = getSessionNativeMetrics(sess);
      const sizing = calculateLotSizing({
        accountMode: sess.account_mode,
        balanceIdr: Number(sess.starting_balance_idr),
        balanceUsd: metrics.balanceUsd,
        usdIdrRate: Number(sess.usd_idr_rate),
        centContractOz: Number(sess.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
        lotMode: sess.lot_mode,
        riskPerTradeIdr: Number(sess.risk_per_trade_idr),
        riskPerTradeUsd: metrics.riskUsd,
        dailyProfitTargetUsd: metrics.targetUsd > 0 ? metrics.targetUsd : undefined,
        slDistanceUsd: candidate.slDistanceUsd,
        tpDistanceUsd: candidate.tpDistanceUsd,
      });

      if (sizing.blockedByBudget) {
        setBudgetHoldMsg(sizing.budgetBlockReason);
        return;
      }
      setBudgetHoldMsg(null);
      lastCreatedSigKeyRef.current = sigKey;

      const announceSignal = () => {
        emitInAppNotification({
          kind: "SIGNAL",
          title: `Sinyal ${candidate.action} XAU/USD · ${candidate.timeframe} (Grade ${candidate.grade})`,
          subtitle: `Entry ${candidate.entry.toFixed(2)} · SL ${candidate.stopLoss.toFixed(2)} · TP ${candidate.takeProfit.toFixed(2)} · Lot ${sizing.lotSize.toFixed(2)}`,
          actionHref: "/trade",
          actionLabel: "Lihat",
          playSound: true,
        });
      };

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
            est_risk_usd: sizing.estRiskUsd,
            est_reward_usd: sizing.estRewardUsd,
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
            plan: StoredTradePlan | null;
            session: DailySessionRecord;
            already_active?: boolean;
            duplicate_skipped?: boolean;
          };
          if (data.duplicate_skipped || !data.plan) {
            return;
          }
          setSession(data.session);
          setTodayPlans((prev) =>
            prev.some((p) => p.id === data.plan!.id) ? prev : [data.plan!, ...prev]
          );
          setChartTf(candidate.timeframe);
          candlesRef.current = candidate.candles;
          setChartCandles(candidate.candles);
          setChartAnalysis(candidate.analysis);
          if (!data.already_active) {
            announceSignal();
          }
        }
      } else {
        const allPlans = loadLocalPlans();
        if (
          allPlans.some(
            (p) =>
              p.session_id === sess.id &&
              (p.status === "PENDING" || p.status === "EXECUTING")
          )
        ) {
          return;
        }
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
          est_risk_usd: sizing.estRiskUsd,
          est_reward_usd: sizing.estRewardUsd,
          sl_plus_reached: false,
          status: "PENDING",
          realized_pnl_idr: null,
          realized_pnl_usc: null,
          realized_pnl_usd: null,
          feature_snapshot: candidate.featureSnapshot,
          entered_at_wib: null,
          closed_at_wib: null,
        };
        const updatedPlans = [newPlan, ...allPlans];
        saveLocalPlans(updatedPlans);
        const updatedSess = recomputeLocalSessionRollup(sess, updatedPlans);
        saveLocalSessions(
          loadLocalSessions().map((s) => (s.id === updatedSess.id ? updatedSess : s))
        );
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
        announceSignal();
      }
    },
    [storageMode]
  );

  // === Autonomous Continuous Radar Scanner (Zero manual refresh needed) ===
  const runGuidedScan = useCallback(
    async (allowCreatePlan: boolean) => {
      if (scanInFlightRef.current) return;
      scanInFlightRef.current = true;
      setScanError(null);
      try {
        const res = await fetch("/api/guided-scan", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as GuidedScanResponse;
        setScanData(data);
        setLastCheckedClock(formatWibClock(new Date(), true));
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
        setScanError(
          e instanceof Error
            ? e.message
            : "Koneksi terganggu, mencoba ulang otomatis..."
        );
      } finally {
        scanInFlightRef.current = false;
      }
    },
    [session, activePlan, pinUnlocked, createSequentialPlanFromScan]
  );

  const shouldMonitor = Boolean(
    session && session.status === "ACTIVE" && !activePlan && !reconfiguring
  );

  useEffect(() => {
    if (sessionLoading) return;
    runGuidedScan(shouldMonitor);

    if (shouldMonitor) {
      const timer = setInterval(() => {
        runGuidedScan(true);
      }, 15_000);

      const onVisibility = () => {
        if (document.visibilityState === "visible") {
          runGuidedScan(true);
        }
      };
      document.addEventListener("visibilitychange", onVisibility);

      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", onVisibility);
      };
    }
  }, [sessionLoading, shouldMonitor, runGuidedScan]);

  useEffect(() => {
    if (activePlan && activePlan.timeframe !== chartTf) {
      setChartTf(activePlan.timeframe);
    }
  }, [activePlan, chartTf]);

  const slPlusGuidance = useMemo(() => {
    if (
      !activePlan ||
      activePlan.status !== "EXECUTING" ||
      !session ||
      livePrice === null
    ) {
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
      emitInAppNotification({
        kind: slPlusGuidance.stage === "SL_PLUS" ? "SL_PLUS" : "BE_PLUS",
        title:
          slPlusGuidance.stage === "SL_PLUS"
            ? "Pasang SL+ Sekarang"
            : "Geser SL ke BE+",
        subtitle: slPlusGuidance.headline,
        playSound: true,
      });
    }
    if (slPlusGuidance.hitAlert && slPlusGuidance.hitAlert !== lastAlertHitRef.current) {
      lastAlertHitRef.current = slPlusGuidance.hitAlert;
      emitInAppNotification({
        kind: "HIT",
        title:
          slPlusGuidance.hitAlert === "TP"
            ? "Harga Menyentuh Target TP"
            : slPlusGuidance.hitAlert === "SL_PLUS"
              ? "Harga Menyentuh Area SL+"
              : "Harga Menyentuh Batas SL",
        subtitle: slPlusGuidance.hitAlertMessage ?? undefined,
        playSound: true,
      });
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
  }, [slPlusGuidance, activePlan, storageMode]);

  const chartAnalysisWithActivePlan = useMemo<AnalysisResult | null>(() => {
    if (!chartAnalysis) return null;
    if (!activePlan) {
      return {
        ...chartAnalysis,
        tradePlan: { ...chartAnalysis.tradePlan, direction: 0 },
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

  // === Handlers ===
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
    showToast("Akses terbuka.");
  };

  const handleStartTodaySession = async () => {
    setActionBusy(true);
    try {
      const rate = Math.max(1000, Number(usdIdrRateStr) || DEFAULT_USD_IDR_RATE);
      const minBal = accountMode === "IDR" ? 10_000 : 50;
      const balanceNative = Math.max(
        minBal,
        Number(balanceNativeStr) ||
          (accountMode === "USC"
            ? DEFAULT_BALANCE_USC
            : accountMode === "DEMO_USD"
              ? DEFAULT_BALANCE_DEMO_USD
              : DEFAULT_BALANCE_IDR)
      );
      const defaults = buildNativeDailyDefaults(accountMode, balanceNative);
      const riskNative = Math.max(1, Number(riskNativeStr) || defaults.riskPerTrade);
      const lossNative = Math.max(
        2,
        Number(lossLimitNativeStr) || defaults.dailyLossLimit
      );
      const targetNative = Math.max(
        2,
        Number(profitTargetNativeStr) || defaults.dailyProfitTarget
      );

      if (storageMode === "supabase") {
        const res = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "start",
            account_mode: accountMode,
            starting_balance_native: balanceNative,
            risk_per_trade_native: riskNative,
            daily_loss_limit_native: lossNative,
            daily_profit_target_native: targetNative,
            usd_idr_rate: rate,
            cent_contract_oz: centContractOz,
            lot_mode: lotMode,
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
        if (!res.ok || !data.session)
          throw new Error(data.error ?? "Gagal memulai sesi");
        setSession(data.session);
        setTodayPlans(data.plans ?? []);
      } else {
        const startingIdr =
          accountMode === "USC"
            ? uscToIdr(balanceNative, rate)
            : accountMode === "DEMO_USD"
              ? usdToIdr(balanceNative, rate)
              : roundIdr(balanceNative);
        const startingUsc =
          accountMode === "USC"
            ? round2(balanceNative)
            : accountMode === "DEMO_USD"
              ? round2(balanceNative * 100)
              : idrToUsc(balanceNative, rate);
        const startingUsd =
          accountMode === "DEMO_USD"
            ? round2(balanceNative)
            : round2(startingUsc / 100);
        const riskIdr =
          accountMode === "USC"
            ? uscToIdr(riskNative, rate)
            : accountMode === "DEMO_USD"
              ? usdToIdr(riskNative, rate)
              : roundIdr(riskNative);
        const lossIdr =
          accountMode === "USC"
            ? uscToIdr(lossNative, rate)
            : accountMode === "DEMO_USD"
              ? usdToIdr(lossNative, rate)
              : roundIdr(lossNative);
        const targetIdr =
          accountMode === "USC"
            ? uscToIdr(targetNative, rate)
            : accountMode === "DEMO_USD"
              ? usdToIdr(targetNative, rate)
              : roundIdr(targetNative);

        const existingLocal = loadLocalSessions();
        const prevToday = existingLocal.find((s) => s.session_date_wib === todayWib);
        const newSess: DailySessionRecord = {
          id: prevToday?.id ?? crypto.randomUUID(),
          session_date_wib: todayWib,
          account_mode: accountMode,
          starting_balance_idr: startingIdr,
          starting_balance_usc: startingUsc,
          starting_balance_usd: startingUsd,
          usd_idr_rate: rate,
          cent_contract_oz: centContractOz,
          lot_mode: lotMode,
          risk_per_trade_idr: riskIdr,
          daily_profit_target_idr: targetIdr,
          daily_loss_limit_idr: lossIdr,
          risk_per_trade_native: round2(riskNative),
          daily_profit_target_native: round2(targetNative),
          daily_loss_limit_native: round2(lossNative),
          total_plans_generated: prevToday?.total_plans_generated ?? 0,
          total_executed: prevToday?.total_executed ?? 0,
          total_skipped: prevToday?.total_skipped ?? 0,
          count_tp: prevToday?.count_tp ?? 0,
          count_sl_plus: prevToday?.count_sl_plus ?? 0,
          count_sl: prevToday?.count_sl ?? 0,
          net_pnl_idr: prevToday?.net_pnl_idr ?? 0,
          net_pnl_usc: prevToday?.net_pnl_usc ?? 0,
          net_pnl_usd: prevToday?.net_pnl_usd ?? 0,
          status: "ACTIVE",
          locked_at_wib: null,
          created_at: prevToday?.created_at ?? new Date().toISOString(),
        };
        saveLocalSessions([
          newSess,
          ...existingLocal.filter((s) => s.session_date_wib !== todayWib),
        ]);
        setSession(newSess);
        if (!prevToday) setTodayPlans([]);
      }
      setReconfiguring(false);
      showToast("Sesi aktif — pemantauan peluang berjalan otomatis.");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal memulai sesi");
    } finally {
      setActionBusy(false);
    }
  };

  const handlePauseSession = async () => {
    if (!session) return;
    setActionBusy(true);
    try {
      if (storageMode === "supabase") {
        const res = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "pause", session_id: session.id }),
        });
        if (res.status === 401) {
          setPinRequired(true);
          setPinUnlocked(false);
          return;
        }
        if (res.ok) {
          const d = (await res.json()) as { session: DailySessionRecord };
          setSession(d.session);
        }
      } else {
        const upd: DailySessionRecord = {
          ...session,
          status: "PAUSED",
          updated_at: new Date().toISOString(),
        };
        saveLocalSessions(
          loadLocalSessions().map((s) => (s.id === upd.id ? upd : s))
        );
        setSession(upd);
      }
      showToast("Sesi dijeda. Anda bisa melanjutkannya kapan saja hari ini.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleResumeSession = async () => {
    if (!session) return;
    setActionBusy(true);
    try {
      if (storageMode === "supabase") {
        const res = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "resume", session_id: session.id }),
        });
        if (res.status === 401) {
          setPinRequired(true);
          setPinUnlocked(false);
          return;
        }
        if (res.ok) {
          const d = (await res.json()) as {
            session: DailySessionRecord;
            plans?: StoredTradePlan[];
          };
          setSession(d.session);
          if (d.plans) setTodayPlans(d.plans);
        }
      } else {
        const upd: DailySessionRecord = {
          ...session,
          status: "ACTIVE",
          locked_at_wib: null,
          updated_at: new Date().toISOString(),
        };
        saveLocalSessions(
          loadLocalSessions().map((s) => (s.id === upd.id ? upd : s))
        );
        setSession(upd);
      }
      setReconfiguring(false);
      showToast("Sesi dilanjutkan — pemantauan otomatis aktif.");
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
        saveLocalSessions(
          loadLocalSessions().map((s) => (s.id === updSess.id ? updSess : s))
        );
        setSession(updSess);
        setTodayPlans(
          all
            .filter((p) => p.session_id === session.id)
            .sort((a, b) => b.plan_number - a.plan_number)
        );
      }
      setActualEntryInput("");
      showToast("Posisi aktif dicatat — penjaga SL+ aktif.");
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
        exitPx = slPlusGuidance?.recommendedSl ?? round2(entry + dir * slDist * 0.65);
      } else if (outcomeStatus === "CLOSED_MANUAL") {
        exitPx = customExitPrice ?? livePrice ?? entry;
      }

      const pnl =
        outcomeStatus === "SKIPPED"
          ? { pnlIdr: 0, pnlUsc: 0, pnlUsd: 0 }
          : calculateTradePnl({
              direction: dir,
              entryPrice: entry,
              exitPrice: exitPx,
              lotSize: Number(activePlan.lot_size),
              accountMode: session.account_mode,
              usdIdrRate: Number(session.usd_idr_rate),
              centContractOz:
                Number(session.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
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
            realized_pnl_usd: pnl.pnlUsd,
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
                realized_pnl_usd: pnl.pnlUsd,
                sl_plus_reached:
                  outcomeStatus === "HIT_SL_PLUS" ? true : p.sl_plus_reached,
                closed_at_wib: getWibIsoTimestamp(),
              }
            : p
        );
        saveLocalPlans(all);
        const updSess = recomputeLocalSessionRollup(session, all);
        saveLocalSessions(
          loadLocalSessions().map((s) => (s.id === updSess.id ? updSess : s))
        );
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
      const pnlFormatted = formatNativeAmount(
        session.account_mode,
        { idr: pnl.pnlIdr, usc: pnl.pnlUsc, usd: pnl.pnlUsd },
        true
      );
      showToast(
        outcomeStatus === "SKIPPED"
          ? "Rencana dilewati — pemantauan peluang berikutnya berjalan otomatis."
          : `Hasil tersimpan (${pnlFormatted}).`
      );
    } finally {
      setActionBusy(false);
    }
  };

  const openEditPlan = (plan: StoredTradePlan) => {
    setEditingPlanId(plan.id);
    setEditStatus(plan.status);
    setEditEntryStr(
      Number(plan.actual_mt5_entry ?? plan.signal_entry).toFixed(2)
    );
    setEditExitStr(
      plan.status === "HIT_TP"
        ? Number(plan.take_profit).toFixed(2)
        : plan.status === "HIT_SL"
          ? Number(plan.stop_loss).toFixed(2)
          : ""
    );
  };

  const handleSaveEditPlan = async (plan: StoredTradePlan) => {
    if (!session) return;
    setActionBusy(true);
    try {
      const dir: 1 | -1 = plan.action === "BUY" ? 1 : -1;
      const parsedEntry = Number(editEntryStr.replace(",", "."));
      const entry =
        Number.isFinite(parsedEntry) && parsedEntry > 100
          ? round2(parsedEntry)
          : Number(plan.actual_mt5_entry ?? plan.signal_entry);
      const slDist = Number(plan.sl_distance_usd);

      let exitPx = entry;
      if (editStatus === "HIT_TP") {
        exitPx = Number(plan.take_profit);
      } else if (editStatus === "HIT_SL") {
        exitPx = Number(plan.stop_loss);
      } else if (editStatus === "HIT_SL_PLUS") {
        exitPx = round2(entry + dir * slDist * 0.65);
      } else if (editStatus === "CLOSED_MANUAL") {
        const parsedExit = Number(editExitStr.replace(",", "."));
        exitPx =
          Number.isFinite(parsedExit) && parsedExit > 100 ? round2(parsedExit) : entry;
      }

      const pnl =
        editStatus === "SKIPPED"
          ? { pnlIdr: 0, pnlUsc: 0, pnlUsd: 0 }
          : calculateTradePnl({
              direction: dir,
              entryPrice: entry,
              exitPrice: exitPx,
              lotSize: Number(plan.lot_size),
              accountMode: session.account_mode,
              usdIdrRate: Number(session.usd_idr_rate),
              centContractOz:
                Number(session.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
              slDistanceUsd: slDist,
            });

      if (storageMode === "supabase") {
        const res = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "edit",
            plan_id: plan.id,
            status: editStatus,
            actual_mt5_entry: entry,
            realized_pnl_idr: pnl.pnlIdr,
            realized_pnl_usc: pnl.pnlUsc,
            realized_pnl_usd: pnl.pnlUsd,
            sl_plus_reached: editStatus === "HIT_SL_PLUS" ? true : plan.sl_plus_reached,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            plan: StoredTradePlan;
            session: DailySessionRecord;
          };
          setSession(data.session);
          setTodayPlans((prev) =>
            prev.map((p) => (p.id === data.plan.id ? data.plan : p))
          );
        }
      } else {
        const all = loadLocalPlans().map((p) =>
          p.id === plan.id
            ? {
                ...p,
                status: editStatus,
                actual_mt5_entry: entry,
                realized_pnl_idr: pnl.pnlIdr,
                realized_pnl_usc: pnl.pnlUsc,
                realized_pnl_usd: pnl.pnlUsd,
                sl_plus_reached: editStatus === "HIT_SL_PLUS" ? true : p.sl_plus_reached,
              }
            : p
        );
        saveLocalPlans(all);
        const updSess = recomputeLocalSessionRollup(session, all);
        saveLocalSessions(
          loadLocalSessions().map((s) => (s.id === updSess.id ? updSess : s))
        );
        setSession(updSess);
        setTodayPlans(
          all
            .filter((p) => p.session_id === session.id)
            .sort((a, b) => b.plan_number - a.plan_number)
        );
      }

      setEditingPlanId(null);
      showToast("Koreksi hasil disimpan & rekap harian diperbarui.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeletePlan = async (plan: StoredTradePlan) => {
    if (!session) return;
    setActionBusy(true);
    try {
      if (storageMode === "supabase") {
        const res = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete", plan_id: plan.id }),
        });
        if (res.status === 401) {
          setPinRequired(true);
          setPinUnlocked(false);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { session: DailySessionRecord };
          setSession(data.session);
          setTodayPlans((prev) => prev.filter((p) => p.id !== plan.id));
        }
      } else {
        const remaining = loadLocalPlans().filter((p) => p.id !== plan.id);
        saveLocalPlans(remaining);
        const updSess = recomputeLocalSessionRollup(session, remaining);
        saveLocalSessions(
          loadLocalSessions().map((s) => (s.id === updSess.id ? updSess : s))
        );
        setSession(updSess);
        setTodayPlans(
          remaining
            .filter((p) => p.session_id === session.id)
            .sort((a, b) => b.plan_number - a.plan_number)
        );
      }
      if (editingPlanId === plan.id) setEditingPlanId(null);
      showToast(`Rencana #${plan.plan_number} dihapus.`);
    } finally {
      setActionBusy(false);
    }
  };

  // === Setup live preview (including 1-day profit target slice cap!) ===
  const setupRate = Math.max(1000, Number(usdIdrRateStr) || DEFAULT_USD_IDR_RATE);
  const setupBalanceNative = Math.max(0, Number(balanceNativeStr) || 0);
  const setupRiskNative = Math.max(0, Number(riskNativeStr) || 0);
  const setupLossNative = Math.max(0, Number(lossLimitNativeStr) || 0);
  const setupTargetNative = Math.max(0, Number(profitTargetNativeStr) || 0);

  const setupBalanceIdrEquiv =
    accountMode === "USC"
      ? uscToIdr(setupBalanceNative, setupRate)
      : accountMode === "DEMO_USD"
        ? usdToIdr(setupBalanceNative, setupRate)
        : setupBalanceNative;

  const setupBalanceUsdEquiv =
    accountMode === "DEMO_USD"
      ? setupBalanceNative
      : accountMode === "USC"
        ? setupBalanceNative / 100
        : setupBalanceNative / setupRate;

  const setupRiskUsdEquiv =
    accountMode === "DEMO_USD"
      ? setupRiskNative
      : accountMode === "USC"
        ? setupRiskNative / 100
        : setupRiskNative / setupRate;

  const setupTargetUsdEquiv =
    accountMode === "DEMO_USD"
      ? setupTargetNative
      : accountMode === "USC"
        ? setupTargetNative / 100
        : setupTargetNative / setupRate;

  const setupPreviewSizing = calculateLotSizing({
    accountMode,
    balanceIdr: Math.max(10_000, setupBalanceIdrEquiv),
    balanceUsd: Math.max(1, setupBalanceUsdEquiv),
    usdIdrRate: setupRate,
    centContractOz,
    lotMode,
    riskPerTradeIdr: Math.max(
      500,
      accountMode === "IDR" ? setupRiskNative : setupRiskUsdEquiv * setupRate
    ),
    riskPerTradeUsd: Math.max(0.05, setupRiskUsdEquiv),
    dailyProfitTargetUsd: setupTargetUsdEquiv > 0 ? setupTargetUsdEquiv : undefined,
    slDistanceUsd: 5.0,
    tpDistanceUsd: 11.0,
  });

  const estTradesToHitDailyTarget =
    setupTargetUsdEquiv > 0 && setupPreviewSizing.estRewardUsd > 0
      ? Math.max(2, Math.ceil(setupTargetUsdEquiv / setupPreviewSizing.estRewardUsd))
      : 3;

  const sessionMetrics = session ? getSessionNativeMetrics(session) : null;
  const isHardLocked = Boolean(
    session &&
      (session.status === "LOCKED_TARGET" || session.status === "LOCKED_LOSS")
  );
  const isPaused = Boolean(
    session && (session.status === "PAUSED" || session.status === "CLOSED_MANUAL")
  );
  const showSetupCard = !session || reconfiguring;

  const dailyTargetPct =
    sessionMetrics && sessionMetrics.target > 0
      ? Math.min(100, Math.max(0, (sessionMetrics.pnl / sessionMetrics.target) * 100))
      : 0;

  const unitLabel =
    accountMode === "USC" ? "USC" : accountMode === "DEMO_USD" ? "USD" : "IDR";

  const pendingPsychologyLine = useMemo(() => {
    if (!activePlan || !session || !sessionMetrics) return null;
    const rate = Number(session.usd_idr_rate) || DEFAULT_USD_IDR_RATE;
    const riskIdr = Math.abs(Number(activePlan.est_risk_idr));
    const rewardIdr = Math.abs(Number(activePlan.est_reward_idr));
    const riskUsd = Math.abs(Number(activePlan.est_risk_usd ?? riskIdr / rate));
    const rewardUsd = Math.abs(Number(activePlan.est_reward_usd ?? rewardIdr / rate));

    let slText = "";
    let tpText = "";
    if (session.account_mode === "USC") {
      slText = `${formatUsc(-riskUsd * 100, true)} (${formatIdr(-riskIdr, true)})`;
      tpText = `${formatUsc(rewardUsd * 100, true)} (${formatIdr(rewardIdr, true)})`;
    } else if (session.account_mode === "DEMO_USD") {
      slText = formatUsd(-riskUsd, true);
      tpText = formatUsd(rewardUsd, true);
    } else {
      slText = formatIdr(-riskIdr, true);
      tpText = formatIdr(rewardIdr, true);
    }
    return `Risiko 1x rencana: ${slText} · Target TP 1x rencana: ${tpText} (bagian bertahap dari target 1 hari).`;
  }, [activePlan, session, sessionMetrics]);

  const intensityBadge =
    sessionSchedule.intensity === "OPTIMAL"
      ? "border-[#00C087]/40 bg-[#00C087]/10 text-[#00C087]"
      : sessionSchedule.intensity === "MULAI_RAMAI"
        ? "border-[#2962FF]/40 bg-[#2962FF]/10 text-[#60A5FA]"
        : "border-[#27272A] bg-[#18181B] text-[#A1A1AA]";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#09090B] pb-24 text-[#FAFAFA] md:pb-10">
      <AppNavBar livePrice={livePrice} tickDir={tickDir} streamLive={streamLive} />

      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-md border border-[#3F3F46] bg-[#18181B] px-4 py-2.5 text-center text-xs font-medium text-[#FAFAFA] shadow-2xl md:bottom-6">
          {toastMsg}
        </div>
      )}

      {pinRequired && !pinUnlocked && (
        <div className="mx-auto mt-4 w-full max-w-6xl px-3 sm:px-4">
          <form
            onSubmit={handleUnlockPin}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#27272A] bg-[#111114] px-4 py-3"
          >
            <div className="flex items-center gap-2 text-xs text-[#FAFAFA]">
              <Lock className="h-4 w-4 text-[#A1A1AA]" />
              <span>Masukkan PIN untuk memulai sesi atau menyimpan rencana.</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                placeholder="PIN"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className="h-8 w-28 rounded border border-[#27272A] bg-[#09090B] px-2.5 font-mono text-xs text-[#FAFAFA] focus:border-[#2962FF] focus:outline-none"
              />
              <button
                type="submit"
                className="h-8 rounded bg-[#FAFAFA] px-3.5 text-xs font-semibold text-[#09090B]"
              >
                Buka
              </button>
            </div>
            {pinError && <div className="w-full text-xs text-[#F6465D]">{pinError}</div>}
          </form>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-3 pt-4 sm:px-4">
        {/* === 1. FLAT INSTITUTIONAL MARKET & WIB SESSION STRIP === */}
        <section
          aria-label="Kondisi pasar dan jadwal sesi WIB"
          data-testid="preflight-readiness"
          className="overflow-hidden rounded-md border border-[#27272A] bg-[#111114]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#FAFAFA]">
                {formatWibDateLabel(todayWib)}
              </span>
              <span className="text-[#3F3F46]">·</span>
              <span className="text-[#A1A1AA]">{sessionSchedule.currentNote}</span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${intensityBadge}`}
            >
              <Clock className="h-3 w-3" />
              <span>
                {sessionSchedule.currentName} · {sessionSchedule.intensityLabel}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-px bg-[#27272A] sm:grid-cols-4">
            <div className="bg-[#09090B] px-3.5 py-2.5">
              <div className="flex items-center text-[10px] font-medium text-[#71717A]">
                <span>Sesi Pasar</span>
                <InfoTooltip
                  term="Sesi Pasar Emas"
                  explanation="Jam ramai-sepinya pasar emas dunia (Asia, London, New York, Rollover). Hanya info kondisi pasar — tidak perlu diubah di MT5."
                  align="left"
                />
              </div>
              <div className="mt-1 text-xs font-semibold text-[#FAFAFA]">
                {scanData?.readiness.sessionLabelId ?? sessionSchedule.currentName}
              </div>
            </div>

            <div className="bg-[#09090B] px-3.5 py-2.5">
              <div className="text-[10px] font-medium text-[#71717A]">Spread Live</div>
              <div
                className={`mt-1 font-mono text-xs font-semibold ${
                  scanData?.readiness.spreadStatus === "WIDE"
                    ? "text-[#F0B90B]"
                    : "text-[#00C087]"
                }`}
              >
                {scanData?.readiness.spreadLabelId ?? "Memeriksa..."}
              </div>
            </div>

            <div className="bg-[#09090B] px-3.5 py-2.5">
              <div className="text-[10px] font-medium text-[#71717A]">Tren Besar (4H/1D)</div>
              <div
                className={`mt-1 text-xs font-semibold ${
                  scanData?.readiness.macroTrend === "BULLISH"
                    ? "text-[#00C087]"
                    : scanData?.readiness.macroTrend === "BEARISH"
                      ? "text-[#F6465D]"
                      : "text-[#FAFAFA]"
                }`}
              >
                {scanData?.readiness.macroLabelId ?? "—"}
              </div>
            </div>

            <div className="bg-[#09090B] px-3.5 py-2.5">
              <div className="flex items-center text-[10px] font-medium text-[#71717A]">
                <span>Korelasi DXY</span>
                <InfoTooltip
                  term="DXY (Indeks Dolar AS)"
                  explanation="Umumnya bergerak berlawanan dengan XAU/USD. DXY melemah mendukung peluang BUY; DXY menguat menekan harga emas."
                  align="right"
                />
              </div>
              <div className="mt-1 truncate text-xs font-semibold text-[#FAFAFA]">
                {scanData?.readiness.dxyLabelId ?? "—"}
              </div>
            </div>
          </div>

          <div
            data-testid="wib-session-countdown"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-[#27272A] bg-[#111114] px-4 py-2 text-[11px]"
          >
            <span className="font-medium text-[#FAFAFA]">{sessionSchedule.headline}</span>
            <span className="font-mono text-[10px] text-[#71717A]">
              {sessionSchedule.peakHoursText}
            </span>
          </div>
        </section>

        {/* === MAIN WORKSPACE STATES === */}
        {sessionLoading ? (
          <div className="mx-auto max-w-xl rounded-md border border-[#27272A] bg-[#111114] p-10 text-center text-xs text-[#71717A]">
            Memuat sesi hari ini...
          </div>
        ) : showSetupCard ? (
          /* === STATE A: CRISP DAILY SETUP TICKET === */
          <section
            data-testid="daily-setup-card"
            className="mx-auto max-w-xl rounded-md border border-[#27272A] bg-[#111114] p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#27272A] pb-4">
              <div>
                <h1 className="text-base font-bold tracking-tight text-[#FAFAFA] sm:text-lg">
                  Pengaturan Sesi Harian
                </h1>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  Tentukan modal dan target 1 hari penuh. Bot membagi target menjadi beberapa rencana terukur.
                </p>
              </div>
              {reconfiguring && session && (
                <button
                  type="button"
                  onClick={() => setReconfiguring(false)}
                  className="rounded border border-[#27272A] px-2.5 py-1 text-xs text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  Batal
                </button>
              )}
            </div>

            {/* 3-Mode Account Selector */}
            <div className="mt-4">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Jenis Akun
              </div>
              <div
                data-testid="account-mode-selector"
                className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A]"
              >
                {ACCOUNT_MODES.map((m) => {
                  const active = accountMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`mode-btn-${m.id.toLowerCase()}`}
                      onClick={() => handleSwitchAccountMode(m.id)}
                      className={`py-2.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[#2962FF] text-white"
                          : "bg-[#09090B] text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]"
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {accountMode === "DEMO_USD" && (
                <p className="mt-2 text-[11px] text-[#A1A1AA]">
                  Mode latihan — nominal saldo tidak digabungkan ke akumulasi uang asli di Riwayat.
                </p>
              )}
            </div>

            {accountMode === "USC" && showBrokerCalGuide && (
              <div
                data-testid="usc-broker-calibration-guide"
                className="mt-4 rounded-md border border-[#27272A] bg-[#09090B] p-3 text-[11px] leading-relaxed text-[#A1A1AA]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#FAFAFA]">
                    <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#2962FF]" />
                    <span>Cek Cepat 10 Detik Kontrak Cent MT5</span>
                  </div>
                  <button
                    type="button"
                    onClick={dismissBrokerGuide}
                    aria-label="Tutup panduan kalibrasi"
                    className="text-[#71717A] hover:text-[#FAFAFA]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1">
                  Di MT5 buka <strong className="text-[#FAFAFA]">Spesifikasi XAUUSDc</strong> → lihat <em>Contract Size</em>. Jika tertulis <strong className="text-[#FAFAFA]">1</strong> (Exness, XM, HFM), gerak $1 di 0,01 lot = 1 USC. Jika <strong className="text-[#FAFAFA]">10</strong>, ubah ke 10 oz di Pengaturan Broker.
                </p>
              </div>
            )}

            {/* Native Currency Balance Input */}
            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <label
                  htmlFor="daily-balance-input"
                  className="text-xs font-medium text-[#A1A1AA]"
                >
                  {accountMode === "DEMO_USD"
                    ? "Saldo Demo Hari Ini (USD)"
                    : accountMode === "USC"
                      ? "Modal Hari Ini (USC)"
                      : "Modal Hari Ini (IDR)"}
                </label>
                {accountMode === "USC" && setupBalanceNative > 0 && (
                  <span
                    data-testid="usc-idr-hint"
                    className="font-mono text-[11px] text-[#71717A] tabular-nums"
                  >
                    ≈ {formatIdr(uscToIdr(setupBalanceNative, setupRate))}
                  </span>
                )}
              </div>

              <div className="relative mt-1.5">
                {accountMode !== "USC" && (
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-sm text-[#71717A]">
                    {accountMode === "DEMO_USD" ? "$" : "Rp"}
                  </span>
                )}
                <input
                  id="daily-balance-input"
                  data-testid="balance-input"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  value={balanceNativeStr}
                  onChange={(e) => {
                    setBalanceNativeStr(e.target.value);
                    const n = Number(e.target.value);
                    if (n > 0) {
                      const d = buildNativeDailyDefaults(accountMode, n);
                      setRiskNativeStr(String(d.riskPerTrade));
                      setLossLimitNativeStr(String(d.dailyLossLimit));
                      setProfitTargetNativeStr(String(d.dailyProfitTarget));
                    }
                  }}
                  className={`h-11 w-full rounded-md border border-[#27272A] bg-[#09090B] font-mono text-base font-bold text-[#FAFAFA] tabular-nums focus:border-[#2962FF] focus:outline-none ${
                    accountMode === "USC" ? "pr-14 pl-3.5" : "pr-3.5 pl-9"
                  }`}
                />
                {accountMode === "USC" && (
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-xs font-semibold text-[#A1A1AA]">
                    USC
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {BALANCE_PRESETS[accountMode].map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() =>
                      applyDefaultsForModeAndBalance(accountMode, preset.value)
                    }
                    className={`rounded border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                      Number(balanceNativeStr) === preset.value
                        ? "border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B]"
                        : "border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {setupPreviewSizing.standardAccountWarning && (
                <div
                  data-testid="idr-small-capital-warning"
                  className="mt-3 flex items-start gap-2 rounded-md border border-[#F0B90B]/35 bg-[#F0B90B]/[0.07] px-3 py-2 text-xs leading-relaxed text-[#F0B90B]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{setupPreviewSizing.standardAccountWarning}</span>
                </div>
              )}
            </div>

            {/* 3 Native-Currency Risk & 1-Day Target Inputs */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-[#A1A1AA]">
                  Risiko / 1x Rencana ({unitLabel})
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  value={riskNativeStr}
                  onChange={(e) => setRiskNativeStr(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#27272A] bg-[#09090B] px-3 font-mono text-sm font-semibold text-[#FAFAFA] tabular-nums focus:border-[#2962FF] focus:outline-none"
                />
                {accountMode === "USC" && setupRiskNative > 0 && (
                  <div className="mt-1 font-mono text-[10px] text-[#71717A] tabular-nums">
                    ≈ {formatIdr(uscToIdr(setupRiskNative, setupRate))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#A1A1AA]">
                  Batas Rugi 1 Hari ({unitLabel})
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  value={lossLimitNativeStr}
                  onChange={(e) => setLossLimitNativeStr(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#27272A] bg-[#09090B] px-3 font-mono text-sm font-semibold text-[#F6465D] tabular-nums focus:border-[#F6465D] focus:outline-none"
                />
                {accountMode === "USC" && setupLossNative > 0 && (
                  <div className="mt-1 font-mono text-[10px] text-[#71717A] tabular-nums">
                    ≈ {formatIdr(uscToIdr(setupLossNative, setupRate))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#A1A1AA]">
                  Target Profit 1 Hari ({unitLabel})
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  value={profitTargetNativeStr}
                  onChange={(e) => setProfitTargetNativeStr(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-[#27272A] bg-[#09090B] px-3 font-mono text-sm font-semibold text-[#00C087] tabular-nums focus:border-[#00C087] focus:outline-none"
                />
                {accountMode === "USC" && setupTargetNative > 0 && (
                  <div className="mt-1 font-mono text-[10px] text-[#71717A] tabular-nums">
                    ≈ {formatIdr(uscToIdr(setupTargetNative, setupRate))}
                  </div>
                )}
              </div>
            </div>

            {/* Crystal-Clear Breakdown: 1-Day Target vs 1x Single Plan */}
            <div
              data-testid="single-plan-breakdown"
              className="mt-4 rounded-md border border-[#27272A] bg-[#09090B] p-3"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#FAFAFA]">
                <span>Estimasi Per 1x Rencana (SL $5)</span>
                <span className="font-mono text-[#00C087] tabular-nums">
                  ~{estTradesToHitDailyTarget} trade menang → Target 1 Hari
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#27272A] pt-2 font-mono text-xs tabular-nums">
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">Lot MT5</div>
                  <div className="mt-0.5 font-bold text-[#FAFAFA]">
                    {setupPreviewSizing.lotSize.toFixed(2)} lot
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">Risiko / Trade</div>
                  <div className="mt-0.5 font-bold text-[#F6465D]">
                    {formatNativeAmount(
                      accountMode,
                      {
                        idr: -setupPreviewSizing.estRiskIdr,
                        usc: -setupPreviewSizing.estRiskUsc,
                        usd: -setupPreviewSizing.estRiskUsd,
                      },
                      true
                    )}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">TP / Trade</div>
                  <div className="mt-0.5 font-bold text-[#00C087]">
                    {formatNativeAmount(
                      accountMode,
                      {
                        idr: setupPreviewSizing.estRewardIdr,
                        usc: setupPreviewSizing.estRewardUsc,
                        usd: setupPreviewSizing.estRewardUsd,
                      },
                      true
                    )}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-[#71717A]">
                Target 1 hari tidak pernah dikejar dalam 1 posisi sekaligus — ukuran lot otomatis dibatasi maks. 35% dari target harian per rencana agar akun aman.
              </p>
            </div>

            {/* Collapsible Pengaturan Broker */}
            <div className="mt-4 border-t border-[#27272A] pt-3.5">
              <button
                type="button"
                data-testid="broker-settings-toggle"
                onClick={() => setShowBrokerSettings((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Pengaturan Broker
                </span>
                {showBrokerSettings ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showBrokerSettings && (
                <div className="mt-3 space-y-3.5 rounded-md border border-[#27272A] bg-[#09090B] p-3.5">
                  <div>
                    <div className="mb-1.5 text-[11px] font-medium text-[#A1A1AA]">
                      Perhitungan Lot
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ["DYNAMIC", "Otomatis sesuai risiko"],
                          ["FIXED_001", "Tetap 0,01 lot"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setLotMode(val)}
                          className={`rounded border px-3 py-2 text-left text-xs font-medium transition-colors ${
                            lotMode === val
                              ? "border-[#2962FF] bg-[#2962FF]/15 text-white"
                              : "border-[#27272A] bg-[#111114] text-[#A1A1AA] hover:text-[#FAFAFA]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {accountMode === "USC" && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#A1A1AA]">
                          Kontrak Cent XAU/USD (per 1,00 lot)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowBrokerCalGuide(true)}
                          className="text-[11px] font-medium text-[#2962FF] hover:underline"
                        >
                          Cara cek di MT5?
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { oz: 1, title: "1 oz (Standar)", sub: "0,01 lot = 1 USC / $1" },
                          { oz: 10, title: "10 oz", sub: "0,01 lot = 10 USC / $1" },
                        ].map((opt) => (
                          <button
                            key={opt.oz}
                            type="button"
                            onClick={() => setCentContractOz(opt.oz)}
                            className={`rounded border px-3 py-2 text-left transition-colors ${
                              centContractOz === opt.oz
                                ? "border-[#2962FF] bg-[#2962FF]/15 text-white"
                                : "border-[#27272A] bg-[#111114] text-[#A1A1AA] hover:text-[#FAFAFA]"
                            }`}
                          >
                            <div className="text-xs font-semibold">{opt.title}</div>
                            <div className="mt-0.5 text-[10px] text-[#71717A]">
                              {opt.sub}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-[#A1A1AA]">
                      Kurs USD / IDR
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={usdIdrRateStr}
                      onChange={(e) => setUsdIdrRateStr(e.target.value)}
                      className="mt-1 h-9 w-full rounded border border-[#27272A] bg-[#111114] px-3 font-mono text-xs text-[#FAFAFA] focus:border-[#2962FF] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={actionBusy || (pinRequired && !pinUnlocked)}
              onClick={handleStartTodaySession}
              data-testid="start-session-btn"
              className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#FAFAFA] px-5 text-sm font-bold text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{actionBusy ? "Menyiapkan..." : "Mulai Sesi Hari Ini"}</span>
            </button>
          </section>
        ) : isPaused && session && sessionMetrics ? (
          /* === STATE B: PAUSED SESSION === */
          <section
            data-testid="paused-session-card"
            className="mx-auto max-w-xl rounded-md border border-[#27272A] bg-[#111114] p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded border border-[#3F3F46] bg-[#18181B] px-2.5 py-0.5 text-[11px] font-semibold text-[#FAFAFA]">
                  <PauseCircle className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  Sesi Dijeda
                </span>
                <h2 className="mt-3 text-lg font-bold text-[#FAFAFA]">
                  Anda sedang keluar dari sesi
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                  Hari ini tidak terkunci. Semua rencana yang sudah tercatat tetap aman dan Anda dapat melanjutkan kapan saja.
                </p>
              </div>
              {session.account_mode === "DEMO_USD" && (
                <span className="shrink-0 rounded border border-[#2962FF]/40 bg-[#2962FF]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA]">
                  DEMO USD
                </span>
              )}
            </div>

            <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A]">
              <div className="bg-[#09090B] p-3">
                <div className="text-[11px] text-[#71717A]">Hasil Hari Ini</div>
                <div
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    sessionMetrics.pnl >= 0 ? "text-[#00C087]" : "text-[#F6465D]"
                  }`}
                >
                  {sessionMetrics.pnlLabel}
                </div>
                {sessionMetrics.pnlSubLabel && (
                  <div className="mt-0.5 font-mono text-[10px] text-[#71717A]">
                    {sessionMetrics.pnlSubLabel}
                  </div>
                )}
              </div>

              <div className="bg-[#09090B] p-3">
                <div className="text-[11px] text-[#71717A]">Rencana</div>
                <div className="mt-1 font-mono text-base font-bold text-[#FAFAFA] tabular-nums">
                  {session.total_plans_generated}
                </div>
                <div className="mt-0.5 text-[10px] text-[#71717A]">
                  {session.total_executed} dieksekusi
                </div>
              </div>

              <div className="bg-[#09090B] p-3">
                <div className="text-[11px] text-[#71717A]">TP / SL+ / SL</div>
                <div className="mt-1 whitespace-nowrap font-mono text-sm font-bold text-[#FAFAFA] tabular-nums">
                  <span className="text-[#00C087]">{session.count_tp}</span>
                  {" / "}
                  <span className="text-[#F0B90B]">{session.count_sl_plus}</span>
                  {" / "}
                  <span className="text-[#F6465D]">{session.count_sl}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#71717A]">
                  Akun {session.account_mode === "DEMO_USD" ? "Demo" : session.account_mode}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleResumeSession}
                data-testid="resume-session-btn"
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-[#FAFAFA] px-5 text-sm font-bold text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Lanjutkan Sesi Hari Ini</span>
              </button>

              <button
                type="button"
                onClick={() => setReconfiguring(true)}
                data-testid="reconfigure-session-btn"
                className="flex h-11 items-center justify-center rounded-md border border-[#27272A] bg-[#18181B] px-4 text-xs font-semibold text-[#FAFAFA] hover:border-[#3F3F46]"
              >
                Ubah Pengaturan
              </button>
            </div>

            <div className="mt-4 flex items-center justify-center gap-4 text-xs text-[#71717A]">
              <Link href="/" className="hover:text-[#FAFAFA]">
                Lihat Chart
              </Link>
              <span>·</span>
              <Link href="/history" className="hover:text-[#FAFAFA]">
                Lihat Riwayat
              </Link>
            </div>
          </section>
        ) : isHardLocked && session && sessionMetrics ? (
          /* === STATE D: HARD DAILY LOCK === */
          <section
            data-testid="daily-locked-card"
            className="mx-auto max-w-xl rounded-md border border-[#27272A] bg-[#111114] p-6"
          >
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
                  session.status === "LOCKED_TARGET"
                    ? "border-[#00C087]/40 bg-[#00C087]/10 text-[#00C087]"
                    : "border-[#F6465D]/40 bg-[#F6465D]/10 text-[#F6465D]"
                }`}
              >
                {session.status === "LOCKED_TARGET" ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <Lock className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#FAFAFA]">
                  {session.status === "LOCKED_TARGET"
                    ? "Target Profit 1 Hari Tercapai"
                    : "Batas Rugi 1 Hari Tercapai"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                  {session.status === "LOCKED_TARGET"
                    ? "Target harian selesai. Tutup aplikasi dan nikmati hasil trading Anda."
                    : "Sesi dikunci sementara untuk melindungi modal Anda agar tetap aman."}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A]">
              <div className="bg-[#09090B] p-3">
                <div className="text-[11px] text-[#71717A]">Hasil Bersih</div>
                <div
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    sessionMetrics.pnl >= 0 ? "text-[#00C087]" : "text-[#F6465D]"
                  }`}
                >
                  {sessionMetrics.pnlLabel}
                </div>
              </div>
              <div className="bg-[#09090B] p-3">
                <div className="text-[11px] text-[#71717A]">Rencana</div>
                <div className="mt-1 font-mono text-base font-bold text-[#FAFAFA] tabular-nums">
                  {session.total_plans_generated}
                </div>
                <div className="mt-0.5 text-[10px] text-[#71717A]">
                  {session.total_executed} masuk · {session.total_skipped} lewati
                </div>
              </div>
              <div className="bg-[#09090B] p-3">
                <div className="text-[11px] text-[#71717A]">TP / SL+ / SL</div>
                <div className="mt-1 font-mono text-sm font-bold text-[#FAFAFA] tabular-nums">
                  <span className="text-[#00C087]">{session.count_tp}</span>
                  {" / "}
                  <span className="text-[#F0B90B]">{session.count_sl_plus}</span>
                  {" / "}
                  <span className="text-[#F6465D]">{session.count_sl}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-md border border-[#27272A] bg-[#09090B] px-3.5 py-2.5 text-xs text-[#A1A1AA]">
              <Clock className="h-4 w-4 shrink-0 text-[#2962FF]" />
              <span>
                Sesi baru otomatis terbuka pada <strong className="text-[#FAFAFA]">00:00 WIB</strong>{" "}
                (tersisa <strong className="font-mono text-[#FAFAFA] tabular-nums">{resetCountdown}</strong>).
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <Link
                href="/history"
                className="flex h-10 items-center justify-center rounded-md bg-[#FAFAFA] text-xs font-bold text-[#09090B] hover:bg-[#E4E4E7]"
              >
                Lihat Riwayat
              </Link>
              <Link
                href="/"
                className="flex h-10 items-center justify-center rounded-md border border-[#27272A] bg-[#18181B] text-xs font-semibold text-[#FAFAFA] hover:border-[#3F3F46]"
              >
                Kembali ke Chart
              </Link>
            </div>
          </section>
        ) : session && sessionMetrics ? (
          /* === STATE C: ACTIVE AUTONOMOUS TRADING DESK === */
          <div className="space-y-4">
            {/* Active Session Progress Bar */}
            <section
              data-testid="active-session-bar"
              className="rounded-md border border-[#27272A] bg-[#111114] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] text-[#71717A]">
                      <span>Hasil Hari Ini</span>
                      {session.account_mode === "DEMO_USD" && (
                        <span className="rounded border border-[#2962FF]/40 bg-[#2962FF]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA]">
                          DEMO
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
                      <span
                        className={`text-xl font-bold ${
                          sessionMetrics.pnl >= 0 ? "text-[#00C087]" : "text-[#F6465D]"
                        }`}
                      >
                        {sessionMetrics.pnlLabel}
                      </span>
                      {sessionMetrics.pnlSubLabel && (
                        <span className="text-xs text-[#71717A]">
                          {sessionMetrics.pnlSubLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="hidden h-7 w-px bg-[#27272A] sm:block" />

                  <div className="flex items-center gap-3.5 font-mono text-xs text-[#A1A1AA] tabular-nums">
                    <span>
                      Rencana{" "}
                      <strong className="text-[#FAFAFA]">
                        {session.total_plans_generated}
                      </strong>
                    </span>
                    <span>
                      TP <strong className="text-[#00C087]">{session.count_tp}</strong>
                    </span>
                    <span>
                      SL+ <strong className="text-[#F0B90B]">{session.count_sl_plus}</strong>
                    </span>
                    <span>
                      SL <strong className="text-[#F6465D]">{session.count_sl}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="hidden rounded border border-[#27272A] bg-[#09090B] px-2.5 py-1 font-mono text-[11px] text-[#A1A1AA] sm:inline-block">
                    Target 1 Hari +{sessionMetrics.targetLabel} · Batas -{sessionMetrics.lossLabel}
                  </span>

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handlePauseSession}
                    data-testid="pause-session-btn"
                    className="flex h-8 items-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-3 text-xs font-semibold text-[#FAFAFA] transition-colors hover:border-[#3F3F46] disabled:opacity-50"
                  >
                    <PauseCircle className="h-3.5 w-3.5 text-[#A1A1AA]" />
                    <span>Keluar / Jeda</span>
                  </button>
                </div>
              </div>

              <div className="mt-3 h-1 w-full overflow-hidden rounded-sm bg-[#27272A]">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${Math.max(2, dailyTargetPct)}%`,
                    backgroundColor: sessionMetrics.pnl < 0 ? "#F6465D" : "#00C087",
                  }}
                />
              </div>
            </section>

            {/* Two-Column Execution Layout */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
              {/* === RIGHT / TOP: AUTONOMOUS LIVE RADAR OR ACTIVE MT5 ORDER TICKET === */}
              <section className="order-1 space-y-4 lg:order-2">
                {!activePlan ? (
                  /* --- C1: AUTONOMOUS LIVE RADAR (ZERO MANUAL REFRESH BUTTON!) --- */
                  <div
                    data-testid="waiting-monitor-card"
                    className="overflow-hidden rounded-md border border-[#27272A] bg-[#111114]"
                  >
                    <div className="flex items-center justify-between border-b border-[#27272A] px-4 py-3">
                      <span className="font-mono text-xs font-semibold text-[#A1A1AA]">
                        Rencana #{session.total_plans_generated + 1}
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold text-[#00C087]">
                        <span className="relative flex h-2 w-2">
                          <span className="radar-pulse absolute inline-flex h-full w-full rounded-full bg-[#00C087]" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-[#00C087]" />
                        </span>
                        <span>Pantauan Otomatis Aktif</span>
                      </span>
                    </div>

                    <div className="p-4">
                      <div className="flex items-start gap-3">
                        <Radio className="mt-0.5 h-5 w-5 shrink-0 text-[#00C087]" />
                        <div>
                          <h2 className="text-base font-bold tracking-tight text-[#FAFAFA]">
                            Menunggu Peluang Terbaik
                          </h2>
                          <p className="mt-0.5 text-xs text-[#A1A1AA]">
                            Biarkan halaman ini terbuka — sinyal valid akan muncul & berbunyi otomatis tanpa perlu klik refresh.
                          </p>
                        </div>
                      </div>

                      <p className="mt-3.5 rounded-md border border-[#27272A] bg-[#09090B] px-3 py-2.5 text-xs leading-relaxed text-[#D4D4D8]">
                        {budgetHoldMsg ??
                          scanData?.waitReason ??
                          "Memantau 5m, 15m, 1H, dan 4H secara real-time untuk memilih satu setup paling bersih."}
                      </p>

                      {scanError && (
                        <div className="mt-3 rounded-md border border-[#F6465D]/40 bg-[#F6465D]/10 px-3 py-2 text-xs text-[#FCA5A5]">
                          {scanError}
                        </div>
                      )}

                      {scanData?.timeframeSummaries && (
                        <div className="mt-3.5 divide-y divide-[#27272A] overflow-hidden rounded-md border border-[#27272A] bg-[#09090B]">
                          {scanData.timeframeSummaries.map((row) => (
                            <div
                              key={row.timeframe}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="w-8 font-mono font-bold text-[#FAFAFA]">
                                  {row.timeframe}
                                </span>
                                <span className="text-[#A1A1AA]">{row.reason}</span>
                              </div>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                  row.bias === "BULLISH"
                                    ? "bg-[#00C087]/15 text-[#00C087]"
                                    : row.bias === "BEARISH"
                                      ? "bg-[#F6465D]/15 text-[#F6465D]"
                                      : "bg-[#18181B] text-[#71717A]"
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

                      <div
                        data-testid="auto-radar-footer"
                        className="mt-3.5 flex items-center justify-between border-t border-[#27272A] pt-3 text-[11px] text-[#71717A]"
                      >
                        <span>Pemindaian otomatis setiap 15 detik</span>
                        {lastCheckedClock && (
                          <span className="font-mono text-[10px] tabular-nums text-[#A1A1AA]">
                            {lastCheckedClock}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : activePlan.status === "PENDING" ? (
                  /* --- C2: MT5 EXECUTION ORDER TICKET --- */
                  <div
                    data-testid="pending-plan-card"
                    className="overflow-hidden rounded-md border border-[#27272A] bg-[#111114]"
                  >
                    <div
                      className="h-1 w-full"
                      style={{
                        backgroundColor:
                          activePlan.action === "BUY" ? "#00C087" : "#F6465D",
                      }}
                    />

                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-medium text-[#A1A1AA]">
                          Rencana #{activePlan.plan_number} · {activePlan.timeframe}
                        </span>
                        <span className="rounded border border-[#3F3F46] bg-[#18181B] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FAFAFA]">
                          Grade {activePlan.grade}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center gap-2">
                        {activePlan.action === "BUY" ? (
                          <ArrowUpRight className="h-6 w-6 text-[#00C087]" />
                        ) : (
                          <ArrowDownRight className="h-6 w-6 text-[#F6465D]" />
                        )}
                        <h2
                          className={`text-2xl font-extrabold tracking-tight ${
                            activePlan.action === "BUY"
                              ? "text-[#00C087]"
                              : "text-[#F6465D]"
                          }`}
                        >
                          {activePlan.action} XAU/USD
                        </h2>
                      </div>

                      {/* Lot Copy Bar */}
                      <div className="mt-3.5 flex items-center justify-between rounded-md border border-[#27272A] bg-[#09090B] px-3.5 py-2.5">
                        <div>
                          <div className="text-[11px] text-[#71717A]">Ukuran Lot MT5</div>
                          <div className="font-mono text-lg font-bold text-[#FAFAFA] tabular-nums">
                            {Number(activePlan.lot_size).toFixed(2)} lot
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy("lot", Number(activePlan.lot_size).toFixed(2))
                          }
                          className="flex h-8 items-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-3 text-xs font-semibold text-[#FAFAFA] hover:border-[#3F3F46]"
                        >
                          {copiedKey === "lot" ? (
                            <Check className="h-3.5 w-3.5 text-[#00C087]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>Salin Lot</span>
                        </button>
                      </div>

                      {/* Entry / SL / TP */}
                      <div className="mt-2 divide-y divide-[#27272A]">
                        <CopyLevelRow
                          label="Entry"
                          sublabel="Harga masuk MT5"
                          valueText={Number(activePlan.signal_entry).toFixed(2)}
                          copyValue={Number(activePlan.signal_entry).toFixed(2)}
                          accentColor="#F0B90B"
                          copiedKey={copiedKey}
                          itemKey="entry"
                          onCopy={handleCopy}
                        />
                        <CopyLevelRow
                          label="Stop Loss"
                          sublabel={`Jarak $${Number(activePlan.sl_distance_usd).toFixed(2)}`}
                          valueText={Number(activePlan.stop_loss).toFixed(2)}
                          copyValue={Number(activePlan.stop_loss).toFixed(2)}
                          accentColor="#F6465D"
                          rightExtra={formatNativeAmount(
                            session.account_mode,
                            {
                              idr: -Math.abs(Number(activePlan.est_risk_idr)),
                              usc: -Math.abs(
                                Number(
                                  activePlan.est_risk_usd ??
                                    Number(activePlan.est_risk_idr) /
                                      Number(session.usd_idr_rate)
                                ) * 100
                              ),
                              usd: -Math.abs(
                                Number(
                                  activePlan.est_risk_usd ??
                                    Number(activePlan.est_risk_idr) /
                                      Number(session.usd_idr_rate)
                                )
                              ),
                            },
                            true
                          )}
                          copiedKey={copiedKey}
                          itemKey="sl"
                          onCopy={handleCopy}
                        />
                        <CopyLevelRow
                          label="Take Profit"
                          sublabel="Target 1x rencana"
                          valueText={Number(activePlan.take_profit).toFixed(2)}
                          copyValue={Number(activePlan.take_profit).toFixed(2)}
                          accentColor="#00C087"
                          rightExtra={formatNativeAmount(
                            session.account_mode,
                            {
                              idr: Math.abs(Number(activePlan.est_reward_idr)),
                              usc: Math.abs(
                                Number(
                                  activePlan.est_reward_usd ??
                                    Number(activePlan.est_reward_idr) /
                                      Number(session.usd_idr_rate)
                                ) * 100
                              ),
                              usd: Math.abs(
                                Number(
                                  activePlan.est_reward_usd ??
                                    Number(activePlan.est_reward_idr) /
                                      Number(session.usd_idr_rate)
                                )
                              ),
                            },
                            true
                          )}
                          copiedKey={copiedKey}
                          itemKey="tp"
                          onCopy={handleCopy}
                        />
                      </div>

                      {pendingPsychologyLine && (
                        <div
                          data-testid="plan-psychology-line"
                          className="mt-2.5 rounded-md border border-[#27272A] bg-[#09090B] px-3 py-2 text-[11px] leading-relaxed text-[#A1A1AA]"
                        >
                          {pendingPsychologyLine}
                        </div>
                      )}

                      <div className="mt-3">
                        <label className="block text-[11px] text-[#71717A]">
                          Harga entry aktual di MT5 (opsional)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder={Number(activePlan.signal_entry).toFixed(2)}
                          value={actualEntryInput}
                          onChange={(e) => setActualEntryInput(e.target.value)}
                          className="mt-1 h-9 w-full rounded-md border border-[#27272A] bg-[#09090B] px-3 font-mono text-sm text-[#FAFAFA] focus:border-[#2962FF] focus:outline-none"
                        />
                      </div>

                      <div className="mt-3.5 flex gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={handleConfirmEntry}
                          data-testid="confirm-entry-btn"
                          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-md bg-[#00C087] px-4 text-sm font-bold text-[#041810] transition-colors hover:bg-[#10D49B] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Saya Sudah Entry</span>
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleCloseOrSkipPlan("SKIPPED")}
                          data-testid="skip-plan-btn"
                          className="flex h-11 items-center justify-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-3.5 text-xs font-semibold text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-50"
                        >
                          <SkipForward className="h-4 w-4" />
                          <span>Lewati</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* --- C3: EXECUTING — 3-STAGE SL+ GUARDIAN --- */
                  <div
                    data-testid="executing-plan-card"
                    className="overflow-hidden rounded-md border border-[#27272A] bg-[#111114]"
                  >
                    <div
                      className="h-1 w-full"
                      style={{
                        backgroundColor:
                          slPlusGuidance?.stage === "SL_PLUS"
                            ? "#00C087"
                            : slPlusGuidance?.stage === "BE_PLUS"
                              ? "#F0B90B"
                              : "#2962FF",
                      }}
                    />

                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-[#A1A1AA]">
                          Rencana #{activePlan.plan_number} · {activePlan.action}{" "}
                          {Number(activePlan.lot_size).toFixed(2)} lot
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                            slPlusGuidance?.stage === "SL_PLUS"
                              ? "bg-[#00C087]/15 text-[#00C087]"
                              : slPlusGuidance?.stage === "BE_PLUS"
                                ? "bg-[#F0B90B]/15 text-[#F0B90B]"
                                : "bg-[#18181B] text-[#FAFAFA]"
                          }`}
                        >
                          {slPlusGuidance?.badgeText ?? "TAHAN POSISI"}
                        </span>
                      </div>

                      {slPlusGuidance && (
                        <div className="mt-3 flex items-baseline justify-between rounded-md border border-[#27272A] bg-[#09090B] px-3.5 py-3 font-mono tabular-nums">
                          <div>
                            <div className="font-sans text-[11px] text-[#71717A]">
                              Floating
                            </div>
                            <div
                              className={`text-xl font-bold ${
                                slPlusGuidance.floatingPnlUsc >= 0
                                  ? "text-[#00C087]"
                                  : "text-[#F6465D]"
                              }`}
                            >
                              {formatNativeAmount(
                                session.account_mode,
                                {
                                  idr: slPlusGuidance.floatingPnlIdr,
                                  usc: slPlusGuidance.floatingPnlUsc,
                                  usd: slPlusGuidance.floatingPnlUsc / 100,
                                },
                                true
                              )}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-sans text-[11px] text-[#71717A]">
                              Progres
                            </div>
                            <div
                              className={`text-base font-bold ${
                                slPlusGuidance.currentR >= 0
                                  ? "text-[#00C087]"
                                  : "text-[#F6465D]"
                              }`}
                            >
                              {slPlusGuidance.currentR >= 0 ? "+" : ""}
                              {slPlusGuidance.currentR.toFixed(2)}R
                            </div>
                          </div>
                        </div>
                      )}

                      {slPlusGuidance && (
                        <div className="mt-3 rounded-md border border-[#27272A] bg-[#18181B] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-sm font-bold text-[#FAFAFA]">
                              {slPlusGuidance.headline}
                            </div>
                            {slPlusGuidance.recommendedSl !== null && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(
                                    "slplus",
                                    slPlusGuidance.recommendedSl!.toFixed(2)
                                  )
                                }
                                className="flex h-8 items-center gap-1.5 rounded bg-[#FAFAFA] px-2.5 font-mono text-xs font-bold text-[#09090B]"
                              >
                                {copiedKey === "slplus" ? (
                                  <Check className="h-3.5 w-3.5 text-[#00C087]" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>Salin SL+</span>
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                            {slPlusGuidance.detail}
                          </p>
                        </div>
                      )}

                      {slPlusGuidance?.hitAlertMessage && (
                        <div className="mt-3 rounded-md border border-[#F0B90B]/40 bg-[#F0B90B]/10 px-3 py-2 text-xs font-semibold text-[#F0B90B]">
                          {slPlusGuidance.hitAlertMessage}
                        </div>
                      )}

                      <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A] font-mono text-xs tabular-nums">
                        <div className="bg-[#09090B] p-2.5">
                          <div className="font-sans text-[10px] text-[#71717A]">Entry</div>
                          <div className="mt-0.5 font-bold text-[#F0B90B]">
                            {Number(
                              activePlan.actual_mt5_entry ?? activePlan.signal_entry
                            ).toFixed(2)}
                          </div>
                        </div>
                        <div className="bg-[#09090B] p-2.5">
                          <div className="font-sans text-[10px] text-[#71717A]">SL Awal</div>
                          <div className="mt-0.5 font-bold text-[#F6465D]">
                            {Number(activePlan.stop_loss).toFixed(2)}
                          </div>
                        </div>
                        <div className="bg-[#09090B] p-2.5">
                          <div className="font-sans text-[10px] text-[#71717A]">TP</div>
                          <div className="mt-0.5 font-bold text-[#00C087]">
                            {Number(activePlan.take_profit).toFixed(2)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4">
                        <div className="mb-2 text-[11px] font-medium text-[#A1A1AA]">
                          Catat Hasil di MT5
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleCloseOrSkipPlan("HIT_TP")}
                            className="h-10 rounded-md border border-[#00C087]/40 bg-[#00C087]/12 text-xs font-bold text-[#00C087] transition-colors hover:bg-[#00C087]/22"
                          >
                            Hit TP
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleCloseOrSkipPlan("HIT_SL_PLUS")}
                            className="h-10 rounded-md border border-[#F0B90B]/40 bg-[#F0B90B]/12 text-xs font-bold text-[#F0B90B] transition-colors hover:bg-[#F0B90B]/22"
                          >
                            Hit SL+
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleCloseOrSkipPlan("HIT_SL")}
                            className="h-10 rounded-md border border-[#F6465D]/40 bg-[#F6465D]/12 text-xs font-bold text-[#F6465D] transition-colors hover:bg-[#F6465D]/22"
                          >
                            Hit SL
                          </button>
                        </div>

                        {!manualCloseMode ? (
                          <button
                            type="button"
                            onClick={() => {
                              setManualExitInput(livePrice ? livePrice.toFixed(2) : "");
                              setManualCloseMode(true);
                            }}
                            className="mt-2 w-full py-1 text-center text-[11px] text-[#71717A] hover:text-[#FAFAFA]"
                          >
                            Tutup manual di harga lain
                          </button>
                        ) : (
                          <div className="mt-2.5 flex gap-2">
                            <input
                              type="number"
                              step="0.01"
                              placeholder="Harga tutup"
                              value={manualExitInput}
                              onChange={(e) => setManualExitInput(e.target.value)}
                              className="h-9 flex-1 rounded-md border border-[#27272A] bg-[#09090B] px-3 font-mono text-xs text-[#FAFAFA] focus:border-[#2962FF] focus:outline-none"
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
                              className="h-9 rounded-md bg-[#FAFAFA] px-3.5 text-xs font-bold text-[#09090B]"
                            >
                              Simpan
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Collapsible Today's Plans with Edit + Delete Controls */}
                {todayPlans.length > 0 && (
                  <div className="rounded-md border border-[#27272A] bg-[#111114]">
                    <button
                      type="button"
                      onClick={() => setShowTodayPlans((v) => !v)}
                      className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-[#FAFAFA]"
                    >
                      <span>Rencana Hari Ini ({todayPlans.length})</span>
                      {showTodayPlans ? (
                        <ChevronUp className="h-4 w-4 text-[#71717A]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#71717A]" />
                      )}
                    </button>

                    {showTodayPlans && (
                      <div className="divide-y divide-[#27272A] border-t border-[#27272A]">
                        {todayPlans.map((p) => {
                          const isClosed = !["PENDING", "EXECUTING"].includes(p.status);
                          const isEditing = editingPlanId === p.id;
                          return (
                            <div key={p.id} className="px-4 py-3 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <span className="font-mono font-bold text-[#FAFAFA]">
                                    #{p.plan_number} {p.action}
                                  </span>
                                  <span className="ml-2 font-mono text-[11px] text-[#71717A]">
                                    {p.timeframe} · {formatWibDateTime(p.created_at_wib)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-mono text-xs font-bold ${
                                      p.status === "HIT_TP"
                                        ? "text-[#00C087]"
                                        : p.status === "HIT_SL_PLUS"
                                          ? "text-[#F0B90B]"
                                          : p.status === "HIT_SL"
                                            ? "text-[#F6465D]"
                                            : "text-[#A1A1AA]"
                                    }`}
                                  >
                                    {p.status === "SKIPPED"
                                      ? "Dilewati"
                                      : !isClosed
                                        ? "Aktif"
                                        : formatNativeAmount(
                                            session.account_mode,
                                            {
                                              idr: Number(p.realized_pnl_idr ?? 0),
                                              usc: Number(p.realized_pnl_usc ?? 0),
                                              usd: Number(
                                                p.realized_pnl_usd ??
                                                  Number(p.realized_pnl_usc ?? 0) / 100
                                              ),
                                            },
                                            true
                                          )}
                                  </span>
                                  {isClosed && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        isEditing ? setEditingPlanId(null) : openEditPlan(p)
                                      }
                                      aria-label={`Koreksi rencana ${p.plan_number}`}
                                      title="Koreksi Hasil"
                                      className="rounded border border-[#27272A] p-1 text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA]"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => handleDeletePlan(p)}
                                    aria-label={`Hapus rencana ${p.plan_number}`}
                                    title="Hapus Rencana"
                                    className="rounded border border-[#27272A] p-1 text-[#71717A] hover:border-[#F6465D]/50 hover:text-[#F6465D]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>

                              {isEditing && (
                                <div className="mt-2.5 space-y-2.5 rounded-md border border-[#27272A] bg-[#09090B] p-3">
                                  <div className="text-[11px] font-semibold text-[#FAFAFA]">
                                    Koreksi Hasil Rencana #{p.plan_number}
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {(
                                      [
                                        ["HIT_TP", "Hit TP"],
                                        ["HIT_SL_PLUS", "Hit SL+"],
                                        ["HIT_SL", "Hit SL"],
                                        ["CLOSED_MANUAL", "Manual"],
                                        ["SKIPPED", "Dilewati"],
                                      ] as const
                                    ).map(([st, lbl]) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() => setEditStatus(st)}
                                        className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                                          editStatus === st
                                            ? "border-[#2962FF] bg-[#2962FF]/15 text-white"
                                            : "border-[#27272A] bg-[#111114] text-[#A1A1AA]"
                                        }`}
                                      >
                                        {lbl}
                                      </button>
                                    ))}
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <label className="text-[10px] text-[#A1A1AA]">
                                      Entry MT5
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={editEntryStr}
                                        onChange={(e) => setEditEntryStr(e.target.value)}
                                        className="mt-1 h-8 w-full rounded border border-[#27272A] bg-[#111114] px-2 font-mono text-xs text-[#FAFAFA]"
                                      />
                                    </label>
                                    {editStatus === "CLOSED_MANUAL" && (
                                      <label className="text-[10px] text-[#A1A1AA]">
                                        Harga Tutup
                                        <input
                                          type="number"
                                          step="0.01"
                                          value={editExitStr}
                                          onChange={(e) => setEditExitStr(e.target.value)}
                                          className="mt-1 h-8 w-full rounded border border-[#27272A] bg-[#111114] px-2 font-mono text-xs text-[#FAFAFA]"
                                        />
                                      </label>
                                    )}
                                  </div>
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingPlanId(null)}
                                      className="rounded px-2.5 py-1 text-[11px] text-[#A1A1AA]"
                                    >
                                      Batal
                                    </button>
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => handleSaveEditPlan(p)}
                                      className="rounded bg-[#FAFAFA] px-3 py-1 text-[11px] font-bold text-[#09090B]"
                                    >
                                      Simpan Koreksi
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* === LEFT / BOTTOM: CONTEXT CHART === */}
              <section className="order-2 overflow-hidden rounded-md border border-[#27272A] bg-[#111114] lg:order-1">
                <div className="flex items-center justify-between border-b border-[#27272A] px-3.5 py-2">
                  <span className="font-mono text-xs font-semibold text-[#FAFAFA]">
                    XAU/USD · {chartTf}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {(["5m", "15m", "1H", "4H"] as Timeframe[]).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setChartTf(tf)}
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                          chartTf === tf
                            ? "bg-[#2962FF] text-white"
                            : "text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]"
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-[340px] sm:h-[440px] lg:h-[540px]">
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
              </section>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
