"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import InfoTooltip from "./InfoTooltip";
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
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const bt = analysis?.backtest;
  const curve = bt?.equityCurve ?? [];
  const totalBenchmarkR = WALK_FORWARD_BENCHMARKS.reduce((s, r) => s + r.totalR, 0);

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
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Statistik Performa Historis"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col border-l border-[#27272A] bg-[#09090B] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#27272A] bg-[#111114] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#FAFAFA]">
              Statistik Performa XAU/USD
            </h2>
            <p className="mt-0.5 text-xs text-[#71717A]">
              Rekam jejak sinyal historis termasuk biaya spread (tekan Esc untuk tutup)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel statistik"
            className="rounded-md border border-[#27272A] p-1.5 text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {bt && analysis && (
            <section className="rounded-md border border-[#27272A] bg-[#111114] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#FAFAFA]">
                  Timeframe Aktif ({analysis.timeframe})
                </span>
                <span className="font-mono text-[11px] text-[#71717A]">
                  Spread ${bt.spreadAssumedUsd.toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-px overflow-hidden rounded border border-[#27272A] bg-[#27272A] font-mono tabular-nums sm:grid-cols-6">
                <div className="bg-[#09090B] p-2">
                  <div className="font-sans text-[10px] text-[#71717A]">Sinyal</div>
                  <div className="mt-0.5 text-xs font-bold text-[#FAFAFA]">
                    {bt.totalTrades}
                  </div>
                </div>
                <div className="bg-[#09090B] p-2">
                  <div className="font-sans text-[10px] text-[#71717A]">Win Rate</div>
                  <div
                    className={`mt-0.5 text-xs font-bold ${
                      bt.winRate >= 50 ? "text-[#00C087]" : "text-[#FAFAFA]"
                    }`}
                  >
                    {bt.winRate}%
                  </div>
                </div>
                <div className="bg-[#09090B] p-2">
                  <div className="font-sans text-[10px] text-[#71717A]">Hit TP1</div>
                  <div className="mt-0.5 text-xs font-bold text-[#FAFAFA]">
                    {bt.tp1HitRate}%
                  </div>
                </div>
                <div className="bg-[#09090B] p-2">
                  <div className="flex items-center font-sans text-[10px] text-[#71717A]">
                    <span>PF</span>
                    <InfoTooltip
                      term="Profit Factor (PF)"
                      explanation="Perbandingan total profit dibagi total loss. PF di atas 1,2 berarti rata-rata keuntungan lebih besar dari kerugian."
                      align="right"
                    />
                  </div>
                  <div
                    className={`mt-0.5 text-xs font-bold ${
                      bt.profitFactor >= 1.2 ? "text-[#00C087]" : "text-[#F0B90B]"
                    }`}
                  >
                    {bt.profitFactor.toFixed(2)}
                  </div>
                </div>
                <div className="bg-[#09090B] p-2">
                  <div className="flex items-center font-sans text-[10px] text-[#71717A]">
                    <span>Net R</span>
                    <InfoTooltip
                      term="Net R (Hasil Bersih)"
                      explanation="Total hasil bersih dalam kelipatan risiko awal (1R). Contoh: +5R berarti profit setara 5 kali risiko satu posisi."
                      align="right"
                    />
                  </div>
                  <div
                    className={`mt-0.5 text-xs font-bold ${
                      bt.totalR >= 0 ? "text-[#00C087]" : "text-[#F6465D]"
                    }`}
                  >
                    {bt.totalR >= 0 ? "+" : ""}
                    {bt.totalR.toFixed(1)}R
                  </div>
                </div>
                <div className="bg-[#09090B] p-2">
                  <div className="flex items-center font-sans text-[10px] text-[#71717A]">
                    <span>Max DD</span>
                    <InfoTooltip
                      term="Max Drawdown (Max DD)"
                      explanation="Penurunan terdalam dari puncak saldo ke titik terendah selama periode uji, diukur dalam satuan risiko (R)."
                      align="right"
                    />
                  </div>
                  <div className="mt-0.5 text-xs font-bold text-[#F6465D]">
                    -{bt.maxDrawdownR.toFixed(1)}R
                  </div>
                </div>
              </div>

              {bt.totalTrades < 5 && (
                <p className="mt-2.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                  Catatan: Baru terdapat {bt.totalTrades} sinyal pada rentang chart aktif — angka PF tinggi (seperti 9.99) wajar muncul saat jumlah sampel masih sedikit (&lt; 5 sinyal) tanpa kekalahan.
                </p>
              )}

              {svgPoints && (
                <div className="mt-3 rounded border border-[#27272A] bg-[#09090B] p-3">
                  <div className="mb-1.5 text-[11px] text-[#71717A]">
                    Kurva Pertumbuhan (R)
                  </div>
                  <svg viewBox="0 0 520 96" className="h-24 w-full overflow-visible">
                    <line
                      x1="0"
                      y1={zeroY}
                      x2="520"
                      y2={zeroY}
                      stroke="#27272A"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <polyline
                      fill="none"
                      stroke={bt.totalR >= 0 ? "#00C087" : "#F6465D"}
                      strokeWidth="2"
                      points={svgPoints}
                    />
                  </svg>
                </div>
              )}

              {bt.recentTrades.length > 0 && (
                <div className="mt-3 overflow-x-auto rounded border border-[#27272A] bg-[#09090B]">
                  <table className="w-full text-left font-mono text-[11px] tabular-nums">
                    <thead className="border-b border-[#27272A] font-sans text-[10px] text-[#71717A]">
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
                          className="border-b border-[#27272A]/60 last:border-b-0"
                        >
                          <td className="px-3 py-2 text-[#A1A1AA]">
                            {formatDateShort(t.time)}
                          </td>
                          <td className="px-2 py-2">
                            <span
                              className={
                                t.action === "BUY"
                                  ? "font-bold text-[#00C087]"
                                  : "font-bold text-[#F6465D]"
                              }
                            >
                              {t.action}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-[#FAFAFA]">{t.entry.toFixed(2)}</td>
                          <td className="px-2 py-2 text-[#F6465D]">{t.stopLoss.toFixed(2)}</td>
                          <td className="px-2 py-2 text-[#00C087]">{t.tp2.toFixed(2)}</td>
                          <td
                            className={`px-3 py-2 text-right font-bold ${
                              t.outcome === "OPEN"
                                ? "text-[#F0B90B]"
                                : (t.realizedR ?? 0) >= 0
                                  ? "text-[#00C087]"
                                  : "text-[#F6465D]"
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

          <section className="rounded-md border border-[#27272A] bg-[#111114] p-4">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#FAFAFA]">
                Uji Historis Multi-Tahun
              </span>
              <span className="font-mono text-xs font-bold text-[#00C087]">
                Total +{totalBenchmarkR.toFixed(2)}R
              </span>
            </div>
            <p className="mb-3 text-[11px] leading-relaxed text-[#71717A]">
              Total +{totalBenchmarkR.toFixed(2)}R adalah akumulasi Net R dari seluruh periode uji di bawah (dengan +36.58R khusus dari porsi data uji luar sampel).
            </p>
            <div className="overflow-x-auto rounded border border-[#27272A] bg-[#09090B]">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#27272A] font-sans text-[10px] text-[#71717A]">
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
                      className="border-b border-[#27272A]/60 last:border-b-0"
                    >
                      <td className="px-3 py-2 text-[#D4D4D8]">{row.dataset}</td>
                      <td className="px-2 py-2 text-[#FAFAFA]">{row.timeframe}</td>
                      <td className="px-2 py-2 text-[#A1A1AA]">{row.trades}</td>
                      <td className="px-2 py-2 text-[#FAFAFA]">{row.winRate.toFixed(1)}%</td>
                      <td className="px-2 py-2 text-[#00C087]">{row.profitFactor.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-bold text-[#00C087]">
                        +{row.totalR.toFixed(2)}R
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-md border border-[#27272A] bg-[#111114] p-4">
            <div className="mb-2.5 text-xs font-semibold text-[#FAFAFA]">
              Akurasi Area Support & Resistance
            </div>
            <div className="overflow-x-auto rounded border border-[#27272A] bg-[#09090B]">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#27272A] font-sans text-[10px] text-[#71717A]">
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
                      className="border-b border-[#27272A]/60 last:border-b-0"
                    >
                      <td className="px-3 py-2 text-[#D4D4D8]">{r.dataset}</td>
                      <td className="px-2 py-2 text-[#A1A1AA]">
                        {r.touchesAudited.toLocaleString("id-ID")}
                      </td>
                      <td className="px-2 py-2 text-[#FAFAFA]">{r.bounceRate.toFixed(1)}%</td>
                      <td className="px-3 py-2 text-right font-bold text-[#00C087]">
                        +{r.edgePct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="text-[11px] leading-relaxed text-[#71717A]">
            Performa historis bukan jaminan hasil di masa depan. Selalu terapkan manajemen risiko yang disiplin pada setiap posisi.
          </p>
        </div>
      </div>
    </div>
  );
}
