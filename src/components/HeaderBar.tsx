"use client";

import { Activity, BarChart2 } from "lucide-react";
import InfoTooltip from "./InfoTooltip";
import type { LiveQuote, OverlayVisibility, Timeframe } from "@/lib/types";

const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "30m", "1H", "4H", "1D"];

interface ChartToolbarProps {
  quote: LiveQuote | null;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  visibility: OverlayVisibility;
  onToggleOverlay: (key: keyof OverlayVisibility) => void;
  onOpenStats: () => void;
}

export default function HeaderBar({
  quote,
  timeframe,
  onTimeframeChange,
  visibility,
  onToggleOverlay,
  onOpenStats,
}: ChartToolbarProps) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0C1017]/95 px-3 py-2 sm:px-5">
      {/* Left: Timeframe Pills + Live Institutional Quote Strip */}
      <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
        <nav
          aria-label="Timeframe chart"
          className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#07090D] p-0.5"
        >
          {TIMEFRAMES.map((tf) => {
            const active = tf === timeframe;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                className={`shrink-0 rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-all ${
                  active
                    ? "bg-gradient-to-b from-[#232B3B] to-[#171D29] text-[#F5D08A] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    : "text-[#8F9AA9] hover:text-[#E6EAF0]"
                }`}
              >
                {tf}
              </button>
            );
          })}
        </nav>

        {/* Full Institutional Bid / Ask / Spread / 24h Range */}
        {quote && (
          <div className="ml-3 hidden items-center gap-3.5 border-l border-white/[0.08] pl-3.5 font-mono text-[11px] tabular-nums xl:flex">
            <span className="text-[#64748B]">
              Bid <span className="font-medium text-[#E2E8F0]">{quote.bid.toFixed(2)}</span>
            </span>
            <span className="text-[#64748B]">
              Ask <span className="font-medium text-[#E2E8F0]">{quote.ask.toFixed(2)}</span>
            </span>
            <span className="text-[#64748B]">
              Spread{" "}
              <span className="font-semibold text-[#E7C374]">
                ${quote.spreadUsd.toFixed(2)} ({quote.spreadPips.toFixed(1)}p)
              </span>
            </span>
            {quote.high24h > 0 && quote.low24h > 0 && (
              <span className="hidden text-[#64748B] 2xl:inline">
                24j{" "}
                <span className="text-[#94A3B8]">
                  {quote.low24h.toFixed(1)}–{quote.high24h.toFixed(1)}
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right: Overlays + Session Badge (with ? tooltip) + Statistik */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#07090D] p-0.5 sm:flex">
          {(
            [
              ["srZones", "S/R"],
              ["tradePlan", "TP/SL"],
              ["signals", "Sinyal"],
              ["emas", "EMA"],
            ] as const
          ).map(([key, label]) => {
            const on = visibility[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => onToggleOverlay(key)}
                className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-all ${
                  on
                    ? "bg-[#1A2230] text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "text-[#5C6777] hover:text-[#94A3B8]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {quote && (
          <div
            className={`hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 font-mono text-[11px] lg:flex ${
              quote.session.isKillzone
                ? "border-[#D4A853]/35 bg-[#D4A853]/10 text-[#F5D08A]"
                : "border-white/[0.08] bg-[#07090D] text-[#94A3B8]"
            }`}
          >
            <Activity className="h-3 w-3" />
            <span>{quote.session.name}</span>
            <InfoTooltip
              term="Sesi Pasar Emas"
              explanation="Menunjukkan jam ramai-sepinya pasar emas dunia (Asia, London, New York, Rollover). Ini hanya info kondisi pasar — tidak perlu diubah di MT5."
              align="right"
            />
          </div>
        )}

        <button
          type="button"
          onClick={onOpenStats}
          data-testid="open-stats-btn"
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.1] bg-gradient-to-b from-[#1A2130] to-[#121722] px-3 py-1.5 text-[11px] font-semibold text-[#E6EAF0] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-all hover:border-[#D4A853]/50 hover:text-[#F5D08A]"
        >
          <BarChart2 className="h-3.5 w-3.5 text-[#D4A853]" />
          <span>Statistik</span>
        </button>
      </div>
    </div>
  );
}
