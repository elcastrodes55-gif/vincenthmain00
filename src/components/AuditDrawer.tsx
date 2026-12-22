"use client";

import { CheckCircle2, X } from "lucide-react";
import {
  SR_ZONE_EMPIRICAL_AUDIT,
  WALK_FORWARD_BENCHMARKS,
} from "@/lib/researchBenchmarks";
import type { AnalysisResult, LiveQuote } from "@/lib/types";

interface AuditDrawerProps {
  open: boolean;
  onClose: () => void;
  analysis: AnalysisResult | null;
  quote: LiveQuote | null;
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
  quote,
}: AuditDrawerProps) {
  if (!open) return null;

  const bt = analysis?.backtest;
  const curve = bt?.equityCurve ?? [];

  // Build crisp SVG polyline path for live timeframe equity curve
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
      className="fixed inset-0 z-50 flex justify-end bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-label="Audit Akurasi & Backtest Walk-Forward"
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#1E242E] bg-[#0E1116]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1E242E] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EAF0]">
              Audit Akurasi & Backtest Walk-Forward — AURUM QUANT V3
            </h2>
            <p className="mt-0.5 text-[11px] text-[#8F9AA9]">
              Zero-lookahead · Eksekusi next-bar open · Termasuk biaya spread & slippage riil
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel audit"
            className="rounded border border-[#1E242E] p-1.5 text-[#8F9AA9] hover:border-[#2A3342] hover:text-[#E6EAF0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. Real-Time Feed Precision Cross-Audit */}
          {quote && (
            <section className="rounded border border-[#1E242E] bg-[#101318] p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8F9AA9]">
                  1. Audit Presisi Feed Real-Time (Multi-Sumber)
                </span>
                <span className="flex items-center gap-1 font-mono text-[10px] text-[#10B981]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {quote.feedAudit.auditStatus}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums sm:grid-cols-4">
                <div className="rounded border border-[#1E242E] bg-[#0B0D10] p-2">
                  <div className="text-[9px] text-[#5C6777]">OKX SPOT INDEX</div>
                  <div className="mt-0.5 font-semibold text-[#E6EAF0]">
                    {quote.feedAudit.okxSpot
                      ? `$${quote.feedAudit.okxSpot.toFixed(2)}`
                      : "—"}
                  </div>
                </div>
                <div className="rounded border border-[#1E242E] bg-[#0B0D10] p-2">
                  <div className="text-[9px] text-[#5C6777]">SWISSQUOTE BBO</div>
                  <div className="mt-0.5 font-semibold text-[#E6EAF0]">
                    {quote.feedAudit.swissquoteMid
                      ? `$${quote.feedAudit.swissquoteMid.toFixed(2)}`
                      : "—"}
                  </div>
                </div>
                <div className="rounded border border-[#1E242E] bg-[#0B0D10] p-2">
                  <div className="text-[9px] text-[#5C6777]">GOLD-API SPOT</div>
                  <div className="mt-0.5 font-semibold text-[#E6EAF0]">
                    {quote.feedAudit.goldApiSpot
                      ? `$${quote.feedAudit.goldApiSpot.toFixed(2)}`
                      : "—"}
                  </div>
                </div>
                <div className="rounded border border-[#1E242E] bg-[#0B0D10] p-2">
                  <div className="text-[9px] text-[#5C6777]">MAX DELTA</div>
                  <div className="mt-0.5 font-semibold text-[#D4A853]">
                    {quote.feedAudit.maxDeltaUsd !== null
                      ? `$${quote.feedAudit.maxDeltaUsd.toFixed(2)}`
                      : "—"}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 2. Live Timeframe Backtest */}
          {bt && analysis && (
            <section className="rounded border border-[#1E242E] bg-[#101318] p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8F9AA9]">
                  2. Live Backtest Chart Aktif ({analysis.timeframe})
                </span>
                <span className="font-mono text-[10px] text-[#5C6777]">
                  Asumsi Spread ${bt.spreadAssumedUsd.toFixed(2)} · 45% TP1+BE
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums sm:grid-cols-6">
                {[
                  ["TRADES", String(bt.totalTrades), "text-[#E6EAF0]"],
                  ["WIN RATE", `${bt.winRate}%`, bt.winRate >= 50 ? "text-[#10B981]" : "text-[#CBD5E1]"],
                  ["TP1 HIT", `${bt.tp1HitRate}%`, "text-[#CBD5E1]"],
                  ["PROFIT FACTOR", bt.profitFactor.toFixed(2), bt.profitFactor >= 1.2 ? "text-[#10B981]" : "text-[#E7C374]"],
                  ["NET RETURN", `${bt.totalR >= 0 ? "+" : ""}${bt.totalR.toFixed(2)}R`, bt.totalR >= 0 ? "text-[#10B981]" : "text-[#EF4444]"],
                  ["MAX DD", `-${bt.maxDrawdownR.toFixed(2)}R`, "text-[#F87171]"],
                ].map(([label, val, cls]) => (
                  <div
                    key={label}
                    className="rounded border border-[#1E242E] bg-[#0B0D10] p-2"
                  >
                    <div className="text-[9px] text-[#5C6777]">{label}</div>
                    <div className={`mt-0.5 text-xs font-semibold ${cls}`}>
                      {val}
                    </div>
                  </div>
                ))}
              </div>

              {svgPoints && (
                <div className="mt-3 rounded border border-[#1E242E] bg-[#0B0D10] p-2.5">
                  <div className="mb-1 text-[10px] font-mono text-[#5C6777]">
                    KURVA EKUITAS KUMULATIF (R-MULTIPLE)
                  </div>
                  <svg
                    viewBox="0 0 520 96"
                    className="h-24 w-full overflow-visible"
                  >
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

              {/* Recent Signals Log */}
              {bt.recentTrades.length > 0 && (
                <div className="mt-3 overflow-x-auto rounded border border-[#1E242E] bg-[#0B0D10]">
                  <table className="w-full text-left font-mono text-[11px] tabular-nums">
                    <thead className="border-b border-[#1E242E] text-[9px] text-[#5C6777]">
                      <tr>
                        <th className="px-2.5 py-1.5">WAKTU (WIB)</th>
                        <th className="px-2 py-1.5">SINYAL</th>
                        <th className="px-2 py-1.5">ENTRY</th>
                        <th className="px-2 py-1.5">SL</th>
                        <th className="px-2 py-1.5">TP2</th>
                        <th className="px-2.5 py-1.5 text-right">HASIL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bt.recentTrades.slice(0, 8).map((t) => (
                        <tr
                          key={t.id}
                          className="border-b border-[#1E242E]/60 last:border-b-0"
                        >
                          <td className="px-2.5 py-1.5 text-[#8F9AA9]">
                            {formatDateShort(t.time)}
                          </td>
                          <td className="px-2 py-1.5">
                            <span
                              className={
                                t.action === "BUY"
                                  ? "font-semibold text-[#10B981]"
                                  : "font-semibold text-[#EF4444]"
                              }
                            >
                              {t.action}
                            </span>{" "}
                            <span className="text-[10px] text-[#5C6777]">
                              {t.setupType}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-[#E6EAF0]">
                            {t.entry.toFixed(2)}
                          </td>
                          <td className="px-2 py-1.5 text-[#F87171]">
                            {t.stopLoss.toFixed(2)}
                          </td>
                          <td className="px-2 py-1.5 text-[#34D399]">
                            {t.tp2.toFixed(2)}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-semibold ${
                              t.outcome === "OPEN"
                                ? "text-[#D4A853]"
                                : (t.realizedR ?? 0) >= 0
                                  ? "text-[#10B981]"
                                  : "text-[#EF4444]"
                            }`}
                          >
                            {t.outcome === "OPEN"
                              ? "AKTIF"
                              : `${(t.realizedR ?? 0) >= 0 ? "+" : ""}${(t.realizedR ?? 0).toFixed(2)}R (${t.outcome})`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 3. Multi-Year Walk-Forward Research Proof */}
          <section className="rounded border border-[#1E242E] bg-[#101318] p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8F9AA9]">
                3. Validasi Walk-Forward Multi-Tahun (12/12 Split Positif)
              </span>
              <span className="font-mono text-[10px] text-[#10B981]">
                OOS Total +36.58R
              </span>
            </div>
            <p className="mb-2.5 text-[11px] text-[#8F9AA9]">
              Diuji kronologis pada 25.500+ candle XAUUSD riil (60% In-Sample vs 40% Out-of-Sample tak terlihat) dengan biaya spread riil $0.50–$1.00.
            </p>
            <div className="overflow-x-auto rounded border border-[#1E242E] bg-[#0B0D10]">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#1E242E] text-[9px] text-[#5C6777]">
                  <tr>
                    <th className="px-2.5 py-1.5">DATASET</th>
                    <th className="px-2 py-1.5">TF</th>
                    <th className="px-2 py-1.5">TRADES</th>
                    <th className="px-2 py-1.5">WR</th>
                    <th className="px-2 py-1.5">PF</th>
                    <th className="px-2 py-1.5">OOS PF</th>
                    <th className="px-2.5 py-1.5 text-right">NET R</th>
                  </tr>
                </thead>
                <tbody>
                  {WALK_FORWARD_BENCHMARKS.map((row) => (
                    <tr
                      key={`${row.dataset}-${row.timeframe}`}
                      className="border-b border-[#1E242E]/60 last:border-b-0"
                    >
                      <td className="px-2.5 py-1.5 text-[#CBD5E1]">
                        {row.dataset}
                      </td>
                      <td className="px-2 py-1.5 text-[#D4A853]">
                        {row.timeframe}
                      </td>
                      <td className="px-2 py-1.5 text-[#8F9AA9]">{row.trades}</td>
                      <td className="px-2 py-1.5 text-[#E6EAF0]">
                        {row.winRate.toFixed(1)}%
                      </td>
                      <td className="px-2 py-1.5 text-[#10B981]">
                        {row.profitFactor.toFixed(2)}
                      </td>
                      <td className="px-2 py-1.5 text-[#34D399]">
                        {row.outOfSamplePf.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold text-[#10B981]">
                        +{row.totalR.toFixed(2)}R
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4. Empirical S/R Zone Bounce Audit */}
          <section className="rounded border border-[#1E242E] bg-[#101318] p-3.5">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8F9AA9]">
              4. Audit Statistik Akurasi Zona Support & Resistance
            </div>
            <div className="overflow-x-auto rounded border border-[#1E242E] bg-[#0B0D10]">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#1E242E] text-[9px] text-[#5C6777]">
                  <tr>
                    <th className="px-2.5 py-1.5">DATASET</th>
                    <th className="px-2 py-1.5">SENTUHAN</th>
                    <th className="px-2 py-1.5">BOUNCE RATE</th>
                    <th className="px-2 py-1.5">BASELINE ACAK</th>
                    <th className="px-2.5 py-1.5 text-right">EDGE</th>
                  </tr>
                </thead>
                <tbody>
                  {SR_ZONE_EMPIRICAL_AUDIT.map((r) => (
                    <tr
                      key={r.dataset}
                      className="border-b border-[#1E242E]/60 last:border-b-0"
                    >
                      <td className="px-2.5 py-1.5 text-[#CBD5E1]">
                        {r.dataset}
                      </td>
                      <td className="px-2 py-1.5 text-[#8F9AA9]">
                        {r.touchesAudited.toLocaleString("id-ID")}
                      </td>
                      <td className="px-2 py-1.5 text-[#E6EAF0]">
                        {r.bounceRate.toFixed(1)}%
                      </td>
                      <td className="px-2 py-1.5 text-[#8F9AA9]">
                        {r.randomBaseline.toFixed(1)}%
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold text-[#10B981]">
                        +{r.edgePct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="text-[10px] leading-relaxed text-[#5C6777]">
            Disclaimer: Mesin ini bekerja murni berbasis analisa teknikal kuantitatif historis (tidak ada jaminan profit di masa depan). Selalu gunakan manajemen risiko ketat maksimal 1%–2% per posisi dan hindari eksekusi tepat saat rilis berita berdampak tinggi (CPI/NFP/FOMC).
          </p>
        </div>
      </div>
    </div>
  );
}
