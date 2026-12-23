"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Pencil,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import AppNavBar from "./AppNavBar";
import {
  loadLocalPlans,
  loadLocalSessions,
  recomputeLocalSessionRollup,
  saveLocalPlans,
  saveLocalSessions,
} from "@/lib/localFallbackStore";
import {
  calculateTradePnl,
  DEFAULT_CENT_CONTRACT_OZ,
  formatIdr,
  formatNativeAmount,
  formatUsc,
  round2,
} from "@/lib/lotSizing";
import type {
  DailySessionRecord,
  LiveQuote,
  PersonalBucketStat,
  PlanStatus,
  StoredTradePlan,
} from "@/lib/types";
import { formatWibDateLabel, formatWibDateTime } from "@/lib/wibTime";

interface PerformanceSummary {
  personalWinRatePct: number;
  marketWinRatePct: number;
  bestSession: string | null;
  bestTimeframe: string | null;
  totalEvaluatedTrades: number;
  accuracyTrend: { step: number; winRate: number }[];
  bySession: Record<string, PersonalBucketStat>;
  byTimeframe: Record<string, PersonalBucketStat>;
}

const SESSION_NAME_ID: Record<string, string> = {
  ASIA: "Asia",
  LONDON: "London",
  OVERLAP: "London–NY",
  NEW_YORK: "New York",
  ROLLOVER: "Rollover",
};

function formatStatusBadge(status: DailySessionRecord["status"]) {
  if (status === "LOCKED_TARGET") {
    return {
      label: "Target Tercapai",
      cls: "border-[#00C087]/40 bg-[#00C087]/10 text-[#00C087]",
    };
  }
  if (status === "LOCKED_LOSS") {
    return {
      label: "Batas Rugi",
      cls: "border-[#F6465D]/40 bg-[#F6465D]/10 text-[#F6465D]",
    };
  }
  if (status === "PAUSED" || status === "CLOSED_MANUAL") {
    return {
      label: "Dijeda",
      cls: "border-[#27272A] bg-[#18181B] text-[#A1A1AA]",
    };
  }
  return {
    label: "Aktif",
    cls: "border-[#2962FF]/40 bg-[#2962FF]/10 text-[#60A5FA]",
  };
}

function formatPlanStatusLabel(status: StoredTradePlan["status"]): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "HIT_TP":
      return { label: "Hit TP", cls: "text-[#00C087]" };
    case "HIT_SL_PLUS":
      return { label: "Hit SL+", cls: "text-[#F0B90B]" };
    case "HIT_SL":
      return { label: "Hit SL", cls: "text-[#F6465D]" };
    case "CLOSED_MANUAL":
      return { label: "Tutup Manual", cls: "text-[#FAFAFA]" };
    case "SKIPPED":
      return { label: "Dilewati", cls: "text-[#71717A]" };
    case "EXECUTING":
      return { label: "Sedang Jalan", cls: "text-[#F0B90B]" };
    default:
      return { label: "Menunggu", cls: "text-[#A1A1AA]" };
  }
}

export default function HistoryLearningView() {
  const [sessions, setSessions] = useState<DailySessionRecord[]>([]);
  const [plans, setPlans] = useState<StoredTradePlan[]>([]);
  const [perf, setPerf] = useState<PerformanceSummary | null>(null);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("supabase");
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"ALL" | "REAL" | "DEMO">("ALL");
  const [hoveredStep, setHoveredStep] = useState<number | null>(null);

  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<PlanStatus>("HIT_TP");
  const [editEntryStr, setEditEntryStr] = useState<string>("");
  const [editExitStr, setEditExitStr] = useState<string>("");
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [histRes, perfRes, quoteRes] = await Promise.all([
        fetch("/api/history", { cache: "no-store" }),
        fetch("/api/learning", { cache: "no-store" }),
        fetch("/api/quote?tf=15m&bar=0", { cache: "no-store" }).catch(() => null),
      ]);

      const histJson = (await histRes.json()) as {
        storageMode?: "supabase" | "local";
        sessions?: DailySessionRecord[];
        plans?: StoredTradePlan[];
      };

      const mode = histJson.storageMode ?? "local";
      setStorageMode(mode);

      if (mode === "supabase") {
        setSessions(histJson.sessions ?? []);
        setPlans(histJson.plans ?? []);
      } else {
        setSessions(loadLocalSessions());
        setPlans(loadLocalPlans());
      }

      if (perfRes.ok) {
        const pJson = (await perfRes.json()) as { summary?: PerformanceSummary };
        if (pJson.summary) setPerf(pJson.summary);
      }

      if (quoteRes && quoteRes.ok) {
        const qJson = (await quoteRes.json()) as { quote?: LiveQuote };
        if (qJson.quote?.price) setLivePrice(qJson.quote.price);
      }
    } catch {
      setStorageMode("local");
      setSessions(loadLocalSessions());
      setPlans(loadLocalPlans());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const { realStats, demoStats } = useMemo(() => {
    const realSessions = sessions.filter((s) => s.account_mode !== "DEMO_USD");
    const demoSessions = sessions.filter((s) => s.account_mode === "DEMO_USD");

    const summarize = (list: DailySessionRecord[]) => {
      const days = list.length;
      const totalPlans = list.reduce(
        (s, d) => s + Number(d.total_plans_generated || 0),
        0
      );
      const totalTp = list.reduce((s, d) => s + Number(d.count_tp || 0), 0);
      const totalSlPlus = list.reduce(
        (s, d) => s + Number(d.count_sl_plus || 0),
        0
      );
      const totalSl = list.reduce((s, d) => s + Number(d.count_sl || 0), 0);
      const closed = totalTp + totalSlPlus + totalSl;
      const winRate =
        closed > 0 ? Math.round(((totalTp + totalSlPlus) / closed) * 100) : null;
      const netIdr = list.reduce((s, d) => s + Number(d.net_pnl_idr || 0), 0);
      const netUsc = list.reduce((s, d) => s + Number(d.net_pnl_usc || 0), 0);
      return {
        days,
        totalPlans,
        totalTp,
        totalSlPlus,
        totalSl,
        closed,
        winRate,
        netIdr,
        netUsc,
      };
    };

    return {
      realStats: summarize(realSessions),
      demoStats: summarize(demoSessions),
    };
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    if (filterMode === "REAL")
      return sessions.filter((s) => s.account_mode !== "DEMO_USD");
    if (filterMode === "DEMO")
      return sessions.filter((s) => s.account_mode === "DEMO_USD");
    return sessions;
  }, [sessions, filterMode]);

  const plansBySessionId = useMemo(() => {
    const map = new Map<string, StoredTradePlan[]>();
    for (const p of plans) {
      const list = map.get(p.session_id) ?? [];
      list.push(p);
      map.set(p.session_id, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.plan_number - b.plan_number);
    }
    return map;
  }, [plans]);

  const trendChart = useMemo(() => {
    const pts = perf?.accuracyTrend ?? [];
    if (pts.length < 2) return null;
    const W = 520;
    const H = 148;
    const padL = 38;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const coords = pts.map((p, i) => {
      const x = padL + (i / (pts.length - 1)) * innerW;
      const clamped = Math.max(0, Math.min(100, p.winRate));
      const y = padT + ((100 - clamped) / 100) * innerH;
      return { x, y, step: p.step, winRate: clamped };
    });

    const polyline = coords
      .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `M ${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} L ${coords
      .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" L ")} L ${coords[coords.length - 1].x.toFixed(1)},${(
      padT + innerH
    ).toFixed(1)} Z`;

    const latest = coords[coords.length - 1].winRate;
    const first = coords[0].winRate;

    return {
      W,
      H,
      padL,
      padR,
      padT,
      innerW,
      innerH,
      coords,
      polyline,
      areaPath,
      latest,
      rising: latest >= first,
    };
  }, [perf]);

  const activePoint =
    trendChart && hoveredStep !== null
      ? trendChart.coords.find((c) => c.step === hoveredStep) ?? null
      : null;

  const combinedClosed = realStats.closed + demoStats.closed;
  const userWinRatePct =
    combinedClosed > 0
      ? Math.round(
          ((realStats.totalTp +
            realStats.totalSlPlus +
            demoStats.totalTp +
            demoStats.totalSlPlus) /
            combinedClosed) *
            100
        )
      : null;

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

  const handleSaveEditPlan = async (
    sess: DailySessionRecord,
    plan: StoredTradePlan
  ) => {
    setSavingEdit(true);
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
          Number.isFinite(parsedExit) && parsedExit > 100
            ? round2(parsedExit)
            : entry;
      }

      const pnl =
        editStatus === "SKIPPED"
          ? { pnlIdr: 0, pnlUsc: 0, pnlUsd: 0 }
          : calculateTradePnl({
              direction: dir,
              entryPrice: entry,
              exitPrice: exitPx,
              lotSize: Number(plan.lot_size),
              accountMode: sess.account_mode,
              usdIdrRate: Number(sess.usd_idr_rate),
              centContractOz:
                Number(sess.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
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
            sl_plus_reached:
              editStatus === "HIT_SL_PLUS" ? true : plan.sl_plus_reached,
          }),
        });
        if (!res.ok) throw new Error("Gagal menyimpan koreksi");
        const data = (await res.json()) as {
          plan: StoredTradePlan;
          session: DailySessionRecord;
        };
        setSessions((prev) =>
          prev.map((s) => (s.id === data.session.id ? data.session : s))
        );
        setPlans((prev) =>
          prev.map((p) => (p.id === data.plan.id ? data.plan : p))
        );
      } else {
        const allPlans = loadLocalPlans().map((p) =>
          p.id === plan.id
            ? {
                ...p,
                status: editStatus,
                actual_mt5_entry: entry,
                realized_pnl_idr: pnl.pnlIdr,
                realized_pnl_usc: pnl.pnlUsc,
                realized_pnl_usd: pnl.pnlUsd,
                sl_plus_reached:
                  editStatus === "HIT_SL_PLUS" ? true : p.sl_plus_reached,
              }
            : p
        );
        saveLocalPlans(allPlans);
        const updSess = recomputeLocalSessionRollup(sess, allPlans);
        const allSess = loadLocalSessions().map((s) =>
          s.id === updSess.id ? updSess : s
        );
        saveLocalSessions(allSess);
        setSessions(allSess);
        setPlans(allPlans);
      }

      setEditingPlanId(null);
      showToast("Koreksi hasil tersimpan & rekap diperbarui.");
    } catch {
      showToast("Gagal menyimpan koreksi. Pastikan PIN terbuka.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePlan = async (
    sess: DailySessionRecord,
    plan: StoredTradePlan
  ) => {
    setSavingEdit(true);
    try {
      if (storageMode === "supabase") {
        const res = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete", plan_id: plan.id }),
        });
        if (!res.ok) throw new Error("Gagal menghapus rencana");
        const data = (await res.json()) as { session: DailySessionRecord };
        setSessions((prev) =>
          prev.map((s) => (s.id === data.session.id ? data.session : s))
        );
        setPlans((prev) => prev.filter((p) => p.id !== plan.id));
      } else {
        const remaining = loadLocalPlans().filter((p) => p.id !== plan.id);
        saveLocalPlans(remaining);
        const updSess = recomputeLocalSessionRollup(sess, remaining);
        const allSess = loadLocalSessions().map((s) =>
          s.id === updSess.id ? updSess : s
        );
        saveLocalSessions(allSess);
        setSessions(allSess);
        setPlans(remaining);
      }
      if (editingPlanId === plan.id) setEditingPlanId(null);
      showToast(`Rencana #${plan.plan_number} dihapus & rekap diperbarui.`);
    } catch {
      showToast("Gagal menghapus rencana.");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#09090B] pb-24 text-[#FAFAFA] md:pb-12">
      <AppNavBar
        livePrice={livePrice}
        streamLive={livePrice !== null}
        rightSlot={
          <Link
            href="/trade"
            className="hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#FAFAFA] px-3 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7] sm:flex"
          >
            <span>Mulai Trading</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-md border border-[#3F3F46] bg-[#18181B] px-4 py-2.5 text-center text-xs font-medium text-[#FAFAFA] shadow-2xl md:bottom-6">
          {toastMsg}
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-3 pt-5 sm:px-4">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#27272A] pb-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA] sm:text-xl">
              Riwayat & Performa
            </h1>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Rekap hasil trading harian (WIB), performa pribadi, dan perkembangan akurasi.
            </p>
          </div>
          {demoStats.days > 0 && (
            <span className="text-[11px] text-[#71717A]">
              Akun Demo tidak dicampur ke akumulasi uang asli
            </span>
          )}
        </div>

        {/* === 1. INSTITUTIONAL 4-COLUMN KPI STRIP === */}
        <section
          aria-label="Ringkasan performa akun kamu"
          data-testid="real-money-summary"
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A] lg:grid-cols-4">
            <div className="bg-[#111114] p-4">
              <div className="text-[11px] font-medium text-[#71717A]">
                Hasil Bersih Asli
              </div>
              <div
                className={`mt-1.5 font-mono text-lg font-bold tabular-nums sm:text-xl ${
                  realStats.netIdr >= 0 ? "text-[#00C087]" : "text-[#F6465D]"
                }`}
              >
                {formatIdr(realStats.netIdr, true)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#71717A] tabular-nums">
                {formatUsc(realStats.netUsc, true)}
              </div>
            </div>

            <div data-testid="personal-winrate-card" className="bg-[#111114] p-4">
              <div className="text-[11px] font-medium text-[#71717A]">
                Win Rate Kamu
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-[#FAFAFA] tabular-nums sm:text-xl">
                {userWinRatePct !== null ? `${userWinRatePct}%` : "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#71717A]">
                {combinedClosed > 0
                  ? `${combinedClosed} transaksi selesai`
                  : "Belum ada transaksi selesai"}
              </div>
            </div>

            <div className="bg-[#111114] p-4">
              <div className="text-[11px] font-medium text-[#71717A]">
                Sesi Terkuat
              </div>
              <div className="mt-1.5 text-lg font-bold text-[#FAFAFA] sm:text-xl">
                {perf?.bestSession
                  ? (SESSION_NAME_ID[perf.bestSession] ?? perf.bestSession)
                  : "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#71717A]">
                Akurasi tertinggi
              </div>
            </div>

            <div className="bg-[#111114] p-4">
              <div className="text-[11px] font-medium text-[#71717A]">
                Timeframe Terkuat
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-[#FAFAFA] sm:text-xl">
                {perf?.bestTimeframe ?? "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#71717A]">
                Paling konsisten
              </div>
            </div>
          </div>

          {perf && perf.marketWinRatePct > 0 && (
            <div
              data-testid="engine-reference-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#27272A] bg-[#111114] px-4 py-2.5 text-xs"
            >
              <span className="text-[#A1A1AA]">
                Referensi Akurasi Sinyal Historis (bukan win rate pribadi kamu)
              </span>
              <span className="font-mono font-bold text-[#00C087] tabular-nums">
                {perf.marketWinRatePct.toFixed(0)}%
              </span>
            </div>
          )}
        </section>

        {/* === 2. SEPARATE DEMO USD PRACTICE SUMMARY === */}
        {demoStats.days > 0 && (
          <section
            data-testid="demo-performance-card"
            className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#2962FF]/35 bg-[#2962FF]/[0.06] px-4 py-3"
          >
            <div className="flex items-center gap-3">
              <span className="rounded border border-[#2962FF]/45 bg-[#2962FF]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#60A5FA]">
                DEMO USD
              </span>
              <div>
                <div className="text-xs font-semibold text-[#FAFAFA]">
                  Ringkasan Latihan Demo ({demoStats.days} hari · {demoStats.totalPlans} rencana)
                </div>
                <div className="text-[11px] text-[#A1A1AA]">
                  Hanya mencatat data performa — nominal uang tidak masuk ke akumulasi saldo asli.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
              <span>
                Win Rate{" "}
                <strong className="text-[#FAFAFA]">
                  {demoStats.winRate !== null ? `${demoStats.winRate}%` : "—"}
                </strong>
              </span>
              <span>
                TP <strong className="text-[#00C087]">{demoStats.totalTp}</strong>
              </span>
              <span>
                SL+ <strong className="text-[#F0B90B]">{demoStats.totalSlPlus}</strong>
              </span>
              <span>
                SL <strong className="text-[#F6465D]">{demoStats.totalSl}</strong>
              </span>
            </div>
          </section>
        )}

        {/* === 3. INTERACTIVE ACCURACY TREND CHART === */}
        <section
          aria-label="Perkembangan akurasi"
          data-testid="performance-insights"
          className="rounded-md border border-[#27272A] bg-[#111114] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#2962FF]" />
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                Perkembangan Akurasi
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {activePoint ? (
                <span className="rounded border border-[#2962FF]/45 bg-[#2962FF]/15 px-2 py-0.5 font-mono text-xs font-semibold text-white tabular-nums">
                  Tahap #{activePoint.step} · {activePoint.winRate.toFixed(0)}%
                </span>
              ) : trendChart ? (
                <span className="font-mono text-xs font-semibold text-[#00C087] tabular-nums">
                  Terkini {trendChart.latest.toFixed(0)}%
                </span>
              ) : null}
            </div>
          </div>

          {trendChart ? (
            <div className="mt-3.5 rounded-md border border-[#27272A] bg-[#09090B] p-3.5">
              <svg
                viewBox={`0 0 ${trendChart.W} ${trendChart.H}`}
                className="h-40 w-full overflow-visible"
                role="img"
                aria-label="Grafik perkembangan akurasi"
              >
                <defs>
                  <linearGradient id="aurumTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={trendChart.rising ? "#00C087" : "#2962FF"}
                      stopOpacity="0.2"
                    />
                    <stop
                      offset="100%"
                      stopColor={trendChart.rising ? "#00C087" : "#2962FF"}
                      stopOpacity="0"
                    />
                  </linearGradient>
                </defs>

                {[100, 50, 0].map((pct) => {
                  const y =
                    trendChart.padT + ((100 - pct) / 100) * trendChart.innerH;
                  return (
                    <g key={pct}>
                      <line
                        x1={trendChart.padL}
                        y1={y}
                        x2={trendChart.W - trendChart.padR}
                        y2={y}
                        stroke="#27272A"
                        strokeDasharray={pct === 50 ? "3 3" : undefined}
                        strokeWidth="1"
                      />
                      <text
                        x={trendChart.padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="#71717A"
                        fontSize="10"
                        fontFamily="var(--font-mono), monospace"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}

                <path d={trendChart.areaPath} fill="url(#aurumTrendFill)" />

                <polyline
                  fill="none"
                  stroke={trendChart.rising ? "#00C087" : "#2962FF"}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={trendChart.polyline}
                />

                {trendChart.coords.map((c, idx) => {
                  const isHovered = hoveredStep === c.step;
                  const showXLabel =
                    trendChart.coords.length <= 8 ||
                    idx === 0 ||
                    idx === trendChart.coords.length - 1 ||
                    idx % Math.ceil(trendChart.coords.length / 6) === 0;
                  return (
                    <g
                      key={c.step}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredStep(c.step)}
                      onMouseLeave={() => setHoveredStep(null)}
                      onClick={() =>
                        setHoveredStep((cur) => (cur === c.step ? null : c.step))
                      }
                    >
                      <circle cx={c.x} cy={c.y} r="10" fill="transparent" />
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r={isHovered ? "4.5" : "3"}
                        fill={isHovered ? "#FAFAFA" : "#00C087"}
                        stroke="#09090B"
                        strokeWidth="1.5"
                      />
                      {showXLabel && (
                        <text
                          x={c.x}
                          y={trendChart.H - 6}
                          textAnchor="middle"
                          fill="#71717A"
                          fontSize="10"
                          fontFamily="var(--font-mono), monospace"
                        >
                          #{c.step}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              <div className="mt-1 flex items-center justify-between text-[10px] text-[#71717A]">
                <span>Sumbu Y: Persentase Akurasi · Sumbu X: Urutan Evaluasi</span>
                <span>Arahkan / ketuk titik untuk detail</span>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-[#71717A]">
              Grafik perkembangan akurasi akan muncul otomatis setelah beberapa transaksi selesai dicatat.
            </p>
          )}

          {perf &&
            (Object.keys(perf.bySession).length > 0 ||
              Object.keys(perf.byTimeframe).length > 0) && (
              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#27272A] pt-4 sm:grid-cols-2">
                {Object.keys(perf.bySession).length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                      <Clock className="h-3.5 w-3.5 text-[#71717A]" />
                      <span>Performa per Sesi</span>
                    </div>
                    <div className="divide-y divide-[#27272A] overflow-hidden rounded-md border border-[#27272A] bg-[#09090B]">
                      {Object.entries(perf.bySession).map(([sessKey, stat]) => {
                        const wr =
                          stat.total > 0 ? Math.round((stat.wins / stat.total) * 100) : 0;
                        return (
                          <div
                            key={sessKey}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <span className="text-[#FAFAFA]">
                              {SESSION_NAME_ID[sessKey] ?? sessKey}
                            </span>
                            <span className="font-mono tabular-nums">
                              <strong
                                className={wr >= 50 ? "text-[#00C087]" : "text-[#F6465D]"}
                              >
                                {wr}%
                              </strong>
                              <span className="ml-2 text-[#71717A]">({stat.total})</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {Object.keys(perf.byTimeframe).length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                      <Layers className="h-3.5 w-3.5 text-[#71717A]" />
                      <span>Performa per Timeframe</span>
                    </div>
                    <div className="divide-y divide-[#27272A] overflow-hidden rounded-md border border-[#27272A] bg-[#09090B]">
                      {Object.entries(perf.byTimeframe).map(([tfKey, stat]) => {
                        const wr =
                          stat.total > 0 ? Math.round((stat.wins / stat.total) * 100) : 0;
                        return (
                          <div
                            key={tfKey}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <span className="font-mono font-bold text-[#FAFAFA]">
                              {tfKey}
                            </span>
                            <span className="font-mono tabular-nums">
                              <strong
                                className={wr >= 50 ? "text-[#00C087]" : "text-[#F6465D]"}
                              >
                                {wr}%
                              </strong>
                              <span className="ml-2 text-[#71717A]">({stat.total})</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
        </section>

        {/* === 4. DAILY WIB LEDGER WITH EDIT & DELETE === */}
        <section aria-label="Rekap harian WIB" data-testid="daily-history-list">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#A1A1AA]" />
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                Rekap Harian (WIB)
              </h2>
            </div>

            {sessions.length > 0 && (
              <div className="flex items-center gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A] text-[11px]">
                {(
                  [
                    ["ALL", "Semua"],
                    ["REAL", "Akun Asli"],
                    ["DEMO", "Demo"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setFilterMode(val)}
                    className={`px-3 py-1 font-semibold transition-colors ${
                      filterMode === val
                        ? "bg-[#2962FF] text-white"
                        : "bg-[#111114] text-[#A1A1AA] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="rounded-md border border-[#27272A] bg-[#111114] p-8 text-center text-xs text-[#71717A]">
              Memuat riwayat trading...
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="rounded-md border border-[#27272A] bg-[#111114] p-10 text-center">
              <Award className="mx-auto h-7 w-7 text-[#52525B]" />
              <h3 className="mt-3 text-sm font-semibold text-[#FAFAFA]">
                Belum ada riwayat trading
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-[#A1A1AA]">
                Mulai sesi harian di menu Trading untuk mencatat rencana dan hasil eksekusi MT5 Anda secara otomatis.
              </p>
              <Link
                href="/trade"
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-md bg-[#FAFAFA] px-4 text-xs font-bold text-[#09090B] hover:bg-[#E4E4E7]"
              >
                <span>Mulai Trading</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSessions.map((s) => {
                const isDemo = s.account_mode === "DEMO_USD";
                const expanded = expandedDate === s.id;
                const badge = formatStatusBadge(s.status);
                const dayPlans = plansBySessionId.get(s.id) ?? [];

                return (
                  <div
                    key={s.id}
                    className="overflow-hidden rounded-md border border-[#27272A] bg-[#111114]"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedDate(expanded ? null : s.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#18181B]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#FAFAFA]">
                            {formatWibDateLabel(s.session_date_wib)}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              isDemo
                                ? "border-[#2962FF]/40 bg-[#2962FF]/10 text-[#60A5FA]"
                                : "border-[#27272A] bg-[#09090B] text-[#A1A1AA]"
                            }`}
                          >
                            {isDemo ? "DEMO USD" : s.account_mode}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                          <span>Rencana: {s.total_plans_generated}</span>
                          <span>
                            TP <strong className="text-[#00C087]">{s.count_tp}</strong>
                          </span>
                          <span>
                            SL+{" "}
                            <strong className="text-[#F0B90B]">{s.count_sl_plus}</strong>
                          </span>
                          <span>
                            SL <strong className="text-[#F6465D]">{s.count_sl}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right font-mono tabular-nums">
                          {isDemo ? (
                            <>
                              <div className="text-xs font-bold text-[#60A5FA]">
                                Data Latihan
                              </div>
                              <div className="text-[10px] text-[#71717A]">
                                Tidak masuk saldo asli
                              </div>
                            </>
                          ) : (
                            <>
                              <div
                                className={`text-sm font-bold ${
                                  Number(s.net_pnl_idr) >= 0
                                    ? "text-[#00C087]"
                                    : "text-[#F6465D]"
                                }`}
                              >
                                {formatNativeAmount(
                                  s.account_mode,
                                  {
                                    idr: Number(s.net_pnl_idr),
                                    usc: Number(s.net_pnl_usc),
                                  },
                                  true
                                )}
                              </div>
                              {s.account_mode === "USC" && (
                                <div className="text-[10px] text-[#71717A]">
                                  ≈ {formatIdr(Number(s.net_pnl_idr), true)}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                        {expanded ? (
                          <ChevronUp className="h-4 w-4 text-[#71717A]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#71717A]" />
                        )}
                      </div>
                    </button>

                    {expanded && (
                      <div className="border-t border-[#27272A] bg-[#09090B] px-4 py-2.5">
                        {dayPlans.length === 0 ? (
                          <div className="py-2 text-center text-xs text-[#71717A]">
                            Belum ada rencana tercatat pada hari ini.
                          </div>
                        ) : (
                          <div className="divide-y divide-[#27272A]">
                            {dayPlans.map((p) => {
                              const st = formatPlanStatusLabel(p.status);
                              const isClosed = !["PENDING", "EXECUTING"].includes(
                                p.status
                              );
                              const isEditing = editingPlanId === p.id;
                              return (
                                <div key={p.id} className="py-3 text-xs">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className="font-mono font-bold text-[#FAFAFA]">
                                          Rencana #{p.plan_number}
                                        </span>
                                        <span
                                          className={`font-mono text-[11px] font-bold ${
                                            p.action === "BUY"
                                              ? "text-[#00C087]"
                                              : "text-[#F6465D]"
                                          }`}
                                        >
                                          {p.action}
                                        </span>
                                        <span className="font-mono text-[11px] text-[#71717A]">
                                          {p.timeframe} · {Number(p.lot_size).toFixed(2)} lot
                                        </span>
                                      </div>
                                      <div className="mt-0.5 font-mono text-[11px] text-[#71717A] tabular-nums">
                                        Entry{" "}
                                        {Number(
                                          p.actual_mt5_entry ?? p.signal_entry
                                        ).toFixed(2)}{" "}
                                        · SL {Number(p.stop_loss).toFixed(2)} · TP{" "}
                                        {Number(p.take_profit).toFixed(2)} ·{" "}
                                        {formatWibDateTime(p.created_at_wib)}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <div className="text-right font-mono tabular-nums">
                                        <div className={`text-xs font-bold ${st.cls}`}>
                                          {st.label}
                                        </div>
                                        {!isDemo &&
                                          isClosed &&
                                          p.status !== "SKIPPED" && (
                                            <div className="text-[11px] text-[#A1A1AA]">
                                              {formatNativeAmount(
                                                s.account_mode,
                                                {
                                                  idr: Number(p.realized_pnl_idr ?? 0),
                                                  usc: Number(p.realized_pnl_usc ?? 0),
                                                },
                                                true
                                              )}
                                            </div>
                                          )}
                                      </div>

                                      {isClosed && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            isEditing
                                              ? setEditingPlanId(null)
                                              : openEditPlan(p)
                                          }
                                          aria-label={`Koreksi hasil rencana ${p.plan_number}`}
                                          title="Koreksi Hasil"
                                          className="rounded border border-[#27272A] p-1.5 text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA]"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        disabled={savingEdit}
                                        onClick={() => handleDeletePlan(s, p)}
                                        aria-label={`Hapus rencana ${p.plan_number}`}
                                        title="Hapus Rencana"
                                        className="rounded border border-[#27272A] p-1.5 text-[#71717A] hover:border-[#F6465D]/50 hover:text-[#F6465D]"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {isEditing && (
                                    <div className="mt-2.5 space-y-2.5 rounded-md border border-[#27272A] bg-[#111114] p-3">
                                      <div className="text-[11px] font-semibold text-[#FAFAFA]">
                                        Koreksi Hasil Rencana #{p.plan_number}
                                      </div>
                                      <div className="flex flex-wrap gap-1.5">
                                        {(
                                          [
                                            ["HIT_TP", "Hit TP"],
                                            ["HIT_SL_PLUS", "Hit SL+"],
                                            ["HIT_SL", "Hit SL"],
                                            ["CLOSED_MANUAL", "Tutup Manual"],
                                            ["SKIPPED", "Dilewati"],
                                          ] as const
                                        ).map(([stKey, lbl]) => (
                                          <button
                                            key={stKey}
                                            type="button"
                                            onClick={() => setEditStatus(stKey)}
                                            className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                                              editStatus === stKey
                                                ? "border-[#2962FF] bg-[#2962FF]/15 text-white"
                                                : "border-[#27272A] bg-[#09090B] text-[#A1A1AA]"
                                            }`}
                                          >
                                            {lbl}
                                          </button>
                                        ))}
                                      </div>
                                      <div className="grid grid-cols-2 gap-2">
                                        <label className="text-[10px] text-[#A1A1AA]">
                                          Entry Aktual MT5
                                          <input
                                            type="number"
                                            step="0.01"
                                            value={editEntryStr}
                                            onChange={(e) =>
                                              setEditEntryStr(e.target.value)
                                            }
                                            className="mt-1 h-8 w-full rounded border border-[#27272A] bg-[#09090B] px-2 font-mono text-xs text-[#FAFAFA]"
                                          />
                                        </label>
                                        {editStatus === "CLOSED_MANUAL" && (
                                          <label className="text-[10px] text-[#A1A1AA]">
                                            Harga Tutup
                                            <input
                                              type="number"
                                              step="0.01"
                                              value={editExitStr}
                                              onChange={(e) =>
                                                setEditExitStr(e.target.value)
                                              }
                                              className="mt-1 h-8 w-full rounded border border-[#27272A] bg-[#09090B] px-2 font-mono text-xs text-[#FAFAFA]"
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
                                          disabled={savingEdit}
                                          onClick={() => handleSaveEditPlan(s, p)}
                                          className="rounded bg-[#FAFAFA] px-3 py-1 text-[11px] font-bold text-[#09090B]"
                                        >
                                          {savingEdit ? "Menyimpan..." : "Simpan Koreksi"}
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
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
