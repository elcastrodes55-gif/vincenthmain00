"use client";

import {
  Activity,
  Award,
  Brain,
  Calendar,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import AppNavBar from "./AppNavBar";
import { createDefaultLearningState } from "@/lib/learningEngine";
import { loadLocalPlans, loadLocalSessions } from "@/lib/localFallbackStore";
import { formatIdr, formatUsc } from "@/lib/lotSizing";
import type {
  DailySessionRecord,
  LearningWeightsState,
  StoredTradePlan,
} from "@/lib/types";
import { formatWibDateLabel, formatWibDateTime } from "@/lib/wibTime";

const FEATURE_LABELS: { key: keyof LearningWeightsState["weights_json"]["logistic"]; label: string }[] = [
  { key: "htfAligned", label: "Searah Tren Besar (4H/1D)" },
  { key: "hasSweepOrFvg", label: "Liquidity Sweep / FVG" },
  { key: "adxStrength", label: "Kekuatan Tren (ADX)" },
  { key: "srClearance", label: "Ruang Bebas S/R" },
  { key: "sessionType", label: "Sesi Likuiditas (London/NY)" },
  { key: "rsiZone", label: "Zona Momentum RSI" },
  { key: "dxyAligned", label: "Korelasi Makro DXY" },
  { key: "setupType", label: "Tipe Pullback vs BOS" },
];

export default function HistoryLearningView() {
  const [sessions, setSessions] = useState<DailySessionRecord[]>([]);
  const [plans, setPlans] = useState<StoredTradePlan[]>([]);
  const [learning, setLearning] = useState<LearningWeightsState>(createDefaultLearningState());
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("supabase");
  const [loading, setLoading] = useState<boolean>(true);
  const [recalibrating, setRecalibrating] = useState<boolean>(false);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [histRes, learnRes] = await Promise.all([
        fetch("/api/history", { cache: "no-store" }),
        fetch("/api/learning", { cache: "no-store" }),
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

      if (learnRes.ok) {
        const lJson = (await learnRes.json()) as { state?: LearningWeightsState };
        if (lJson.state) setLearning(lJson.state);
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

  const handleRecalibrate = async () => {
    setRecalibrating(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/learning", { method: "POST" });
      if (res.status === 401) {
        setStatusMsg("Masukkan PIN pemilik di halaman Mulai Trading terlebih dahulu.");
        return;
      }
      const data = (await res.json()) as { state?: LearningWeightsState; error?: string };
      if (!res.ok || !data.state) throw new Error(data.error ?? "Gagal kalibrasi");
      setLearning(data.state);
      setStatusMsg(
        `Model berhasil dikalibrasi ulang (Versi v${data.state.version} · ${data.state.market_samples_count} sampel pasar).`
      );
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Gagal kalibrasi ulang");
    } finally {
      setRecalibrating(false);
    }
  };

  // Aggregate lifetime stats
  const totals = useMemo(() => {
    const totalDays = sessions.length;
    const totalPlans = sessions.reduce((s, d) => s + Number(d.total_plans_generated || 0), 0);
    const totalExec = sessions.reduce((s, d) => s + Number(d.total_executed || 0), 0);
    const totalTp = sessions.reduce((s, d) => s + Number(d.count_tp || 0), 0);
    const totalSlPlus = sessions.reduce((s, d) => s + Number(d.count_sl_plus || 0), 0);
    const totalSl = sessions.reduce((s, d) => s + Number(d.count_sl || 0), 0);
    const netIdr = sessions.reduce((s, d) => s + Number(d.net_pnl_idr || 0), 0);
    const netUsc = sessions.reduce((s, d) => s + Number(d.net_pnl_usc || 0), 0);
    const closedCount = totalTp + totalSlPlus + totalSl;
    const winRate =
      closedCount > 0 ? Math.round(((totalTp + totalSlPlus) / closedCount) * 1000) / 10 : 0;

    // Cumulative equity curve across WIB days (chronological)
    const chrono = [...sessions].reverse();
    let cum = 0;
    const equityPoints = chrono.map((d) => {
      cum += Number(d.net_pnl_idr || 0);
      return { date: d.session_date_wib, value: cum };
    });

    return {
      totalDays,
      totalPlans,
      totalExec,
      totalTp,
      totalSlPlus,
      totalSl,
      netIdr,
      netUsc,
      winRate,
      equityPoints,
    };
  }, [sessions]);

  const plansByDate = useMemo(() => {
    const map = new Map<string, StoredTradePlan[]>();
    for (const p of plans) {
      const list = map.get(p.session_date_wib) ?? [];
      list.push(p);
      map.set(p.session_date_wib, list);
    }
    return map;
  }, [plans]);

  // Build compact SVG polyline for accuracy trend
  const trendPolyline = useMemo(() => {
    const pts = learning.metrics_summary?.accuracyTrend ?? [];
    if (pts.length < 2) return null;
    const W = 320;
    const H = 76;
    const vals = pts.map((p) => p.winRate);
    const minV = Math.min(30, ...vals);
    const maxV = Math.max(85, ...vals);
    const span = Math.max(10, maxV - minV);
    return pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * W;
        const y = H - ((p.winRate - minV) / span) * (H - 14) - 7;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [learning.metrics_summary]);

  const logistic = learning.weights_json?.logistic;
  const metrics = learning.metrics_summary;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#0B0D10] pb-[76px] text-[#E6EAF0] md:pb-8">
      <AppNavBar />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-3 pt-4 sm:px-4">
        {/* Header Row */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#D4A853]">
              JURNAL WIB & SELF-LEARNING QUANT V4
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              Riwayat & Perkembangan Belajar Bot
            </h1>
          </div>
          <span className="rounded border border-[#1E242E] bg-[#101318] px-2.5 py-1 font-mono text-[11px] text-[#8F9AA9]">
            Penyimpanan: {storageMode === "supabase" ? "Supabase Cloud" : "Lokal"}
          </span>
        </div>

        {/* === SECTION 1: SELF-LEARNING PROGRESS DASHBOARD === */}
        <section
          data-testid="self-learning-dashboard"
          className="rounded-lg border border-[#1E242E] bg-[#101318] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E242E] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#D4A853]/40 bg-[#D4A853]/10 text-[#D4A853]">
                <Brain className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#E6EAF0]">
                  Mesin Self-Learning 2-Lapis (Online Logistic + Kalibrasi MT5)
                </h2>
                <p className="text-xs text-[#8F9AA9]">
                  Model v{learning.version} · Kalibrasi terakhir:{" "}
                  {formatWibDateTime(learning.last_calibrated_at_wib)}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={recalibrating}
              onClick={handleRecalibrate}
              data-testid="recalibrate-btn"
              className="flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#2A3342] bg-[#151A22] px-3.5 text-xs font-semibold text-[#E6EAF0] hover:border-[#D4A853]/60 hover:text-[#F5D08A] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${recalibrating ? "animate-spin" : ""}`} />
              <span>{recalibrating ? "Mengkalibrasi..." : "Kalibrasi Ulang"}</span>
            </button>
          </div>

          {statusMsg && (
            <div className="mt-3 rounded border border-[#D4A853]/40 bg-[#D4A853]/10 px-3 py-2 text-xs text-[#F5D08A]">
              {statusMsg}
            </div>
          )}

          {/* 4 Key Learning Metrics */}
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3.5">
              <div className="text-[10px] font-mono uppercase text-[#5C6777]">
                Sampel Pasar Dipelajari
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#E6EAF0] tabular-nums">
                {learning.market_samples_count}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8F9AA9]">
                Buffer rolling maks 2.000
              </div>
            </div>

            <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3.5">
              <div className="text-[10px] font-mono uppercase text-[#5C6777]">
                Eksekusi MT5 Pribadi
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#D4A853] tabular-nums">
                {learning.user_trades_count}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8F9AA9]">
                Avg slippage ${Number(metrics?.avgSlippageUsd ?? 0).toFixed(2)}
              </div>
            </div>

            <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3.5">
              <div className="text-[10px] font-mono uppercase text-[#5C6777]">
                Sesi & TF Terkuat
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-base font-bold text-[#34D399]">
                <Award className="h-4 w-4 shrink-0" />
                <span>{metrics?.bestSession ?? "LONDON"}</span>
                <span className="text-[#8F9AA9]">·</span>
                <span>{metrics?.bestTimeframe ?? "15m"}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-[#8F9AA9]">
                Bayesian shrinkage aktif
              </div>
            </div>

            <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-3.5">
              <div className="text-[10px] font-mono uppercase text-[#5C6777]">
                Win Rate Pasar / Pribadi
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-[#E6EAF0] tabular-nums">
                {metrics?.marketWinRatePct?.toFixed(1) ?? "0.0"}%{" "}
                <span className="text-xs font-normal text-[#5C6777]">/</span>{" "}
                <span className="text-[#34D399]">
                  {learning.user_trades_count > 0
                    ? `${metrics?.personalWinRatePct?.toFixed(1)}%`
                    : "—"}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[#8F9AA9]">
                Brier score: {metrics?.brierScore?.toFixed(3) ?? "0.250"}
              </div>
            </div>
          </div>

          {/* Accuracy Trend + Feature Weights */}
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#CBD5E1]">Tren Akurasi Walk-Forward</span>
                <span className="font-mono text-[10px] text-[#5C6777]">Rolling 20 sampel</span>
              </div>
              {trendPolyline ? (
                <svg
                  viewBox="0 0 320 76"
                  className="mt-3 h-20 w-full overflow-visible"
                  role="img"
                  aria-label="Grafik tren akurasi bot"
                >
                  <line
                    x1="0"
                    y1="45"
                    x2="320"
                    y2="45"
                    stroke="#1E242E"
                    strokeDasharray="3 3"
                  />
                  <polyline
                    fill="none"
                    stroke="#D4A853"
                    strokeWidth="2"
                    points={trendPolyline}
                  />
                </svg>
              ) : (
                <div className="mt-4 text-xs text-[#5C6777]">
                  Klik &ldquo;Kalibrasi Ulang&rdquo; untuk memuat kurva akurasi dari sampel pasar terbaru.
                </div>
              )}
            </div>

            <div className="rounded-md border border-[#1E242E] bg-[#0B0D10] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#CBD5E1]">Bobot Fitur Aktif (L2 Regularized)</span>
                <span className="font-mono text-[10px] text-[#5C6777]">Otomatis adaptif</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {FEATURE_LABELS.map(({ key, label }) => {
                  const val = logistic ? Number(logistic[key] ?? 0) : 0;
                  const pct = Math.min(100, Math.max(8, ((val + 0.8) / 1.8) * 100));
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate text-[#8F9AA9]">{label}</span>
                        <span className="font-mono text-[#E6EAF0] tabular-nums">
                          {val >= 0 ? "+" : ""}
                          {val.toFixed(2)}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#1E242E]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: val >= 0 ? "#10B981" : "#EF4444",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* === SECTION 2: CAPITAL GROWTH & LIFETIME TOTALS === */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-[#1E242E] bg-[#101318] p-4">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#5C6777]">
              <TrendingUp className="h-3.5 w-3.5 text-[#D4A853]" />
              <span>Akumulasi PnL</span>
            </div>
            <div
              className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
                totals.netIdr >= 0 ? "text-[#34D399]" : "text-[#F87171]"
              }`}
            >
              {formatIdr(totals.netIdr, true)}
            </div>
            <div className="font-mono text-xs text-[#8F9AA9] tabular-nums">
              {formatUsc(totals.netUsc, true)}
            </div>
          </div>

          <div className="rounded-lg border border-[#1E242E] bg-[#101318] p-4">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#5C6777]">
              <Calendar className="h-3.5 w-3.5 text-[#D4A853]" />
              <span>Hari Trading WIB</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#E6EAF0] tabular-nums">
              {totals.totalDays} hari
            </div>
            <div className="text-xs text-[#8F9AA9]">
              Total {totals.totalPlans} rencana dibuat
            </div>
          </div>

          <div className="rounded-lg border border-[#1E242E] bg-[#101318] p-4">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#5C6777]">
              <Activity className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Win + SL+ Rate</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#34D399] tabular-nums">
              {totals.winRate.toFixed(1)}%
            </div>
            <div className="text-xs text-[#8F9AA9]">
              {totals.totalExec} eksekusi MT5
            </div>
          </div>

          <div className="rounded-lg border border-[#1E242E] bg-[#101318] p-4">
            <div className="text-[10px] font-mono uppercase text-[#5C6777]">
              Distribusi Hasil
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono text-base font-bold tabular-nums">
              <span className="text-[#34D399]">{totals.totalTp} TP</span>
              <span className="text-[#D4A853]">{totals.totalSlPlus} SL+</span>
              <span className="text-[#F87171]">{totals.totalSl} SL</span>
            </div>
            <div className="text-xs text-[#8F9AA9]">Semua hari tercatat</div>
          </div>
        </section>

        {/* === SECTION 3: DAILY WIB RECAP LIST (Expandable) === */}
        <section
          data-testid="daily-history-list"
          className="rounded-lg border border-[#1E242E] bg-[#101318]"
        >
          <div className="border-b border-[#1E242E] px-4 py-3.5">
            <h2 className="text-sm font-semibold text-[#E6EAF0]">
              Rekap Harian per Tanggal WIB
            </h2>
            <p className="mt-0.5 text-xs text-[#8F9AA9]">
              Ketuk setiap tanggal untuk melihat rincian Rencana #1, #2, #3... di hari tersebut.
            </p>
          </div>

          {loading ? (
            <div className="space-y-2 p-4">
              <div className="h-16 animate-pulse rounded bg-[#151A22]" />
              <div className="h-16 animate-pulse rounded bg-[#151A22]" />
            </div>
          ) : sessions.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[#8F9AA9]">
              Belum ada sesi trading yang tercatat. Mulai sesi pertamamu di menu{" "}
              <strong className="text-[#E6EAF0]">Mulai Trading</strong>.
            </div>
          ) : (
            <div className="divide-y divide-[#1E242E]">
              {sessions.map((day) => {
                const isOpen = expandedDate === day.session_date_wib;
                const dayPlans = plansByDate.get(day.session_date_wib) ?? [];
                const statusBadge =
                  day.status === "LOCKED_TARGET"
                    ? { text: "TARGET TERCAPAI", cls: "bg-[#10B981]/15 text-[#34D399]" }
                    : day.status === "LOCKED_LOSS"
                      ? { text: "BATAS RUGI", cls: "bg-[#EF4444]/15 text-[#FCA5A5]" }
                      : day.status === "ACTIVE"
                        ? { text: "AKTIF", cls: "bg-[#D4A853]/15 text-[#F5D08A]" }
                        : { text: "SELESAI", cls: "bg-[#19202B] text-[#8F9AA9]" };

                return (
                  <div key={day.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDate(isOpen ? null : day.session_date_wib)
                      }
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#151A22]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#E6EAF0]">
                            {formatWibDateLabel(day.session_date_wib)}
                          </span>
                          <span
                            className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-semibold ${statusBadge.cls}`}
                          >
                            {statusBadge.text}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs text-[#8F9AA9] tabular-nums">
                          <span>{day.total_plans_generated} rencana</span>
                          <span>· {day.total_executed} masuk</span>
                          <span>· {day.total_skipped} skip</span>
                          <span>
                            · TP {day.count_tp} / SL+ {day.count_sl_plus} / SL {day.count_sl}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right font-mono tabular-nums">
                          <div
                            className={`text-sm font-bold ${
                              Number(day.net_pnl_idr) >= 0
                                ? "text-[#34D399]"
                                : "text-[#F87171]"
                            }`}
                          >
                            {formatIdr(Number(day.net_pnl_idr), true)}
                          </div>
                          <div className="text-[11px] text-[#8F9AA9]">
                            {formatUsc(Number(day.net_pnl_usc), true)}
                          </div>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 text-[#8F9AA9]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#8F9AA9]" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-[#1E242E] bg-[#0B0D10] px-4 py-3">
                        {dayPlans.length === 0 ? (
                          <div className="text-xs text-[#5C6777]">
                            Belum ada rencana yang dibuat pada tanggal ini.
                          </div>
                        ) : (
                          <div className="divide-y divide-[#1E242E]">
                            {dayPlans.map((p) => (
                              <div
                                key={p.id}
                                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                              >
                                <div>
                                  <div className="flex items-center gap-2 font-mono">
                                    <span className="font-bold text-[#D4A853]">
                                      Rencana #{p.plan_number}
                                    </span>
                                    <span
                                      className={
                                        p.action === "BUY"
                                          ? "font-bold text-[#34D399]"
                                          : "font-bold text-[#F87171]"
                                      }
                                    >
                                      {p.action}
                                    </span>
                                    <span className="text-[#8F9AA9]">
                                      {p.timeframe} · {Number(p.lot_size).toFixed(2)} lot · Grade {p.grade}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 font-mono text-[11px] text-[#5C6777] tabular-nums">
                                    Entry {Number(p.actual_mt5_entry ?? p.signal_entry).toFixed(2)} · SL{" "}
                                    {Number(p.stop_loss).toFixed(2)} · TP {Number(p.take_profit).toFixed(2)} ·{" "}
                                    {formatWibDateTime(p.created_at_wib)}
                                  </div>
                                </div>
                                <div className="text-right font-mono tabular-nums">
                                  <span className="rounded bg-[#151A22] px-2 py-0.5 text-[10px] font-semibold text-[#CBD5E1]">
                                    {p.status.replace("_", " ")}
                                  </span>
                                  {p.realized_pnl_idr !== null && p.status !== "SKIPPED" && (
                                    <div
                                      className={`mt-1 text-xs font-bold ${
                                        Number(p.realized_pnl_idr) >= 0
                                          ? "text-[#34D399]"
                                          : "text-[#F87171]"
                                      }`}
                                    >
                                      {formatIdr(Number(p.realized_pnl_idr), true)} (
                                      {formatUsc(Number(p.realized_pnl_usc ?? 0), true)})
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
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
