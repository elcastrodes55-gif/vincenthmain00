"use client";

import Link from "next/link";
import { Activity, ShieldCheck } from "lucide-react";
import type { LiveQuote, OverlayVisibility, Timeframe } from "@/lib/types";

const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "30m", "1H", "4H", "1D"];

interface HeaderBarProps {
  quote: LiveQuote | null;
  livePrice: number | null;
  tickDirection: "up" | "down" | "flat";
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  visibility: OverlayVisibility;
  onToggleOverlay: (key: keyof OverlayVisibility) => void;
  streamMode: "WS" | "STREAM" | "CONNECTING";
  onOpenAudit: () => void;
}

export default function HeaderBar({
  quote,
  livePrice,
  tickDirection,
  timeframe,
  onTimeframeChange,
  visibility,
  onToggleOverlay,
  streamMode,
  onOpenAudit,
}: HeaderBarProps) {
  const displayPrice = livePrice ?? quote?.price ?? null;
  const open24h = quote?.open24h ?? displayPrice ?? 0;
  const changeUsd = displayPrice !== null && open24h > 0 ? displayPrice - open24h : 0;
  const changePct = open24h > 0 ? (changeUsd / open24h) * 100 : 0;
  const isPositive = changeUsd >= 0;

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E242E] bg-[#101318] px-3 py-2 lg:h-12 lg:flex-nowrap lg:py-0">
      {/* Left: Brand + Live Spot Price + Bid/Ask Spread */}
      <div className="flex items-center gap-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center border border-[#D4A853]/50 bg-[#D4A853]/10 text-[11px] font-bold font-mono text-[#D4A853]">
            Au
          </div>
          <div className="flex flex-col leading-none">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold tracking-wider text-[#E6EAF0]">
                XAU/USD
              </span>
              <span className="rounded-sm border border-[#1E242E] bg-[#0B0D10] px-1 py-0.5 text-[9px] font-mono uppercase tracking-wider text-[#D4A853]">
                SPOT
              </span>
            </div>
            <span className="mt-0.5 text-[10px] text-[#5C6777]">
              AURUM Quant Bot
            </span>
          </div>
        </div>

        <div className="h-6 w-px bg-[#1E242E]" />

        {/* Live Spot Price */}
        <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
          <span
            key={`${displayPrice}-${tickDirection}`}
            data-testid="live-spot-price"
            className={`text-lg font-semibold tracking-tight ${
              tickDirection === "up"
                ? "flash-up text-[#E6EAF0]"
                : tickDirection === "down"
                  ? "flash-down text-[#E6EAF0]"
                  : "text-[#E6EAF0]"
            }`}
          >
            {displayPrice !== null ? displayPrice.toFixed(2) : "—"}
          </span>
          {displayPrice !== null && (
            <span
              className={`text-xs font-medium ${
                isPositive ? "text-[#10B981]" : "text-[#EF4444]"
              }`}
            >
              {isPositive ? "+" : ""}
              {changeUsd.toFixed(2)} ({isPositive ? "+" : ""}
              {changePct.toFixed(2)}%)
            </span>
          )}
        </div>

        {/* Institutional Bid / Ask / Spread */}
        {quote && (
          <div className="hidden items-center gap-2.5 border-l border-[#1E242E] pl-3 text-[11px] font-mono tabular-nums xl:flex">
            <span className="text-[#5C6777]">
              BID <span className="text-[#CBD5E1]">{quote.bid.toFixed(2)}</span>
            </span>
            <span className="text-[#5C6777]">
              ASK <span className="text-[#CBD5E1]">{quote.ask.toFixed(2)}</span>
            </span>
            <span className="text-[#5C6777]">
              SPREAD{" "}
              <span className="text-[#D4A853]">
                {quote.spreadPips.toFixed(1)}p
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Center: Timeframe Selector */}
      <nav
        aria-label="Timeframe chart"
        className="flex items-center rounded border border-[#1E242E] bg-[#0B0D10] p-0.5"
      >
        {TIMEFRAMES.map((tf) => {
          const active = tf === timeframe;
          return (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange(tf)}
              className={`px-2 py-1 text-[11px] font-mono font-medium transition-colors ${
                active
                  ? "bg-[#19202B] text-[#D4A853]"
                  : "text-[#8F9AA9] hover:text-[#E6EAF0]"
              }`}
            >
              {tf}
            </button>
          );
        })}
      </nav>

      {/* Right: Overlays + Session + Stream Status + Audit */}
      <div className="flex items-center gap-2">
        <nav
          aria-label="Mode tampilan"
          className="flex rounded border border-[#1E242E] bg-[#0B0D10] p-0.5 text-[11px] font-medium"
        >
          <Link href="/" className="rounded px-2.5 py-1 text-[#8F9AA9] hover:text-[#E6EAF0]">
            Trading
          </Link>
          <Link href="/history" className="rounded px-2.5 py-1 text-[#8F9AA9] hover:text-[#E6EAF0]">
            Riwayat
          </Link>
          <span className="rounded bg-[#19202B] px-2.5 py-1 text-[#D4A853]">Pro</span>
        </nav>
        <div className="hidden items-center gap-1 rounded border border-[#1E242E] bg-[#0B0D10] p-0.5 md:flex">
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
                className={`px-2 py-1 text-[10px] font-medium transition-colors ${
                  on
                    ? "bg-[#19202B] text-[#E6EAF0]"
                    : "text-[#5C6777] hover:text-[#8F9AA9]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Active Market Session */}
        {quote && (
          <div
            title={quote.session.labelId}
            className={`hidden items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-mono sm:flex ${
              quote.session.isKillzone
                ? "border-[#D4A853]/40 bg-[#D4A853]/10 text-[#E7C374]"
                : "border-[#1E242E] bg-[#0B0D10] text-[#8F9AA9]"
            }`}
          >
            <Activity className="h-3 w-3" />
            {quote.session.name}
          </div>
        )}

        {/* Live Feed Status */}
        <div
          data-testid="stream-status"
          className="flex items-center gap-1.5 rounded border border-[#1E242E] bg-[#0B0D10] px-2 py-1 text-[10px] font-mono text-[#8F9AA9]"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              streamMode === "CONNECTING"
                ? "animate-pulse bg-[#D4A853]"
                : "bg-[#10B981]"
            }`}
          />
          {streamMode === "WS"
            ? "LIVE WS"
            : streamMode === "STREAM"
              ? "LIVE FEED"
              : "SYNC"}
        </div>

        {/* Backtest & Audit Trigger */}
        <button
          type="button"
          onClick={onOpenAudit}
          data-testid="open-audit-btn"
          className="flex items-center gap-1.5 rounded border border-[#2A3342] bg-[#151A22] px-2.5 py-1 text-[11px] font-medium text-[#E6EAF0] transition-colors hover:border-[#D4A853]/60 hover:text-[#F5D08A]"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[#D4A853]" />
          <span>Audit</span>
        </button>
      </div>
    </header>
  );
}
