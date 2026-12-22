"use client";

import { Activity, BarChart2 } from "lucide-react";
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
    <div className="flex items-center justify-between gap-2 border-b border-[#1C222C] bg-[#0E1116] px-3 py-1.5 sm:px-5">
      {/* Left: Timeframe Pills (Horizontally scrollable on narrow phones, spacious on desktop) */}
      <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
        <nav
          aria-label="Timeframe chart"
          className="flex shrink-0 items-center gap-0.5 rounded-md border border-[#1E242E] bg-[#090B0E] p-0.5"
        >
          {TIMEFRAMES.map((tf) => {
            const active = tf === timeframe;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                className={`shrink-0 rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-[#1A212D] text-[#E7C374]"
                    : "text-[#8F9AA9] hover:text-[#E6EAF0]"
                }`}
              >
                {tf}
              </button>
            );
          })}
        </nav>

        {/* Bid / Ask / Spread (Visible on large screens with zero crowding) */}
        {quote && (
          <div className="ml-3 hidden items-center gap-3 border-l border-[#1E242E] pl-3 font-mono text-[11px] tabular-nums xl:flex">
            <span className="text-[#64748B]">
              Bid <span className="text-[#CBD5E1]">{quote.bid.toFixed(2)}</span>
            </span>
            <span className="text-[#64748B]">
              Ask <span className="text-[#CBD5E1]">{quote.ask.toFixed(2)}</span>
            </span>
            <span className="text-[#64748B]">
              Spread{" "}
              <span className="text-[#D4A853]">
                ${quote.spreadUsd.toFixed(2)}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Right: Overlays + Session + Performance Stats */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden items-center gap-0.5 rounded-md border border-[#1E242E] bg-[#090B0E] p-0.5 sm:flex">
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
                    ? "bg-[#1A212D] text-[#E6EAF0]"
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
            title={quote.session.labelId}
            className={`hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 font-mono text-[11px] lg:flex ${
              quote.session.isKillzone
                ? "border-[#D4A853]/35 bg-[#D4A853]/10 text-[#E7C374]"
                : "border-[#1E242E] bg-[#090B0E] text-[#8F9AA9]"
            }`}
          >
            <Activity className="h-3 w-3" />
            <span>{quote.session.name}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenStats}
          data-testid="open-stats-btn"
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#242D3B] bg-[#141922] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#D4A853]/50 hover:text-[#F5D08A]"
        >
          <BarChart2 className="h-3.5 w-3.5 text-[#D4A853]" />
          <span>Statistik</span>
        </button>
      </div>
    </div>
  );
}
