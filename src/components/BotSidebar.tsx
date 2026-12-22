"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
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
      <aside className="flex h-full flex-col gap-3 border-t border-[#1E242E] bg-[#101318] p-3.5 lg:border-t-0 lg:border-l">
        <div className="h-24 animate-pulse rounded border border-[#1E242E] bg-[#151A22]" />
        <div className="h-44 animate-pulse rounded border border-[#1E242E] bg-[#151A22]" />
        <div className="h-48 animate-pulse rounded border border-[#1E242E] bg-[#151A22]" />
      </aside>
    );
  }

  const { bias, biasStrength, regimeLabel, tradePlan, indicators } = analysis;

  // XAUUSD standard contract: 1.00 lot = 100 troy oz -> $1 move = $100 per 1.00 lot
  const parsedBalance = Math.max(0, Number(balanceUsd) || 0);
  const parsedRiskPct = Math.max(0.1, Math.min(20, Number(riskPct) || 1));
  const riskUsd = (parsedBalance * parsedRiskPct) / 100;
  const lotSizeRaw =
    tradePlan.slDistanceUsd > 0 ? riskUsd / (tradePlan.slDistanceUsd * 100) : 0;
  const lotSize = Math.max(0.01, Math.floor(lotSizeRaw * 100) / 100);
  const estProfitTp1 = lotSize * tradePlan.slDistanceUsd * tradePlan.rrTp1 * 100;
  const estProfitTp2 = lotSize * tradePlan.slDistanceUsd * tradePlan.rrTp2 * 100;

  const biasColor =
    bias === "BULLISH"
      ? "text-[#10B981]"
      : bias === "BEARISH"
        ? "text-[#EF4444]"
        : "text-[#94A3B8]";

  const biasBorder =
    bias === "BULLISH"
      ? "border-[#10B981]/35 bg-[#10B981]/[0.06]"
      : bias === "BEARISH"
        ? "border-[#EF4444]/35 bg-[#EF4444]/[0.06]"
        : "border-[#2A3342] bg-[#151A22]";

  const actionPillClass =
    tradePlan.action === "BUY"
      ? "bg-[#10B981] text-[#051811]"
      : tradePlan.action === "SELL"
        ? "bg-[#EF4444] text-white"
        : "border border-[#2A3342] bg-[#0B0D10] text-[#CBD5E1]";

  const renderZoneRow = (z: SRZone) => {
    const isSup = z.type === "SUPPORT";
    const isFocused = focusedZoneId === z.id;
    return (
      <button
        key={z.id}
        type="button"
        onClick={() => onFocusZone(isFocused ? null : z.id)}
        className={`flex w-full items-center justify-between border-b border-[#1E242E]/70 px-2.5 py-1.5 text-left font-mono text-[11px] tabular-nums transition-colors last:border-b-0 ${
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
          {z.isPsychological && (
            <span className="rounded-sm border border-[#D4A853]/35 px-1 text-[9px] text-[#D4A853]">
              PSY
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[10px]">
          <span className="text-[#8F9AA9]">
            {isSup ? "-" : "+"}
            {z.distanceUsd.toFixed(1)}
          </span>
          <span
            className={`w-12 text-right font-sans text-[10px] font-medium ${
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
    <aside className="flex h-full flex-col overflow-y-auto border-t border-[#1E242E] bg-[#101318] lg:border-t-0 lg:border-l">
      {/* 1. Market Bias & Bot Signal Verdict */}
      <section className="border-b border-[#1E242E] p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6777]">
            Status Pasar & Sinyal Bot
          </span>
          <span className="font-mono text-[10px] text-[#8F9AA9] tabular-nums">
            Keyakinan {tradePlan.confidence}%
          </span>
        </div>

        <div className={`rounded border p-3 ${biasBorder}`}>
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
                  className={`text-base font-bold tracking-wide ${biasColor}`}
                >
                  {bias}
                </div>
                <div className="text-[11px] text-[#8F9AA9]">{regimeLabel}</div>
              </div>
            </div>

            <span
              data-testid="bot-signal-action"
              className={`rounded px-2.5 py-1 font-mono text-xs font-bold tracking-wider ${actionPillClass}`}
            >
              {tradePlan.action === "WAIT"
                ? "WAIT"
                : `SIGNAL ${tradePlan.action}`}
            </span>
          </div>

          {/* Bias strength bar */}
          <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[#0B0D10]">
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

          {/* Multi-Timeframe Confluence Strip */}
          {mtfConfluence.length > 0 && (
            <div className="mt-3 grid grid-cols-4 gap-1 border-t border-[#1E242E]/80 pt-2.5">
              {mtfConfluence.map((m) => {
                const c =
                  m.bias === "BULLISH"
                    ? "text-[#10B981] border-[#10B981]/25 bg-[#10B981]/[0.05]"
                    : m.bias === "BEARISH"
                      ? "text-[#EF4444] border-[#EF4444]/25 bg-[#EF4444]/[0.05]"
                      : "text-[#8F9AA9] border-[#1E242E] bg-[#0B0D10]";
                return (
                  <button
                    key={m.timeframe}
                    type="button"
                    onClick={() => onSelectTimeframe(m.timeframe)}
                    title={`Klik untuk pindah ke ${m.timeframe} · ADX ${m.adx} · RSI ${m.rsi}`}
                    className={`flex items-center justify-between rounded border px-1.5 py-1 font-mono text-[10px] transition-colors hover:border-[#D4A853]/50 ${c}`}
                  >
                    <span className="text-[#CBD5E1]">{m.timeframe}</span>
                    <span className="font-bold">
                      {m.bias === "BULLISH"
                        ? "↑"
                        : m.bias === "BEARISH"
                          ? "↓"
                          : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 2. Actionable Trade Plan (Entry, SL, TP1, TP2, TP3 + Lot Calculator) */}
      <section className="border-b border-[#1E242E] p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6777]">
              {tradePlan.status === "ACTIVE_SIGNAL"
                ? "Rencana Eksekusi Aktif"
                : "Rencana Trade (Standby)"}
            </span>
            <p className="mt-0.5 text-[11px] font-medium text-[#CBD5E1]">
              {tradePlan.setupNameId}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCalc((v) => !v)}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
              showCalc
                ? "border-[#D4A853]/60 bg-[#D4A853]/10 text-[#F5D08A]"
                : "border-[#1E242E] bg-[#0B0D10] text-[#8F9AA9] hover:text-[#E6EAF0]"
            }`}
          >
            <Calculator className="h-3 w-3" />
            Lot
          </button>
        </div>

        {/* Numeric Levels Grid */}
        <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums">
          {/* Entry */}
          <div className="rounded border border-[#D4A853]/30 bg-[#0B0D10] p-2">
            <div className="flex items-center justify-between text-[10px] text-[#8F9AA9]">
              <span>AREA ENTRY</span>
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
            <div
              data-testid="plan-entry"
              className="mt-0.5 text-sm font-semibold text-[#E7C374]"
            >
              {tradePlan.entry.toFixed(2)}
            </div>
            <div className="text-[10px] text-[#5C6777]">
              {tradePlan.entryZoneLow.toFixed(1)}–{tradePlan.entryZoneHigh.toFixed(1)}
            </div>
          </div>

          {/* Stop Loss */}
          <div className="rounded border border-[#EF4444]/30 bg-[#0B0D10] p-2">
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
            <div
              data-testid="plan-sl"
              className="mt-0.5 text-sm font-semibold text-[#F87171]"
            >
              {tradePlan.stopLoss.toFixed(2)}
            </div>
            <div className="text-[10px] text-[#5C6777]">
              -{tradePlan.slDistanceUsd.toFixed(2)} ({tradePlan.slDistancePips} pips)
            </div>
          </div>
        </div>

        {/* TP1 / TP2 / TP3 Row */}
        <div className="mt-1.5 grid grid-cols-3 gap-1.5 font-mono tabular-nums">
          {(
            [
              ["TP1", tradePlan.tp1, `${tradePlan.rrTp1}R · BE`],
              ["TP2", tradePlan.tp2, `${tradePlan.rrTp2}R · Utama`],
              ["TP3", tradePlan.tp3, `${tradePlan.rrTp3}R · Run`],
            ] as const
          ).map(([label, price, sub]) => (
            <button
              key={label}
              type="button"
              onClick={() => handleCopy(label, price.toFixed(2))}
              title="Klik untuk menyalin level TP"
              className="rounded border border-[#10B981]/25 bg-[#0B0D10] p-2 text-left transition-colors hover:border-[#10B981]/55"
            >
              <div className="flex items-center justify-between text-[10px] text-[#8F9AA9]">
                <span>{label}</span>
                {copiedKey === label && (
                  <Check className="h-2.5 w-2.5 text-[#10B981]" />
                )}
              </div>
              <div
                data-testid={`plan-${label.toLowerCase()}`}
                className="mt-0.5 text-xs font-semibold text-[#34D399]"
              >
                {price.toFixed(2)}
              </div>
              <div className="text-[9px] text-[#5C6777]">{sub}</div>
            </button>
          ))}
        </div>

        {tradePlan.srWarning && (
          <div className="mt-2 flex items-start gap-1.5 rounded border border-[#D4A853]/35 bg-[#D4A853]/[0.07] px-2.5 py-1.5 text-[11px] leading-snug text-[#E7C374]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{tradePlan.srWarning}</span>
          </div>
        )}

        {/* Inline XAUUSD Position Sizing & Risk Calculator */}
        {showCalc && (
          <div className="mt-2.5 rounded border border-[#1E242E] bg-[#0B0D10] p-2.5">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#D4A853]">
              Kalkulator Lot XAUUSD (1 Lot = 100 oz)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-[#8F9AA9]">
                Modal (USD)
                <input
                  type="number"
                  min={10}
                  step={100}
                  value={balanceUsd}
                  onChange={(e) => setBalanceUsd(e.target.value)}
                  className="mt-1 w-full rounded border border-[#1E242E] bg-[#101318] px-2 py-1 font-mono text-xs text-[#E6EAF0] focus:border-[#D4A853] focus:outline-none"
                />
              </label>
              <label className="text-[10px] text-[#8F9AA9]">
                Risiko / Trade (%)
                <input
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.25}
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                  className="mt-1 w-full rounded border border-[#1E242E] bg-[#101318] px-2 py-1 font-mono text-xs text-[#E6EAF0] focus:border-[#D4A853] focus:outline-none"
                />
              </label>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-[#1E242E] pt-2 font-mono text-[10px] tabular-nums">
              <div>
                <div className="text-[#5C6777]">LOT IDEAL</div>
                <div className="text-xs font-bold text-[#D4A853]">
                  {lotSize.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[#5C6777]">RISIKO SL</div>
                <div className="text-xs font-semibold text-[#F87171]">
                  -${riskUsd.toFixed(0)}
                </div>
              </div>
              <div>
                <div className="text-[#5C6777]">EST. TP1 / TP2</div>
                <div className="text-xs font-semibold text-[#34D399]">
                  +${estProfitTp1.toFixed(0)} / +${estProfitTp2.toFixed(0)}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Key Support & Resistance Zones Explorer */}
      <section className="border-b border-[#1E242E] p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6777]">
            Area Support & Resistance
          </span>
          <span className="text-[10px] text-[#5C6777]">
            Klik untuk sorot di chart
          </span>
        </div>

        <div className="overflow-hidden rounded border border-[#1E242E] bg-[#0B0D10]">
          {/* Resistance Zones (ordered R3 -> R1 approaching live price) */}
          {[...analysis.resistanceZones].reverse().map(renderZoneRow)}

          {/* Live Spot Divider */}
          <div className="flex items-center justify-between border-y border-[#D4A853]/30 bg-[#D4A853]/[0.07] px-2.5 py-1 font-mono text-[10px] tabular-nums">
            <span className="font-semibold text-[#D4A853]">HARGA SPOT LIVE</span>
            <span className="font-bold text-[#F5D08A]">
              ${(quote?.price ?? indicators.price).toFixed(2)}
            </span>
          </div>

          {/* Support Zones (ordered S1 -> S3 below live price) */}
          {analysis.supportZones.map(renderZoneRow)}

          {analysis.supportZones.length === 0 &&
            analysis.resistanceZones.length === 0 && (
              <div className="p-3 text-center text-[11px] text-[#5C6777]">
                Menghitung klaster pivot S/R...
              </div>
            )}
        </div>
      </section>

      {/* 4. Core Indicators & Macro DXY Confluence */}
      <section className="border-b border-[#1E242E] p-3.5">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5C6777]">
          Indikator & Korelasi Makro
        </div>
        <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] tabular-nums">
          <div className="rounded border border-[#1E242E] bg-[#0B0D10] px-2.5 py-1.5">
            <div className="text-[9px] text-[#5C6777]">RSI (14)</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="font-semibold text-[#E6EAF0]">
                {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#8F9AA9]">
                {indicators.rsi14 !== null
                  ? indicators.rsi14 > 70
                    ? "Overbought"
                    : indicators.rsi14 < 30
                      ? "Oversold"
                      : "Netral"
                  : ""}
              </span>
            </div>
          </div>

          <div className="rounded border border-[#1E242E] bg-[#0B0D10] px-2.5 py-1.5">
            <div className="text-[9px] text-[#5C6777]">ADX (14)</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="font-semibold text-[#E6EAF0]">
                {indicators.adx14 !== null ? indicators.adx14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#8F9AA9]">
                {indicators.adx14 !== null
                  ? indicators.adx14 >= 25
                    ? "Tren Kuat"
                    : indicators.adx14 >= 18
                      ? "Moderat"
                      : "Sideways"
                  : ""}
              </span>
            </div>
          </div>

          <div className="rounded border border-[#1E242E] bg-[#0B0D10] px-2.5 py-1.5">
            <div className="text-[9px] text-[#5C6777]">ATR (14)</div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="font-semibold text-[#E6EAF0]">
                {indicators.atr14 !== null
                  ? `$${indicators.atr14.toFixed(2)}`
                  : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#8F9AA9]">
                {indicators.atrRatio !== null
                  ? `${indicators.atrRatio.toFixed(2)}× avg`
                  : ""}
              </span>
            </div>
          </div>

          <div className="rounded border border-[#1E242E] bg-[#0B0D10] px-2.5 py-1.5">
            <div className="text-[9px] text-[#5C6777]">DXY (INVERSE)</div>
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

      {/* 5. Concise Factual Rationale */}
      <section className="p-3.5">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#5C6777]">
          Ringkasan Analisa Mesin
        </div>
        <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#9BA6B5]">
          {analysis.rationale.map((line, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#D4A853]" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
