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
import InfoTooltip from "./InfoTooltip";
import {
  DEFAULT_USD_IDR_RATE,
  formatIdr,
  formatUsc,
  formatUsd,
} from "@/lib/lotSizing";
import type {
  AnalysisResult,
  LiveQuote,
  MtfBiasItem,
  SRZone,
} from "@/lib/types";

type QuickCalcCurrency = "USC" | "IDR" | "USD";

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
  const [calcCurrency, setCalcCurrency] = useState<QuickCalcCurrency>("USC");
  const [balanceInput, setBalanceInput] = useState<string>("500");
  const [riskPct, setRiskPct] = useState<string>("3");
  const [showCalc, setShowCalc] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleSwitchCalcCurrency = (next: QuickCalcCurrency) => {
    setCalcCurrency(next);
    if (next === "USC") {
      setBalanceInput("500");
      setRiskPct("3");
    } else if (next === "IDR") {
      setBalanceInput("2000000");
      setRiskPct("2");
    } else {
      setBalanceInput("1000");
      setRiskPct("1");
    }
  };

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1300);
  };

  if (!analysis) {
    return (
      <aside className="flex h-full flex-col gap-3 border-t border-white/[0.08] bg-[#0B0E14] p-4 lg:border-t-0 lg:border-l">
        <div className="h-32 animate-pulse rounded-xl border border-white/[0.06] bg-[#121722]" />
        <div className="h-48 animate-pulse rounded-xl border border-white/[0.06] bg-[#121722]" />
        <div className="h-52 animate-pulse rounded-xl border border-white/[0.06] bg-[#121722]" />
      </aside>
    );
  }

  const { bias, biasStrength, regimeLabel, tradePlan, indicators } = analysis;

  // Multi-currency Quick Lot Calculator (USC / IDR / USD)
  const usdIdr = quote?.macro?.usdIdrRate || DEFAULT_USD_IDR_RATE;
  const parsedBal = Math.max(0, Number(balanceInput) || 0);
  const parsedRiskPct = Math.max(0.1, Math.min(20, Number(riskPct) || 1));
  const riskNative = (parsedBal * parsedRiskPct) / 100;
  const slDist = Math.max(0.5, tradePlan.slDistanceUsd);

  let calcLot = 0.01;
  let calcRiskText = "";
  let calcTp1Text = "";
  let calcTp2Text = "";

  if (calcCurrency === "USC") {
    // 1.00 Cent lot = 1 oz -> $1 move = 100 USC (0.01 lot = 1 USC per $1 move)
    const rawLot = riskNative / (slDist * 100);
    calcLot = Math.max(0.01, Math.floor(rawLot * 100) / 100);
    const actualRiskUsc = calcLot * slDist * 100;
    const estTp1Usc = actualRiskUsc * tradePlan.rrTp1;
    const estTp2Usc = actualRiskUsc * tradePlan.rrTp2;
    calcRiskText = formatUsc(-actualRiskUsc, true);
    calcTp1Text = formatUsc(estTp1Usc, true);
    calcTp2Text = formatUsc(estTp2Usc, true);
  } else if (calcCurrency === "IDR") {
    // Standard 100 oz contract converted via USD/IDR
    const riskUsd = riskNative / usdIdr;
    const rawLot = riskUsd / (slDist * 100);
    calcLot = Math.max(0.01, Math.floor(rawLot * 100) / 100);
    const actualRiskIdr = calcLot * slDist * 100 * usdIdr;
    const estTp1Idr = actualRiskIdr * tradePlan.rrTp1;
    const estTp2Idr = actualRiskIdr * tradePlan.rrTp2;
    calcRiskText = formatIdr(-actualRiskIdr, true);
    calcTp1Text = formatIdr(estTp1Idr, true);
    calcTp2Text = formatIdr(estTp2Idr, true);
  } else {
    // Standard USD 100 oz contract
    const rawLot = riskNative / (slDist * 100);
    calcLot = Math.max(0.01, Math.floor(rawLot * 100) / 100);
    const actualRiskUsd = calcLot * slDist * 100;
    const estTp1Usd = actualRiskUsd * tradePlan.rrTp1;
    const estTp2Usd = actualRiskUsd * tradePlan.rrTp2;
    calcRiskText = formatUsd(-actualRiskUsd, true);
    calcTp1Text = formatUsd(estTp1Usd, true);
    calcTp2Text = formatUsd(estTp2Usd, true);
  }

  const biasColor =
    bias === "BULLISH"
      ? "text-[#10B981]"
      : bias === "BEARISH"
        ? "text-[#EF4444]"
        : "text-[#94A3B8]";

  const biasCardTone =
    bias === "BULLISH"
      ? "border-[#10B981]/30 bg-gradient-to-br from-[#10B981]/[0.11] via-[#10B981]/[0.04] to-transparent"
      : bias === "BEARISH"
        ? "border-[#EF4444]/30 bg-gradient-to-br from-[#EF4444]/[0.11] via-[#EF4444]/[0.04] to-transparent"
        : "border-white/[0.09] bg-gradient-to-br from-white/[0.04] to-transparent";

  const actionPillClass =
    tradePlan.action === "BUY"
      ? "bg-gradient-to-b from-[#34D399] to-[#10B981] text-[#041810] shadow-[0_4px_14px_rgba(16,185,129,0.28)]"
      : tradePlan.action === "SELL"
        ? "bg-gradient-to-b from-[#F87171] to-[#EF4444] text-white shadow-[0_4px_14px_rgba(239,68,68,0.28)]"
        : "border border-white/[0.12] bg-[#0B0F17] text-[#CBD5E1]";

  const renderZoneRow = (z: SRZone) => {
    const isSup = z.type === "SUPPORT";
    const isFocused = focusedZoneId === z.id;
    return (
      <button
        key={z.id}
        type="button"
        onClick={() => onFocusZone(isFocused ? null : z.id)}
        className={`flex w-full items-center justify-between border-b border-white/[0.05] px-3 py-2 text-left font-mono text-[11px] tabular-nums transition-colors last:border-b-0 ${
          isFocused
            ? isSup
              ? "bg-[#10B981]/18"
              : "bg-[#EF4444]/18"
            : "hover:bg-white/[0.03]"
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`w-6 font-bold ${
              isSup ? "text-[#34D399]" : "text-[#F87171]"
            }`}
          >
            {z.label}
          </span>
          <span className="text-[#F1F5F9]">
            {z.low.toFixed(1)}–{z.high.toFixed(1)}
          </span>
          {z.isPsychological && (
            <span className="rounded border border-[#D4A853]/35 bg-[#D4A853]/10 px-1 py-0.5 text-[9px] font-semibold text-[#E7C374]">
              PSY
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 text-[10px]">
          <span className="text-[#94A3B8]">
            {isSup ? "-" : "+"}
            {z.distanceUsd.toFixed(1)}
          </span>
          <span
            className={`w-10 text-right font-sans text-[10px] font-semibold ${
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
    <aside className="flex h-full flex-col overflow-y-auto border-t border-white/[0.08] bg-[#0B0E14] lg:border-t-0 lg:border-l">
      {/* 1. Market Direction, Signal Verdict & Full Multi-Timeframe Confluence */}
      <section className="border-b border-white/[0.07] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            Arah Pasar & Sinyal ({analysis.timeframe})
          </span>
          <span className="rounded-md border border-white/[0.08] bg-[#121722] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#E7C374] tabular-nums">
            Skor {tradePlan.confidence}%
          </span>
        </div>

        <div className={`rounded-2xl border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${biasCardTone}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                  bias === "BULLISH"
                    ? "border-[#10B981]/35 bg-[#10B981]/15 text-[#34D399]"
                    : bias === "BEARISH"
                      ? "border-[#EF4444]/35 bg-[#EF4444]/15 text-[#F87171]"
                      : "border-white/10 bg-white/5 text-[#94A3B8]"
                }`}
              >
                {bias === "BULLISH" ? (
                  <ArrowUpRight className="h-5 w-5" />
                ) : bias === "BEARISH" ? (
                  <ArrowDownRight className="h-5 w-5" />
                ) : (
                  <Minus className="h-5 w-5" />
                )}
              </div>
              <div>
                <div
                  data-testid="market-bias-label"
                  className={`text-lg font-bold tracking-tight ${biasColor}`}
                >
                  {bias}
                </div>
                <div className="text-[11px] text-[#94A3B8]">{regimeLabel}</div>
              </div>
            </div>

            <span
              data-testid="bot-signal-action"
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-bold tracking-wider ${actionPillClass}`}
            >
              {tradePlan.action === "WAIT" ? "TUNGGU" : `SINYAL ${tradePlan.action}`}
            </span>
          </div>

          {/* Trend Strength Gauge */}
          <div className="mt-3.5">
            <div className="mb-1 flex items-center justify-between text-[10px] text-[#64748B]">
              <span>Kekuatan Tren</span>
              <span className="font-mono text-[#CBD5E1] tabular-nums">{biasStrength}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#07090D]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  bias === "BULLISH"
                    ? "bg-gradient-to-r from-[#059669] to-[#34D399]"
                    : bias === "BEARISH"
                      ? "bg-gradient-to-r from-[#DC2626] to-[#F87171]"
                      : "bg-[#64748B]"
                }`}
                style={{ width: `${biasStrength}%` }}
              />
            </div>
          </div>

          {/* Multi-Timeframe Confluence Strip */}
          {mtfConfluence.length > 0 && (
            <div className="mt-3.5 grid grid-cols-4 gap-1.5 border-t border-white/[0.07] pt-3">
              {mtfConfluence.map((m) => {
                const c =
                  m.bias === "BULLISH"
                    ? "text-[#34D399] border-[#10B981]/25 bg-[#10B981]/[0.08]"
                    : m.bias === "BEARISH"
                      ? "text-[#F87171] border-[#EF4444]/25 bg-[#EF4444]/[0.08]"
                      : "text-[#8F9AA9] border-white/[0.08] bg-[#080B10]";
                return (
                  <button
                    key={m.timeframe}
                    type="button"
                    onClick={() => onSelectTimeframe(m.timeframe)}
                    title={`Pindah ke ${m.timeframe} · ADX ${m.adx} · RSI ${m.rsi}`}
                    className={`flex items-center justify-between rounded-lg border px-2 py-1.5 font-mono text-[10px] font-medium transition-all hover:border-[#D4A853]/55 ${c}`}
                  >
                    <span className="text-[#E2E8F0]">{m.timeframe}</span>
                    <span className="font-bold">
                      {m.bias === "BULLISH" ? "↑" : m.bias === "BEARISH" ? "↓" : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Direct CTA to Trading Mode */}
        <Link
          href="/trade"
          className="mt-3 flex w-full items-center justify-between rounded-xl border border-[#D4A853]/35 bg-gradient-to-r from-[#D4A853]/14 via-[#D4A853]/8 to-transparent px-4 py-2.5 text-xs font-semibold text-[#F5D08A] transition-all hover:border-[#D4A853]/65 hover:from-[#D4A853]/22"
        >
          <span>Mulai Trading Terpandu MT5</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {/* 2. Complete Actionable Trade Plan + 3-Currency Quick Lot Calculator (USC / IDR / USD) */}
      <section className="border-b border-white/[0.07] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              {tradePlan.status === "ACTIVE_SIGNAL"
                ? "Rencana Eksekusi Aktif"
                : "Area Pantauan Setup"}
            </span>
            <p className="mt-0.5 text-xs font-medium text-[#F1F5F9]">
              {tradePlan.setupNameId}
            </p>
          </div>
          <button
            type="button"
            data-testid="toggle-quick-lot-btn"
            onClick={() => setShowCalc((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
              showCalc
                ? "border-[#D4A853]/55 bg-[#D4A853]/15 text-[#F5D08A]"
                : "border-white/[0.09] bg-[#121722] text-[#94A3B8] hover:text-[#F8FAFC]"
            }`}
          >
            <Calculator className="h-3.5 w-3.5 text-[#D4A853]" />
            <span>Hitung Lot</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
          <div className="aurum-subcard rounded-xl border-[#D4A853]/25 p-3">
            <div className="flex items-center justify-between text-[10px] font-semibold text-[#94A3B8]">
              <span>AREA ENTRY</span>
              <button
                type="button"
                onClick={() => handleCopy("entry", tradePlan.entry.toFixed(2))}
                className="text-[#64748B] hover:text-[#F8FAFC]"
                aria-label="Salin Entry"
              >
                {copiedKey === "entry" ? (
                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div data-testid="plan-entry" className="mt-1 text-base font-bold text-[#F5D08A]">
              {tradePlan.entry.toFixed(2)}
            </div>
            <div className="mt-0.5 text-[10px] text-[#64748B]">
              {tradePlan.entryZoneLow.toFixed(1)}–{tradePlan.entryZoneHigh.toFixed(1)}
            </div>
          </div>

          <div className="aurum-subcard rounded-xl border-[#EF4444]/25 p-3">
            <div className="flex items-center justify-between text-[10px] font-semibold text-[#94A3B8]">
              <span>STOP LOSS</span>
              <button
                type="button"
                onClick={() => handleCopy("sl", tradePlan.stopLoss.toFixed(2))}
                className="text-[#64748B] hover:text-[#F8FAFC]"
                aria-label="Salin Stop Loss"
              >
                {copiedKey === "sl" ? (
                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div data-testid="plan-sl" className="mt-1 text-base font-bold text-[#F87171]">
              {tradePlan.stopLoss.toFixed(2)}
            </div>
            <div className="mt-0.5 text-[10px] text-[#64748B]">
              -${tradePlan.slDistanceUsd.toFixed(2)} ({tradePlan.slDistancePips}p)
            </div>
          </div>
        </div>

        {/* TP1 / TP2 / TP3 with R-multiple beginner tooltip */}
        <div className="mt-2 flex items-center justify-between px-0.5">
          <span className="flex items-center text-[10px] font-medium text-[#64748B]">
            Target Profit (Rasio Risiko : Hasil)
            <InfoTooltip
              term="Rasio 1.2R / 2.2R"
              explanation="1R = jarak Stop Loss. Jadi 2.2R berarti potensi profit 2,2 kali lipat lebih besar dari risiko kerugian jika terkena SL."
              align="right"
            />
          </span>
        </div>

        <div className="mt-1 grid grid-cols-3 gap-2 font-mono tabular-nums">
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
              className="aurum-subcard rounded-xl border-[#10B981]/20 p-2.5 text-left transition-all hover:border-[#10B981]/55 hover:bg-[#10B981]/[0.05]"
            >
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#94A3B8]">
                <span>{label}</span>
                {copiedKey === label && <Check className="h-3 w-3 text-[#10B981]" />}
              </div>
              <div
                data-testid={`plan-${label.toLowerCase()}`}
                className="mt-1 text-xs font-bold text-[#34D399]"
              >
                {price.toFixed(2)}
              </div>
              <div className="mt-0.5 text-[9px] text-[#64748B]">{sub}</div>
            </button>
          ))}
        </div>

        {tradePlan.srWarning && (
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#D4A853]/30 bg-[#D4A853]/[0.08] px-3 py-2 text-[11px] leading-snug text-[#F5D08A]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{tradePlan.srWarning}</span>
          </div>
        )}

        {/* Upgraded 3-Currency Quick Lot Calculator (USC / IDR / USD) */}
        {showCalc && (
          <div
            data-testid="quick-lot-calculator"
            className="mt-3 rounded-xl border border-[#D4A853]/25 bg-[#080B10] p-3.5 shadow-lg"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#F5D08A]">
                Kalkulator Lot Cepat
              </span>
              <div className="flex rounded-lg border border-white/[0.08] bg-[#10141D] p-0.5 font-mono text-[10px]">
                {(["USC", "IDR", "USD"] as QuickCalcCurrency[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    data-testid={`calc-mode-${cur.toLowerCase()}`}
                    onClick={() => handleSwitchCalcCurrency(cur)}
                    className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                      calcCurrency === cur
                        ? "bg-[#D4A853] text-[#080A0E]"
                        : "text-[#8F9AA9] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-[#94A3B8]">
                Modal ({calcCurrency})
                <input
                  type="number"
                  min={1}
                  value={balanceInput}
                  onChange={(e) => setBalanceInput(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-white/[0.1] bg-[#10141D] px-2.5 font-mono text-xs text-[#F8FAFC] focus:border-[#D4A853] focus:outline-none"
                />
              </label>
              <label className="text-[11px] text-[#94A3B8]">
                Risiko / Trade (%)
                <input
                  type="number"
                  min={0.1}
                  max={20}
                  step={0.5}
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-white/[0.1] bg-[#10141D] px-2.5 font-mono text-xs text-[#F8FAFC] focus:border-[#D4A853] focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-2.5 font-mono text-[11px] tabular-nums">
              <div>
                <div className="font-sans text-[10px] text-[#64748B]">Lot Ideal</div>
                <div className="mt-0.5 text-sm font-bold text-[#F5D08A]">
                  {calcLot.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="font-sans text-[10px] text-[#64748B]">Risiko SL</div>
                <div className="mt-0.5 text-xs font-semibold text-[#F87171]">
                  {calcRiskText}
                </div>
              </div>
              <div>
                <div className="font-sans text-[10px] text-[#64748B]">TP1 / TP2</div>
                <div className="mt-0.5 text-[11px] font-semibold text-[#34D399]">
                  {calcTp1Text}
                </div>
                <div className="text-[10px] text-[#64748B]">{calcTp2Text}</div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Support & Resistance Zones Ladder */}
      <section className="border-b border-white/[0.07] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            Area Support & Resistance
          </span>
          <span className="text-[10px] text-[#64748B]">Ketuk untuk sorot di chart</span>
        </div>

        <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#07090D]">
          {[...analysis.resistanceZones].reverse().map(renderZoneRow)}

          <div className="flex items-center justify-between border-y border-[#D4A853]/30 bg-gradient-to-r from-[#D4A853]/12 via-[#D4A853]/6 to-transparent px-3 py-1.5 font-mono text-[11px] tabular-nums">
            <span className="font-semibold text-[#E7C374]">Harga Spot Live</span>
            <span className="font-bold text-[#F5D08A]">
              ${(quote?.price ?? indicators.price).toFixed(2)}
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

      {/* 4. Core Indicators & Macro Confluence (with beginner-friendly ? tooltips) */}
      <section className="border-b border-white/[0.07] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            Indikator & Korelasi Makro
          </span>
          <span className="flex items-center text-[10px] text-[#64748B]">
            EMA 21/50/200
            <InfoTooltip
              term="EMA (Moving Average)"
              explanation="Garis rata-rata pergerakan harga. Jika harga di atas EMA21, EMA50, dan EMA200, tren emas cenderung naik."
              align="right"
            />
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
          <div className="aurum-subcard rounded-xl px-3 py-2.5">
            <div className="flex items-center font-sans text-[10px] font-medium text-[#64748B]">
              <span>RSI (14)</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#F8FAFC]">
                {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#94A3B8]">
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

          <div className="aurum-subcard rounded-xl px-3 py-2.5">
            <div className="flex items-center font-sans text-[10px] font-medium text-[#64748B]">
              <span>ADX (14)</span>
              <InfoTooltip
                term="ADX (Kekuatan Tren)"
                explanation="Mengukur seberapa kuat tren berlangsung (bukan arahnya). Di atas 25 = tren kuat, 18–25 = moderat, di bawah 18 = pasar datar / sideways."
                align="right"
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#F8FAFC]">
                {indicators.adx14 !== null ? indicators.adx14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#94A3B8]">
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

          <div className="aurum-subcard rounded-xl px-3 py-2.5">
            <div className="flex items-center font-sans text-[10px] font-medium text-[#64748B]">
              <span>ATR (14)</span>
              <InfoTooltip
                term="ATR (Volatilitas)"
                explanation="Rata-rata jarak gerak harga emas per candle dalam Dolar ($). Dipakai untuk menentukan jarak Stop Loss yang wajar agar tidak mudah tersentuh."
                align="left"
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#F8FAFC]">
                {indicators.atr14 !== null ? `$${indicators.atr14.toFixed(2)}` : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#94A3B8]">
                {indicators.atrRatio !== null ? `${indicators.atrRatio.toFixed(1)}× avg` : ""}
              </span>
            </div>
          </div>

          <div className="aurum-subcard rounded-xl px-3 py-2.5">
            <div className="flex items-center font-sans text-[10px] font-medium text-[#64748B]">
              <span>DXY</span>
              <InfoTooltip
                term="DXY (Indeks Dolar AS)"
                explanation="Indeks kekuatan Dolar AS yang biasanya bergerak berlawanan dengan emas. Jika DXY melemah, peluang XAU/USD naik lebih kuat."
                align="right"
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#F8FAFC]">
                {quote?.macro.dxyPrice !== null && quote?.macro.dxyPrice !== undefined
                  ? quote.macro.dxyPrice.toFixed(2)
                  : "—"}
              </span>
              <span
                className={`font-sans text-[10px] font-semibold ${
                  quote?.macro.dxyGoldImpact === "BULLISH_GOLD"
                    ? "text-[#34D399]"
                    : quote?.macro.dxyGoldImpact === "BEARISH_GOLD"
                      ? "text-[#F87171]"
                      : "text-[#94A3B8]"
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

      {/* 5. Complete Technical Summary */}
      <section className="p-4">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
          Ringkasan Analisa
        </div>
        <ul className="space-y-2 text-xs leading-relaxed text-[#94A3B8]">
          {analysis.rationale.map((line, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4A853]" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
