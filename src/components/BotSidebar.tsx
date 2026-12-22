"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Check,
  Copy,
  Minus,
} from "lucide-react";
import type {
  AnalysisResult,
  LiveQuote,
  MtfBiasItem,
  SRZone,
} from "@/lib/types";

interface BotSidebarProps {
  analysis: AnalysisResult | null;
  quote: LiveQuote | null;
  mtfConfluence: MtfBiasItem[];
  focusedZoneId: string | null;
  onFocusZone: (id: string | null) => void;
  onSelectTimeframe: (tf: MtfBiasItem["timeframe"]) => void;
}

export default function BotSidebar({
  analysis,
  quote,
  mtfConfluence,
  focusedZoneId,
  onFocusZone,
  onSelectTimeframe,
}: BotSidebarProps) {
  const [balanceUsd, setBalanceUsd] = useState<string>("1000");
  const [riskPct, setRiskPct] = useState<string>("1");
  const [showCalc, setShowCalc] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1300);
  };

  if (!analysis) {
    return (
      <aside className="flex h-full flex-col gap-3 border-t border-[#1C222C] bg-[#0E1116] p-4 lg:border-t-0 lg:border-l">
        <div className="h-28 animate-pulse rounded-xl border border-[#1C222C] bg-[#131720]" />
        <div className="h-44 animate-pulse rounded-xl border border-[#1C222C] bg-[#131720]" />
        <div className="h-48 animate-pulse rounded-xl border border-[#1C222C] bg-[#131720]" />
      </aside>
    );
  }

  const { bias, biasStrength, regimeLabel, tradePlan, indicators } = analysis;

  const parsedBalance = Math.max(0, Number(balanceUsd) || 0);
  const parsedRiskPct = Math.max(0.1, Math.min(20, Number(riskPct) || 1));
  const riskUsd = (parsedBalance * parsedRiskPct) / 100;
  const lotSizeRaw =
    tradePlan.slDistanceUsd > 0 ? riskUsd / (tradePlan.slDistanceUsd * 100) : 0;
  const lotSize = Math.max(0.01, Math.floor(lotSizeRaw * 100) / 100);
  const estProfitTp = lotSize * tradePlan.slDistanceUsd * tradePlan.singleTpR * 100;

  const biasColor =
    bias === "BULLISH"
      ? "text-[#10B981]"
      : bias === "BEARISH"
        ? "text-[#EF4444]"
        : "text-[#94A3B8]";

  const biasCardTone =
    bias === "BULLISH"
      ? "border-[#10B981]/25 bg-[#10B981]/[0.05]"
      : bias === "BEARISH"
        ? "border-[#EF4444]/25 bg-[#EF4444]/[0.05]"
        : "border-[#1E242E] bg-[#12161E]";

  const actionPillClass =
    tradePlan.action === "BUY"
      ? "bg-[#10B981] text-[#051811]"
      : tradePlan.action === "SELL"
        ? "bg-[#EF4444] text-white"
        : "border border-[#263040] bg-[#0B0D10] text-[#CBD5E1]";

  const renderZoneRow = (z: SRZone) => {
    const isSup = z.type === "SUPPORT";
    const isFocused = focusedZoneId === z.id;
    return (
      <button
        key={z.id}
        type="button"
        onClick={() => onFocusZone(isFocused ? null : z.id)}
        className={`flex w-full items-center justify-between border-b border-[#1C222C]/70 px-3 py-2 text-left font-mono text-[11px] tabular-nums transition-colors last:border-b-0 ${
          isFocused
            ? isSup
              ? "bg-[#10B981]/15"
              : "bg-[#EF4444]/15"
            : "hover:bg-[#151A22]"
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`w-6 font-semibold ${
              isSup ? "text-[#10B981]" : "text-[#EF4444]"
            }`}
          >
            {z.label}
          </span>
          <span className="text-[#E6EAF0]">
            {z.low.toFixed(1)}–{z.high.toFixed(1)}
          </span>
        </div>
        <div className="flex items-center gap-2.5 text-[10px]">
          <span className="text-[#8F9AA9]">
            {isSup ? "-" : "+"}
            {z.distanceUsd.toFixed(1)}
          </span>
          <span
            className={`w-10 text-right font-sans text-[10px] font-medium ${
              z.strengthLabel === "KUAT"
                ? isSup
                  ? "text-[#34D399]"
                  : "text-[#F87171]"
                : "text-[#64748B]"
            }`}
          >
            {z.strengthLabel}
          </span>
        </div>
      </button>
    );
  };

  return (
    <aside className="flex h-full flex-col overflow-y-auto border-t border-[#1C222C] bg-[#0E1116] lg:border-t-0 lg:border-l">
      {/* 1. Market Direction & Quick Signal */}
      <section className="border-b border-[#1C222C] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#8F9AA9]">
            Arah Pasar
          </span>
          <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
            Skor {tradePlan.confidence}%
          </span>
        </div>

        <div className={`rounded-xl border p-3.5 ${biasCardTone}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {bias === "BULLISH" ? (
                <ArrowUpRight className="h-5 w-5 text-[#10B981]" />
              ) : bias === "BEARISH" ? (
                <ArrowDownRight className="h-5 w-5 text-[#EF4444]" />
              ) : (
                <Minus className="h-5 w-5 text-[#94A3B8]" />
              )}
              <div>
                <div
                  data-testid="market-bias-label"
                  className={`text-base font-bold tracking-tight ${biasColor}`}
                >
                  {bias}
                </div>
                <div className="text-[11px] text-[#8F9AA9]">{regimeLabel}</div>
              </div>
            </div>

            <span
              data-testid="bot-signal-action"
              className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold tracking-wide ${actionPillClass}`}
            >
              {tradePlan.action === "WAIT" ? "TUNGGU" : tradePlan.action}
            </span>
          </div>

          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[#090B0E]">
            <div
              className={`h-full transition-all duration-300 ${
                bias === "BULLISH"
                  ? "bg-[#10B981]"
                  : bias === "BEARISH"
                    ? "bg-[#EF4444]"
                    : "bg-[#64748B]"
              }`}
              style={{ width: `${biasStrength}%` }}
            />
          </div>

          {mtfConfluence.length > 0 && (
            <div className="mt-3 grid grid-cols-4 gap-1.5 border-t border-white/[0.06] pt-3">
              {mtfConfluence.map((m) => {
                const c =
                  m.bias === "BULLISH"
                    ? "text-[#10B981] border-[#10B981]/20 bg-[#10B981]/[0.06]"
                    : m.bias === "BEARISH"
                      ? "text-[#EF4444] border-[#EF4444]/20 bg-[#EF4444]/[0.06]"
                      : "text-[#8F9AA9] border-[#1E242E] bg-[#0B0D10]";
                return (
                  <button
                    key={m.timeframe}
                    type="button"
                    onClick={() => onSelectTimeframe(m.timeframe)}
                    title={`Pindah ke ${m.timeframe}`}
                    className={`flex items-center justify-between rounded-md border px-2 py-1 font-mono text-[10px] transition-colors hover:border-[#D4A853]/50 ${c}`}
                  >
                    <span className="text-[#CBD5E1]">{m.timeframe}</span>
                    <span className="font-bold">
                      {m.bias === "BULLISH" ? "↑" : m.bias === "BEARISH" ? "↓" : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Direct CTA to Guided Trading Workspace */}
        <Link
          href="/trade"
          className="mt-3 flex w-full items-center justify-between rounded-lg border border-[#D4A853]/30 bg-[#D4A853]/[0.07] px-3.5 py-2.5 text-xs font-medium text-[#F5D08A] transition-colors hover:border-[#D4A853]/60 hover:bg-[#D4A853]/15"
        >
          <span>Buka Panduan Trading MT5</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {/* 2. Key Levels (Entry / SL / TP) */}
      <section className="border-b border-[#1C222C] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-medium text-[#8F9AA9]">
              {tradePlan.status === "ACTIVE_SIGNAL" ? "Level Sinyal Aktif" : "Area Pantauan"}
            </span>
            <p className="mt-0.5 text-xs font-medium text-[#E6EAF0]">
              {tradePlan.setupNameId}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCalc((v) => !v)}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
              showCalc
                ? "border-[#D4A853]/50 bg-[#D4A853]/10 text-[#F5D08A]"
                : "border-[#1E242E] bg-[#0B0D10] text-[#8F9AA9] hover:text-[#E6EAF0]"
            }`}
          >
            <Calculator className="h-3 w-3" />
            Lot
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
          <div className="rounded-lg border border-[#D4A853]/25 bg-[#090B0E] p-2.5">
            <div className="flex items-center justify-between text-[10px] text-[#8F9AA9]">
              <span>ENTRY</span>
              <button
                type="button"
                onClick={() => handleCopy("entry", tradePlan.entry.toFixed(2))}
                className="text-[#5C6777] hover:text-[#E6EAF0]"
                aria-label="Salin Entry"
              >
                {copiedKey === "entry" ? (
                  <Check className="h-3 w-3 text-[#10B981]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
            <div data-testid="plan-entry" className="mt-1 text-sm font-semibold text-[#E7C374]">
              {tradePlan.entry.toFixed(2)}
            </div>
            <div className="mt-0.5 text-[10px] text-[#64748B]">
              {tradePlan.entryZoneLow.toFixed(1)}–{tradePlan.entryZoneHigh.toFixed(1)}
            </div>
          </div>

          <div className="rounded-lg border border-[#EF4444]/25 bg-[#090B0E] p-2.5">
            <div className="flex items-center justify-between text-[10px] text-[#8F9AA9]">
              <span>STOP LOSS</span>
              <button
                type="button"
                onClick={() => handleCopy("sl", tradePlan.stopLoss.toFixed(2))}
                className="text-[#5C6777] hover:text-[#E6EAF0]"
                aria-label="Salin Stop Loss"
              >
                {copiedKey === "sl" ? (
                  <Check className="h-3 w-3 text-[#10B981]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
            <div data-testid="plan-sl" className="mt-1 text-sm font-semibold text-[#F87171]">
              {tradePlan.stopLoss.toFixed(2)}
            </div>
            <div className="mt-0.5 text-[10px] text-[#64748B]">
              -${tradePlan.slDistanceUsd.toFixed(2)} ({tradePlan.slDistancePips}p)
            </div>
          </div>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-2 font-mono tabular-nums">
          {(
            [
              ["TP1", tradePlan.tp1, `${tradePlan.rrTp1}R`],
              ["TP2", tradePlan.tp2, `${tradePlan.rrTp2}R`],
              ["TP3", tradePlan.tp3, `${tradePlan.rrTp3}R`],
            ] as const
          ).map(([label, price, sub]) => (
            <button
              key={label}
              type="button"
              onClick={() => handleCopy(label, price.toFixed(2))}
              title="Salin level TP"
              className="rounded-lg border border-[#10B981]/20 bg-[#090B0E] p-2 text-left transition-colors hover:border-[#10B981]/50"
            >
              <div className="flex items-center justify-between text-[10px] text-[#8F9AA9]">
                <span>{label}</span>
                {copiedKey === label && <Check className="h-2.5 w-2.5 text-[#10B981]" />}
              </div>
              <div
                data-testid={`plan-${label.toLowerCase()}`}
                className="mt-0.5 text-xs font-semibold text-[#34D399]"
              >
                {price.toFixed(2)}
              </div>
              <div className="text-[10px] text-[#64748B]">{sub}</div>
            </button>
          ))}
        </div>

        {tradePlan.srWarning && (
          <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#D4A853]/30 bg-[#D4A853]/[0.06] px-3 py-2 text-[11px] leading-snug text-[#E7C374]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{tradePlan.srWarning}</span>
          </div>
        )}

        {showCalc && (
          <div className="mt-3 rounded-lg border border-[#1E242E] bg-[#090B0E] p-3">
            <div className="mb-2 text-[11px] font-medium text-[#D4A853]">
              Kalkulator Lot Cepat (Standard)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-[#8F9AA9]">
                Saldo (USD)
                <input
                  type="number"
                  min={10}
                  step={100}
                  value={balanceUsd}
                  onChange={(e) => setBalanceUsd(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#1E242E] bg-[#101318] px-2.5 py-1.5 font-mono text-xs text-[#E6EAF0] focus:border-[#D4A853] focus:outline-none"
                />
              </label>
              <label className="text-[11px] text-[#8F9AA9]">
                Risiko (%)
                <input
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.25}
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#1E242E] bg-[#101318] px-2.5 py-1.5 font-mono text-xs text-[#E6EAF0] focus:border-[#D4A853] focus:outline-none"
                />
              </label>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#1E242E] pt-2.5 font-mono text-[11px] tabular-nums">
              <div>
                <div className="text-[10px] text-[#64748B]">Lot</div>
                <div className="font-semibold text-[#D4A853]">{lotSize.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748B]">Risiko</div>
                <div className="font-semibold text-[#F87171]">-${riskUsd.toFixed(0)}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748B]">Est. TP</div>
                <div className="font-semibold text-[#34D399]">+${estProfitTp.toFixed(0)}</div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Support & Resistance Zones */}
      <section className="border-b border-[#1C222C] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#8F9AA9]">
            Support & Resistance
          </span>
          <span className="text-[10px] text-[#5C6777]">Ketuk untuk sorot</span>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#1E242E] bg-[#090B0E]">
          {[...analysis.resistanceZones].reverse().map(renderZoneRow)}

          <div className="flex items-center justify-between border-y border-[#D4A853]/25 bg-[#D4A853]/[0.06] px-3 py-1.5 font-mono text-[11px] tabular-nums">
            <span className="font-medium text-[#D4A853]">Harga Saat Ini</span>
            <span className="font-semibold text-[#F5D08A]">
              {(quote?.price ?? indicators.price).toFixed(2)}
            </span>
          </div>

          {analysis.supportZones.map(renderZoneRow)}

          {analysis.supportZones.length === 0 && analysis.resistanceZones.length === 0 && (
            <div className="p-3 text-center text-xs text-[#64748B]">
              Menghitung area S/R...
            </div>
          )}
        </div>
      </section>

      {/* 4. Core Indicators */}
      <section className="border-b border-[#1C222C] p-4">
        <div className="mb-2.5 text-[11px] font-medium text-[#8F9AA9]">Indikator</div>
        <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
          <div className="rounded-lg border border-[#1E242E] bg-[#090B0E] px-3 py-2">
            <div className="text-[10px] text-[#64748B]">RSI (14)</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="font-semibold text-[#E6EAF0]">
                {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#8F9AA9]">
                {indicators.rsi14 !== null
                  ? indicators.rsi14 > 70
                    ? "Jenuh Beli"
                    : indicators.rsi14 < 30
                      ? "Jenuh Jual"
                      : "Netral"
                  : ""}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#1E242E] bg-[#090B0E] px-3 py-2">
            <div className="text-[10px] text-[#64748B]">ADX (14)</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="font-semibold text-[#E6EAF0]">
                {indicators.adx14 !== null ? indicators.adx14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#8F9AA9]">
                {indicators.adx14 !== null
                  ? indicators.adx14 >= 25
                    ? "Kuat"
                    : indicators.adx14 >= 18
                      ? "Moderat"
                      : "Datar"
                  : ""}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#1E242E] bg-[#090B0E] px-3 py-2">
            <div className="text-[10px] text-[#64748B]">ATR (14)</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="font-semibold text-[#E6EAF0]">
                {indicators.atr14 !== null ? `$${indicators.atr14.toFixed(2)}` : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#8F9AA9]">
                {indicators.atrRatio !== null ? `${indicators.atrRatio.toFixed(1)}×` : ""}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#1E242E] bg-[#090B0E] px-3 py-2">
            <div className="text-[10px] text-[#64748B]">DXY</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="font-semibold text-[#E6EAF0]">
                {quote?.macro.dxyPrice !== null && quote?.macro.dxyPrice !== undefined
                  ? quote.macro.dxyPrice.toFixed(2)
                  : "—"}
              </span>
              <span
                className={`font-sans text-[10px] font-medium ${
                  quote?.macro.dxyGoldImpact === "BULLISH_GOLD"
                    ? "text-[#10B981]"
                    : quote?.macro.dxyGoldImpact === "BEARISH_GOLD"
                      ? "text-[#EF4444]"
                      : "text-[#8F9AA9]"
                }`}
              >
                {quote?.macro.dxyGoldImpact === "BULLISH_GOLD"
                  ? "Dukung Buy"
                  : quote?.macro.dxyGoldImpact === "BEARISH_GOLD"
                    ? "Tekan Emas"
                    : "Netral"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Short Factual Notes */}
      <section className="p-4">
        <div className="mb-2 text-[11px] font-medium text-[#8F9AA9]">Ringkasan</div>
        <ul className="space-y-1.5 text-xs leading-relaxed text-[#94A3B8]">
          {analysis.rationale.slice(0, 4).map((line, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#D4A853]" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
