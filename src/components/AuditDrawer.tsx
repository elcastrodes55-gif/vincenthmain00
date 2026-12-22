"use client";

import { X } from "lucide-react";
import {
  SR_ZONE_EMPIRICAL_AUDIT,
  WALK_FORWARD_BENCHMARKS,
} from "@/lib/researchBenchmarks";
import type { AnalysisResult } from "@/lib/types";

interface AuditDrawerProps {
  open: boolean;
  onClose: () => void;
  analysis: AnalysisResult | null;
}

function formatDateShort(unixSec: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(new Date(unixSec * 1000));
}

export default function AuditDrawer({
  open,
  onClose,
  analysis,
}: AuditDrawerProps) {
  if (!open) return null;

  const bt = analysis?.backtest;
  const curve = bt?.equityCurve ?? [];

  let svgPoints = "";
  let zeroY = 50;
  if (curve.length >= 2) {
    const vals = [0, ...curve.map((c) => c.r)];
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(0.5, maxV - minV);
    const W = 520;
    const H = 96;
    zeroY = H - ((0 - minV) / span) * (H - 16) - 8;
    svgPoints = vals
      .map((v, idx) => {
        const x = (idx / (vals.length - 1)) * W;
        const y = H - ((v - minV) / span) * (H - 16) - 8;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Statistik Performa Historis"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#1C222C] bg-[#0B0D10]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1C222C] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              Statistik Performa XAU/USD
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Rekam jejak sinyal historis termasuk biaya spread
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel statistik"
            className="rounded-lg border border-[#1E242E] p-1.5 text-[#8F9AA9] transition-colors hover:border-[#2A3342] hover:text-[#E6EAF0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. Active Chart Timeframe Performance */}
          {bt && analysis && (
            <section className="rounded-xl border border-[#1E242E] bg-[#101318] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  Timeframe Aktif ({analysis.timeframe})
                </span>
                <span className="font-mono text-[11px] text-[#64748B]">
                  Spread ${bt.spreadAssumedUsd.toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums sm:grid-cols-6">
                {[
                  ["Sinyal", String(bt.totalTrades), "text-[#E6EAF0]"],
                  ["Win Rate", `${bt.winRate}%`, bt.winRate >= 50 ? "text-[#10B981]" : "text-[#CBD5E1]"],
                  ["Hit TP1", `${bt.tp1HitRate}%`, "text-[#CBD5E1]"],
                  ["PF", bt.profitFactor.toFixed(2), bt.profitFactor >= 1.2 ? "text-[#10B981]" : "text-[#E7C374]"],
                  ["Hasil", `${bt.totalR >= 0 ? "+" : ""}${bt.totalR.toFixed(1)}R`, bt.totalR >= 0 ? "text-[#10B981]" : "text-[#EF4444]"],
                  ["Max DD", `-${bt.maxDrawdownR.toFixed(1)}R`, "text-[#F87171]"],
                ].map(([label, val, cls]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-[#1E242E] bg-[#090B0E] p-2"
                  >
                    <div className="font-sans text-[10px] text-[#64748B]">{label}</div>
                    <div className={`mt-0.5 text-xs font-semibold ${cls}`}>
                      {val}
                    </div>
                  </div>
                ))}
              </div>

              {svgPoints && (
                <div className="mt-3 rounded-lg border border-[#1E242E] bg-[#090B0E] p-3">
                  <div className="mb-1.5 text-[11px] text-[#64748B]">
                    Kurva Pertumbuhan (R)
                  </div>
                  <svg viewBox="0 0 520 96" className="h-24 w-full overflow-visible">
                    <line
                      x1="0"
                      y1={zeroY}
                      x2="520"
                      y2={zeroY}
                      stroke="#2A3342"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <polyline
                      fill="none"
                      stroke={bt.totalR >= 0 ? "#10B981" : "#EF4444"}
                      strokeWidth="1.75"
                      points={svgPoints}
                    />
                  </svg>
                </div>
              )}

              {bt.recentTrades.length > 0 && (
                <div className="mt-3 overflow-x-auto rounded-lg border border-[#1E242E] bg-[#090B0E]">
                  <table className="w-full text-left font-mono text-[11px] tabular-nums">
                    <thead className="border-b border-[#1E242E] font-sans text-[10px] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2">Waktu (WIB)</th>
                        <th className="px-2 py-2">Arah</th>
                        <th className="px-2 py-2">Entry</th>
                        <th className="px-2 py-2">SL</th>
                        <th className="px-2 py-2">TP</th>
                        <th className="px-3 py-2 text-right">Hasil</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bt.recentTrades.slice(0, 8).map((t) => (
                        <tr
                          key={t.id}
                          className="border-b border-[#1E242E]/60 last:border-b-0"
                        >
                          <td className="px-3 py-2 text-[#8F9AA9]">
                            {formatDateShort(t.time)}
                          </td>
                          <td className="px-2 py-2">
                            <span
                              className={
                                t.action === "BUY"
                                  ? "font-semibold text-[#10B981]"
                                  : "font-semibold text-[#EF4444]"
                              }
                            >
                              {t.action}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-[#E6EAF0]">{t.entry.toFixed(2)}</td>
                          <td className="px-2 py-2 text-[#F87171]">{t.stopLoss.toFixed(2)}</td>
                          <td className="px-2 py-2 text-[#34D399]">{t.tp2.toFixed(2)}</td>
                          <td
                            className={`px-3 py-2 text-right font-semibold ${
                              t.outcome === "OPEN"
                                ? "text-[#D4A853]"
                                : (t.realizedR ?? 0) >= 0
                                  ? "text-[#10B981]"
                                  : "text-[#EF4444]"
                            }`}
                          >
                            {t.outcome === "OPEN"
                              ? "Aktif"
                              : `${(t.realizedR ?? 0) >= 0 ? "+" : ""}${(t.realizedR ?? 0).toFixed(2)}R`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 2. Multi-Year Benchmark */}
          <section className="rounded-xl border border-[#1E242E] bg-[#101318] p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-[#CBD5E1]">
                Uji Historis Multi-Tahun
              </span>
              <span className="font-mono text-xs font-semibold text-[#10B981]">
                +36.58R
              </span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-[#1E242E] bg-[#090B0E]">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#1E242E] font-sans text-[10px] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Periode</th>
                    <th className="px-2 py-2">TF</th>
                    <th className="px-2 py-2">Trade</th>
                    <th className="px-2 py-2">WR</th>
                    <th className="px-2 py-2">PF</th>
                    <th className="px-3 py-2 text-right">Net R</th>
                  </tr>
                </thead>
                <tbody>
                  {WALK_FORWARD_BENCHMARKS.map((row) => (
                    <tr
                      key={`${row.dataset}-${row.timeframe}`}
                      className="border-b border-[#1E242E]/60 last:border-b-0"
                    >
                      <td className="px-3 py-2 text-[#CBD5E1]">{row.dataset}</td>
                      <td className="px-2 py-2 text-[#D4A853]">{row.timeframe}</td>
                      <td className="px-2 py-2 text-[#8F9AA9]">{row.trades}</td>
                      <td className="px-2 py-2 text-[#E6EAF0]">{row.winRate.toFixed(1)}%</td>
                      <td className="px-2 py-2 text-[#10B981]">{row.profitFactor.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-[#10B981]">
                        +{row.totalR.toFixed(2)}R
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. S/R Zone Reliability */}
          <section className="rounded-xl border border-[#1E242E] bg-[#101318] p-4">
            <div className="mb-2 text-xs font-medium text-[#CBD5E1]">
              Akurasi Area Support & Resistance
            </div>
            <div className="overflow-x-auto rounded-lg border border-[#1E242E] bg-[#090B0E]">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#1E242E] font-sans text-[10px] text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Periode</th>
                    <th className="px-2 py-2">Sentuhan</th>
                    <th className="px-2 py-2">Pantulan</th>
                    <th className="px-3 py-2 text-right">Keunggulan</th>
                  </tr>
                </thead>
                <tbody>
                  {SR_ZONE_EMPIRICAL_AUDIT.map((r) => (
                    <tr
                      key={r.dataset}
                      className="border-b border-[#1E242E]/60 last:border-b-0"
                    >
                      <td className="px-3 py-2 text-[#CBD5E1]">{r.dataset}</td>
                      <td className="px-2 py-2 text-[#8F9AA9]">
                        {r.touchesAudited.toLocaleString("id-ID")}
                      </td>
                      <td className="px-2 py-2 text-[#E6EAF0]">{r.bounceRate.toFixed(1)}%</td>
                      <td className="px-3 py-2 text-right font-semibold text-[#10B981]">
                        +{r.edgePct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="text-[11px] leading-relaxed text-[#64748B]">
            Performa historis bukan jaminan hasil di masa depan. Selalu terapkan manajemen risiko yang disiplin pada setiap posisi.
          </p>
        </div>
      </div>
    </div>
  );
}
