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
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import AppNavBar from "./AppNavBar";
import { loadLocalPlans, loadLocalSessions } from "@/lib/localFallbackStore";
import { formatIdr, formatNativeAmount, formatUsc } from "@/lib/lotSizing";
import type {
  DailySessionRecord,
  LiveQuote,
  PersonalBucketStat,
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
      cls: "border-[#10B981]/30 bg-[#10B981]/10 text-[#34D399]",
    };
  }
  if (status === "LOCKED_LOSS") {
    return {
      label: "Batas Rugi",
      cls: "border-[#EF4444]/30 bg-[#EF4444]/10 text-[#F87171]",
    };
  }
  if (status === "PAUSED" || status === "CLOSED_MANUAL") {
    return {
      label: "Dijeda",
      cls: "border-[#2A3342] bg-[#151A22] text-[#94A3B8]",
    };
  }
  return {
    label: "Aktif",
    cls: "border-[#D4A853]/30 bg-[#D4A853]/10 text-[#F5D08A]",
  };
}

function formatPlanStatusLabel(status: StoredTradePlan["status"]): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "HIT_TP":
      return { label: "Hit TP", cls: "text-[#34D399]" };
    case "HIT_SL_PLUS":
      return { label: "Hit SL+", cls: "text-[#D4A853]" };
    case "HIT_SL":
      return { label: "Hit SL", cls: "text-[#F87171]" };
    case "CLOSED_MANUAL":
      return { label: "Tutup Manual", cls: "text-[#CBD5E1]" };
    case "SKIPPED":
      return { label: "Dilewati", cls: "text-[#64748B]" };
    case "EXECUTING":
      return { label: "Sedang Jalan", cls: "text-[#D4A853]" };
    default:
      return { label: "Menunggu", cls: "text-[#8F9AA9]" };
  }
}

export default function HistoryLearningView() {
  const [sessions, setSessions] = useState<DailySessionRecord[]>([]);
  const [plans, setPlans] = useState<StoredTradePlan[]>([]);
  const [perf, setPerf] = useState<PerformanceSummary | null>(null);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"ALL" | "REAL" | "DEMO">("ALL");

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

      if (histJson.storageMode === "supabase") {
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
      setSessions(loadLocalSessions());
      setPlans(loadLocalPlans());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Separate Real-Money sessions (USC / IDR) strictly from Demo USD sessions
  const { realStats, demoStats } = useMemo(() => {
    const realSessions = sessions.filter((s) => s.account_mode !== "DEMO_USD");
    const demoSessions = sessions.filter((s) => s.account_mode === "DEMO_USD");

    const summarize = (list: DailySessionRecord[]) => {
      const days = list.length;
      const totalPlans = list.reduce((s, d) => s + Number(d.total_plans_generated || 0), 0);
      const totalTp = list.reduce((s, d) => s + Number(d.count_tp || 0), 0);
      const totalSlPlus = list.reduce((s, d) => s + Number(d.count_sl_plus || 0), 0);
      const totalSl = list.reduce((s, d) => s + Number(d.count_sl || 0), 0);
      const closed = totalTp + totalSlPlus + totalSl;
      const winRate = closed > 0 ? Math.round(((totalTp + totalSlPlus) / closed) * 100) : null;
      const netIdr = list.reduce((s, d) => s + Number(d.net_pnl_idr || 0), 0);
      const netUsc = list.reduce((s, d) => s + Number(d.net_pnl_usc || 0), 0);
      return { days, totalPlans, totalTp, totalSlPlus, totalSl, closed, winRate, netIdr, netUsc };
    };

    return {
      realStats: summarize(realSessions),
      demoStats: summarize(demoSessions),
    };
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    if (filterMode === "REAL") return sessions.filter((s) => s.account_mode !== "DEMO_USD");
    if (filterMode === "DEMO") return sessions.filter((s) => s.account_mode === "DEMO_USD");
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

  // Clean SVG sparkline for accuracy trend
  const trendSvg = useMemo(() => {
    const pts = perf?.accuracyTrend ?? [];
    if (pts.length < 2) return null;
    const W = 400;
    const H = 64;
    const minV = Math.max(0, Math.min(...pts.map((p) => p.winRate)) - 8);
    const maxV = Math.min(100, Math.max(...pts.map((p) => p.winRate)) + 8);
    const span = Math.max(10, maxV - minV);
    const points = pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * W;
        const y = H - ((p.winRate - minV) / span) * (H - 12) - 6;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    const latest = pts[pts.length - 1]?.winRate ?? 0;
    const first = pts[0]?.winRate ?? 0;
    return { points, latest, rising: latest >= first };
  }, [perf]);

  const combinedClosed = realStats.closed + demoStats.closed;
  const combinedWinRate =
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

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#090B0E] pb-20 text-[#E6EAF0] md:pb-10">
      <AppNavBar
        livePrice={livePrice}
        streamLive={livePrice !== null}
        rightSlot={
          <Link
            href="/trade"
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#D4A853] px-3 py-1.5 text-xs font-semibold text-[#090B0E] transition-colors hover:bg-[#E5BA64]"
          >
            <span>Trading</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-3 pt-6 sm:px-5">
        {/* Page Heading */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl">
              Riwayat & Performa
            </h1>
            <p className="mt-1 text-xs text-[#8F9AA9]">
              Rekap hasil trading harian (WIB) dan ringkasan akurasi.
            </p>
          </div>
        </div>

        {/* === 1. REAL-MONEY SUMMARY CARDS (Strictly excludes Demo USD!) === */}
        <section aria-label="Ringkasan akun asli" data-testid="real-money-summary">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-medium text-[#94A3B8]">
              Akumulasi Akun Asli (USC & IDR)
            </span>
            {demoStats.days > 0 && (
              <span className="text-[11px] text-[#64748B]">
                Akun Demo tidak digabungkan ke nominal ini
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#1C222C] bg-[#101318] p-4">
              <div className="text-[11px] text-[#64748B]">Hasil Bersih Asli</div>
              <div
                className={`mt-1.5 font-mono text-lg font-bold tabular-nums sm:text-xl ${
                  realStats.netIdr >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                }`}
              >
                {formatIdr(realStats.netIdr, true)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                {formatUsc(realStats.netUsc, true)}
              </div>
            </div>

            <div className="rounded-xl border border-[#1C222C] bg-[#101318] p-4">
              <div className="text-[11px] text-[#64748B]">Win Rate</div>
              <div className="mt-1.5 font-mono text-lg font-bold text-[#F8FAFC] tabular-nums sm:text-xl">
                {combinedWinRate !== null
                  ? `${combinedWinRate}%`
                  : perf && perf.marketWinRatePct > 0
                    ? `${perf.marketWinRatePct.toFixed(0)}%`
                    : "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#64748B]">
                {combinedClosed > 0
                  ? `${combinedClosed} posisi selesai`
                  : "Referensi historis"}
              </div>
            </div>

            <div className="rounded-xl border border-[#1C222C] bg-[#101318] p-4">
              <div className="text-[11px] text-[#64748B]">Sesi Terbaik</div>
              <div className="mt-1.5 text-lg font-semibold text-[#E7C374] sm:text-xl">
                {perf?.bestSession
                  ? (SESSION_NAME_ID[perf.bestSession] ?? perf.bestSession)
                  : "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#64748B]">
                Akurasi tertinggi
              </div>
            </div>

            <div className="rounded-xl border border-[#1C222C] bg-[#101318] p-4">
              <div className="text-[11px] text-[#64748B]">Timeframe Terbaik</div>
              <div className="mt-1.5 font-mono text-lg font-semibold text-[#F8FAFC] sm:text-xl">
                {perf?.bestTimeframe ?? "—"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#64748B]">
                Paling konsisten
              </div>
            </div>
          </div>
        </section>

        {/* === 2. SEPARATE DEMO USD PRACTICE SUMMARY (Only shown when Demo sessions exist) === */}
        {demoStats.days > 0 && (
          <section
            data-testid="demo-performance-card"
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-sky-500/20 bg-sky-500/[0.04] px-4 py-3.5"
          >
            <div className="flex items-center gap-3">
              <span className="rounded-md border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                DEMO USD
              </span>
              <div>
                <div className="text-xs font-medium text-[#E6EAF0]">
                  Ringkasan Latihan Demo ({demoStats.days} hari · {demoStats.totalPlans} rencana)
                </div>
                <div className="text-[11px] text-[#8F9AA9]">
                  Hanya mencatat performa eksekusi — nominal uang tidak masuk ke akumulasi saldo asli.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
              <span>
                Win Rate{" "}
                <strong className="text-[#F8FAFC]">
                  {demoStats.winRate !== null ? `${demoStats.winRate}%` : "—"}
                </strong>
              </span>
              <span>
                TP <strong className="text-[#34D399]">{demoStats.totalTp}</strong>
              </span>
              <span>
                SL+ <strong className="text-[#D4A853]">{demoStats.totalSlPlus}</strong>
              </span>
              <span>
                SL <strong className="text-[#F87171]">{demoStats.totalSl}</strong>
              </span>
            </div>
          </section>
        )}

        {/* === 3. CLEAN TRADER INSIGHTS (Accuracy Trend + Session / Timeframe Breakdown) === */}
        <section
          aria-label="Perkembangan akurasi"
          data-testid="performance-insights"
          className="rounded-2xl border border-[#1C222C] bg-[#101318] p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#D4A853]" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Perkembangan Akurasi
              </h2>
            </div>
            {trendSvg && (
              <span className="font-mono text-xs font-semibold text-[#34D399] tabular-nums">
                Terkini {trendSvg.latest.toFixed(0)}%
              </span>
            )}
          </div>

          {trendSvg ? (
            <div className="mt-4 rounded-xl border border-[#1E242E] bg-[#090B0E] p-3.5">
              <svg viewBox="0 0 400 64" className="h-16 w-full overflow-visible">
                <polyline
                  fill="none"
                  stroke={trendSvg.rising ? "#10B981" : "#D4A853"}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={trendSvg.points}
                />
              </svg>
            </div>
          ) : (
            <p className="mt-3 text-xs text-[#64748B]">
              Grafik perkembangan akurasi akan muncul otomatis setelah beberapa transaksi selesai dicatat.
            </p>
          )}

          {/* Session & Timeframe Breakdown (only shown when user has personal trades) */}
          {perf &&
            (Object.keys(perf.bySession).length > 0 ||
              Object.keys(perf.byTimeframe).length > 0) && (
              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#1C222C] pt-4 sm:grid-cols-2">
                {Object.keys(perf.bySession).length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#8F9AA9]">
                      <Clock className="h-3.5 w-3.5 text-[#64748B]" />
                      <span>Performa per Sesi</span>
                    </div>
                    <div className="space-y-1.5">
                      {Object.entries(perf.bySession).map(([sessKey, stat]) => {
                        const wr =
                          stat.total > 0 ? Math.round((stat.wins / stat.total) * 100) : 0;
                        return (
                          <div
                            key={sessKey}
                            className="flex items-center justify-between rounded-lg border border-[#1E242E] bg-[#090B0E] px-3 py-2 text-xs"
                          >
                            <span className="text-[#CBD5E1]">
                              {SESSION_NAME_ID[sessKey] ?? sessKey}
                            </span>
                            <span className="font-mono tabular-nums">
                              <strong className={wr >= 50 ? "text-[#34D399]" : "text-[#F87171]"}>
                                {wr}%
                              </strong>
                              <span className="ml-2 text-[#64748B]">({stat.total})</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {Object.keys(perf.byTimeframe).length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#8F9AA9]">
                      <Layers className="h-3.5 w-3.5 text-[#64748B]" />
                      <span>Performa per Timeframe</span>
                    </div>
                    <div className="space-y-1.5">
                      {Object.entries(perf.byTimeframe).map(([tfKey, stat]) => {
                        const wr =
                          stat.total > 0 ? Math.round((stat.wins / stat.total) * 100) : 0;
                        return (
                          <div
                            key={tfKey}
                            className="flex items-center justify-between rounded-lg border border-[#1E242E] bg-[#090B0E] px-3 py-2 text-xs"
                          >
                            <span className="font-mono font-medium text-[#D4A853]">{tfKey}</span>
                            <span className="font-mono tabular-nums">
                              <strong className={wr >= 50 ? "text-[#34D399]" : "text-[#F87171]"}>
                                {wr}%
                              </strong>
                              <span className="ml-2 text-[#64748B]">({stat.total})</span>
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

        {/* === 4. DAILY WIB RECAP LIST === */}
        <section aria-label="Rekap harian WIB" data-testid="daily-history-list">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#D4A853]" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Rekap Harian (WIB)</h2>
            </div>

            {sessions.length > 0 && (
              <div className="flex items-center gap-1 rounded-lg border border-[#1E242E] bg-[#101318] p-0.5 text-[11px]">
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
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      filterMode === val
                        ? "bg-[#1A212D] text-[#F5D08A]"
                        : "text-[#8F9AA9] hover:text-[#E6EAF0]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="rounded-2xl border border-[#1C222C] bg-[#101318] p-8 text-center text-xs text-[#64748B]">
              Memuat riwayat trading...
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="rounded-2xl border border-[#1C222C] bg-[#101318] p-10 text-center">
              <Award className="mx-auto h-7 w-7 text-[#5C6777]" />
              <h3 className="mt-3 text-sm font-semibold text-[#E6EAF0]">
                Belum ada riwayat trading
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-[#8F9AA9]">
                Mulai sesi harian di menu Trading untuk mencatat rencana dan hasil eksekusi MT5 Anda secara otomatis.
              </p>
              <Link
                href="/trade"
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#D4A853] px-4 text-xs font-semibold text-[#090B0E] transition-colors hover:bg-[#E5BA64]"
              >
                <span>Buka Menu Trading</span>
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
                    className="overflow-hidden rounded-xl border border-[#1C222C] bg-[#101318]"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedDate(expanded ? null : s.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#141922]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#F8FAFC]">
                            {formatWibDateLabel(s.session_date_wib)}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              isDemo
                                ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                                : "border-[#232B38] bg-[#090B0E] text-[#8F9AA9]"
                            }`}
                          >
                            {isDemo ? "DEMO USD" : s.account_mode}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#8F9AA9] tabular-nums">
                          <span>Rencana: {s.total_plans_generated}</span>
                          <span>
                            TP <strong className="text-[#34D399]">{s.count_tp}</strong>
                          </span>
                          <span>
                            SL+ <strong className="text-[#D4A853]">{s.count_sl_plus}</strong>
                          </span>
                          <span>
                            SL <strong className="text-[#F87171]">{s.count_sl}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right font-mono tabular-nums">
                          {isDemo ? (
                            <>
                              <div className="text-xs font-semibold text-sky-300">
                                Data Latihan
                              </div>
                              <div className="text-[10px] text-[#64748B]">
                                Tidak masuk saldo asli
                              </div>
                            </>
                          ) : (
                            <>
                              <div
                                className={`text-sm font-bold ${
                                  Number(s.net_pnl_idr) >= 0
                                    ? "text-[#34D399]"
                                    : "text-[#F87171]"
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
                                <div className="text-[10px] text-[#64748B]">
                                  ≈ {formatIdr(Number(s.net_pnl_idr), true)}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                        {expanded ? (
                          <ChevronUp className="h-4 w-4 text-[#64748B]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#64748B]" />
                        )}
                      </div>
                    </button>

                    {expanded && (
                      <div className="border-t border-[#1C222C] bg-[#090B0E] px-4 py-3">
                        {dayPlans.length === 0 ? (
                          <div className="py-2 text-center text-xs text-[#64748B]">
                            Belum ada rencana tercatat pada hari ini.
                          </div>
                        ) : (
                          <div className="divide-y divide-[#1C222C]/70">
                            {dayPlans.map((p) => {
                              const st = formatPlanStatusLabel(p.status);
                              return (
                                <div
                                  key={p.id}
                                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                                >
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono font-semibold text-[#F8FAFC]">
                                        Rencana #{p.plan_number}
                                      </span>
                                      <span
                                        className={`font-mono text-[11px] font-bold ${
                                          p.action === "BUY"
                                            ? "text-[#10B981]"
                                            : "text-[#EF4444]"
                                        }`}
                                      >
                                        {p.action}
                                      </span>
                                      <span className="font-mono text-[11px] text-[#64748B]">
                                        {p.timeframe} · {Number(p.lot_size).toFixed(2)} lot
                                      </span>
                                    </div>
                                    <div className="mt-0.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                                      Entry {Number(p.actual_mt5_entry ?? p.signal_entry).toFixed(2)} · SL{" "}
                                      {Number(p.stop_loss).toFixed(2)} · TP{" "}
                                      {Number(p.take_profit).toFixed(2)} ·{" "}
                                      {formatWibDateTime(p.created_at_wib)}
                                    </div>
                                  </div>

                                  <div className="text-right font-mono tabular-nums">
                                    <div className={`text-xs font-semibold ${st.cls}`}>
                                      {st.label}
                                    </div>
                                    {!isDemo &&
                                      p.status !== "SKIPPED" &&
                                      p.status !== "PENDING" &&
                                      p.status !== "EXECUTING" && (
                                        <div className="text-[11px] text-[#8F9AA9]">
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
