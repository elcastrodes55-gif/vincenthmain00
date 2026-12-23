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
    <div className="flex items-center justify-between gap-2 border-b border-[#27272A] bg-[#111114] px-3 py-1.5 sm:px-4">
      {/* Left: Crisp TradingView Timeframe Bar + Live Quote Strip */}
      <div className="no-scrollbar flex min-w-0 items-center gap-2 overflow-x-auto">
        <nav
          aria-label="Timeframe chart"
          className="flex shrink-0 items-center gap-0.5"
        >
          {TIMEFRAMES.map((tf) => {
            const active = tf === timeframe;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                className={`shrink-0 rounded px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-[#2962FF] text-white"
                    : "text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]"
                }`}
              >
                {tf}
              </button>
            );
          })}
        </nav>

        {/* Institutional Bid / Ask / Spread / 24h Range */}
        {quote && (
          <div className="ml-2 hidden items-center gap-3 border-l border-[#27272A] pl-3 font-mono text-[11px] tabular-nums xl:flex">
            <span className="text-[#71717A]">
              Bid <span className="font-medium text-[#FAFAFA]">{quote.bid.toFixed(2)}</span>
            </span>
            <span className="text-[#71717A]">
              Ask <span className="font-medium text-[#FAFAFA]">{quote.ask.toFixed(2)}</span>
            </span>
            <span className="text-[#71717A]">
              Spread{" "}
              <span className="font-semibold text-[#FAFAFA]">
                ${quote.spreadUsd.toFixed(2)} ({quote.spreadPips.toFixed(1)}p)
              </span>
            </span>
            {quote.high24h > 0 && quote.low24h > 0 && (
              <span className="hidden text-[#71717A] 2xl:inline">
                24j{" "}
                <span className="text-[#A1A1AA]">
                  {quote.low24h.toFixed(1)}–{quote.high24h.toFixed(1)}
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right: Overlay Toggles + Market Session + Statistik */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden items-center gap-0.5 border-r border-[#27272A] pr-2 sm:flex">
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
                className={`shrink-0 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  on
                    ? "bg-[#18181B] text-[#FAFAFA] ring-1 ring-[#3F3F46]"
                    : "text-[#71717A] hover:text-[#A1A1AA]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {quote && (
          <div
            className={`hidden shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-1 font-mono text-[11px] lg:flex ${
              quote.session.isKillzone
                ? "border-[#00C087]/35 bg-[#00C087]/10 text-[#00C087]"
                : "border-[#27272A] bg-[#09090B] text-[#A1A1AA]"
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
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-[#27272A] bg-[#18181B] px-2.5 py-1 text-[11px] font-semibold text-[#FAFAFA] transition-colors hover:border-[#3F3F46]"
        >
          <BarChart2 className="h-3.5 w-3.5 text-[#2962FF]" />
          <span>Statistik</span>
        </button>
      </div>
    </div>
  );
}
