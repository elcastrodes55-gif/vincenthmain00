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
      <aside className="flex h-full flex-col gap-3 border-t border-[#27272A] bg-[#111114] p-4 lg:border-t-0 lg:border-l">
        <div className="h-28 animate-pulse rounded-md bg-[#18181B]" />
        <div className="h-44 animate-pulse rounded-md bg-[#18181B]" />
        <div className="h-48 animate-pulse rounded-md bg-[#18181B]" />
      </aside>
    );
  }

  const { bias, biasStrength, regimeLabel, tradePlan, indicators } = analysis;

  // 3-Currency Quick Lot Calculator (USC / IDR / USD)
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
    const rawLot = riskNative / (slDist * 100);
    calcLot = Math.max(0.01, Math.floor(rawLot * 100) / 100);
    const actualRiskUsc = calcLot * slDist * 100;
    const estTp1Usc = actualRiskUsc * tradePlan.rrTp1;
    const estTp2Usc = actualRiskUsc * tradePlan.rrTp2;
    calcRiskText = formatUsc(-actualRiskUsc, true);
    calcTp1Text = formatUsc(estTp1Usc, true);
    calcTp2Text = formatUsc(estTp2Usc, true);
  } else if (calcCurrency === "IDR") {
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
      ? "text-[#00C087]"
      : bias === "BEARISH"
        ? "text-[#F6465D]"
        : "text-[#A1A1AA]";

  const biasBorderAccent =
    bias === "BULLISH"
      ? "border-l-2 border-l-[#00C087]"
      : bias === "BEARISH"
        ? "border-l-2 border-l-[#F6465D]"
        : "border-l-2 border-l-[#52525B]";

  const actionBadgeClass =
    tradePlan.action === "BUY"
      ? "bg-[#00C087] text-[#041810]"
      : tradePlan.action === "SELL"
        ? "bg-[#F6465D] text-white"
        : "border border-[#3F3F46] bg-[#18181B] text-[#D4D4D8]";

  const renderZoneRow = (z: SRZone) => {
    const isSup = z.type === "SUPPORT";
    const isFocused = focusedZoneId === z.id;
    return (
      <button
        key={z.id}
        type="button"
        onClick={() => onFocusZone(isFocused ? null : z.id)}
        className={`flex w-full items-center justify-between border-b border-[#27272A]/70 px-3 py-1.5 text-left font-mono text-[11px] tabular-nums transition-colors last:border-b-0 ${
          isFocused
            ? isSup
              ? "bg-[#00C087]/15"
              : "bg-[#F6465D]/15"
            : "hover:bg-[#18181B]"
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`w-6 font-bold ${
              isSup ? "text-[#00C087]" : "text-[#F6465D]"
            }`}
          >
            {z.label}
          </span>
          <span className="text-[#FAFAFA]">
            {z.low.toFixed(1)}–{z.high.toFixed(1)}
          </span>
          {z.isPsychological && (
            <span className="rounded bg-[#27272A] px-1 py-0.5 text-[9px] font-semibold text-[#D4D4D8]">
              PSY
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 text-[10px]">
          <span className="text-[#A1A1AA]">
            {isSup ? "-" : "+"}
            {z.distanceUsd.toFixed(1)}
          </span>
          <span
            className={`w-10 text-right font-sans text-[10px] font-semibold ${
              z.strengthLabel === "KUAT"
                ? isSup
                  ? "text-[#00C087]"
                  : "text-[#F6465D]"
                : "text-[#71717A]"
            }`}
          >
            {z.strengthLabel}
          </span>
        </div>
      </button>
    );
  };

  return (
    <aside className="flex h-full flex-col overflow-y-auto border-t border-[#27272A] bg-[#111114] lg:border-t-0 lg:border-l">
      {/* 1. Market Direction, Signal Verdict & Multi-Timeframe Strip */}
      <section className="border-b border-[#27272A] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Arah Pasar ({analysis.timeframe})
          </span>
          <span className="font-mono text-[11px] font-semibold text-[#FAFAFA] tabular-nums">
            Skor {tradePlan.confidence}%
          </span>
        </div>

        <div
          className={`rounded-md border border-[#27272A] bg-[#09090B] p-3.5 ${biasBorderAccent}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                {bias === "BULLISH" ? (
                  <ArrowUpRight className="h-4 w-4 text-[#00C087]" />
                ) : bias === "BEARISH" ? (
                  <ArrowDownRight className="h-4 w-4 text-[#F6465D]" />
                ) : (
                  <Minus className="h-4 w-4 text-[#A1A1AA]" />
                )}
                <span
                  data-testid="market-bias-label"
                  className={`text-base font-bold tracking-tight ${biasColor}`}
                >
                  {bias}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[#A1A1AA]">{regimeLabel}</div>
            </div>

            <span
              data-testid="bot-signal-action"
              className={`rounded px-2.5 py-1 font-mono text-xs font-bold tracking-wider ${actionBadgeClass}`}
            >
              {tradePlan.action === "WAIT" ? "TUNGGU" : `SINYAL ${tradePlan.action}`}
            </span>
          </div>

          {/* Flat Trend Strength Bar */}
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[10px] text-[#71717A]">
              <span>Kekuatan Tren</span>
              <span className="font-mono text-[#D4D4D8] tabular-nums">{biasStrength}%</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-sm bg-[#27272A]">
              <div
                className={`h-full transition-all duration-300 ${
                  bias === "BULLISH"
                    ? "bg-[#00C087]"
                    : bias === "BEARISH"
                      ? "bg-[#F6465D]"
                      : "bg-[#71717A]"
                }`}
                style={{ width: `${biasStrength}%` }}
              />
            </div>
          </div>

          {/* Multi-Timeframe Confluence Strip */}
          {mtfConfluence.length > 0 && (
            <div className="mt-3 grid grid-cols-4 gap-1.5 border-t border-[#27272A] pt-2.5">
              {mtfConfluence.map((m) => {
                const c =
                  m.bias === "BULLISH"
                    ? "text-[#00C087] border-[#00C087]/30 bg-[#00C087]/[0.07]"
                    : m.bias === "BEARISH"
                      ? "text-[#F6465D] border-[#F6465D]/30 bg-[#F6465D]/[0.07]"
                      : "text-[#A1A1AA] border-[#27272A] bg-[#111114]";
                return (
                  <button
                    key={m.timeframe}
                    type="button"
                    onClick={() => onSelectTimeframe(m.timeframe)}
                    title={`Pindah ke ${m.timeframe} · ADX ${m.adx} · RSI ${m.rsi}`}
                    className={`flex items-center justify-between rounded border px-2 py-1 font-mono text-[10px] font-semibold transition-colors hover:border-[#FAFAFA]/40 ${c}`}
                  >
                    <span className="text-[#FAFAFA]">{m.timeframe}</span>
                    <span>
                      {m.bias === "BULLISH" ? "↑" : m.bias === "BEARISH" ? "↓" : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Clean Stark White CTA to Trading Desk */}
        <Link
          href="/trade"
          className="mt-2.5 flex h-9 w-full items-center justify-between rounded-md bg-[#FAFAFA] px-3.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
        >
          <span>Buka Halaman Trading MT5</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>

      {/* 2. Trade Plan Levels + 3-Currency Quick Lot Calculator */}
      <section className="border-b border-[#27272A] p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              {tradePlan.status === "ACTIVE_SIGNAL"
                ? "Rencana Eksekusi Aktif"
                : "Area Pantauan Setup"}
            </span>
            <p className="mt-0.5 text-xs font-medium text-[#FAFAFA]">
              {tradePlan.setupNameId}
            </p>
          </div>
          <button
            type="button"
            data-testid="toggle-quick-lot-btn"
            onClick={() => setShowCalc((v) => !v)}
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              showCalc
                ? "border-[#2962FF] bg-[#2962FF]/15 text-white"
                : "border-[#27272A] bg-[#18181B] text-[#D4D4D8] hover:border-[#3F3F46]"
            }`}
          >
            <Calculator className="h-3.5 w-3.5 text-[#2962FF]" />
            <span>Hitung Lot</span>
          </button>
        </div>

        {/* Entry & Stop Loss Grid */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A] font-mono tabular-nums">
          <div className="bg-[#09090B] p-3">
            <div className="flex items-center justify-between text-[10px] font-semibold text-[#A1A1AA]">
              <span>ENTRY</span>
              <button
                type="button"
                onClick={() => handleCopy("entry", tradePlan.entry.toFixed(2))}
                className="text-[#71717A] hover:text-[#FAFAFA]"
                aria-label="Salin Entry"
              >
                {copiedKey === "entry" ? (
                  <Check className="h-3.5 w-3.5 text-[#00C087]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div data-testid="plan-entry" className="mt-1 text-base font-bold text-[#F0B90B]">
              {tradePlan.entry.toFixed(2)}
            </div>
            <div className="mt-0.5 text-[10px] text-[#71717A]">
              {tradePlan.entryZoneLow.toFixed(1)}–{tradePlan.entryZoneHigh.toFixed(1)}
            </div>
          </div>

          <div className="bg-[#09090B] p-3">
            <div className="flex items-center justify-between text-[10px] font-semibold text-[#A1A1AA]">
              <span>STOP LOSS</span>
              <button
                type="button"
                onClick={() => handleCopy("sl", tradePlan.stopLoss.toFixed(2))}
                className="text-[#71717A] hover:text-[#FAFAFA]"
                aria-label="Salin Stop Loss"
              >
                {copiedKey === "sl" ? (
                  <Check className="h-3.5 w-3.5 text-[#00C087]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div data-testid="plan-sl" className="mt-1 text-base font-bold text-[#F6465D]">
              {tradePlan.stopLoss.toFixed(2)}
            </div>
            <div className="mt-0.5 text-[10px] text-[#71717A]">
              -${tradePlan.slDistanceUsd.toFixed(2)} ({tradePlan.slDistancePips}p)
            </div>
          </div>
        </div>

        {/* TP1 / TP2 / TP3 Row */}
        <div className="mt-2.5 flex items-center justify-between">
          <span className="flex items-center text-[10px] font-medium text-[#71717A]">
            Target Profit (Rasio Risiko : Hasil)
            <InfoTooltip
              term="Rasio 1.2R / 2.2R"
              explanation="1R = jarak Stop Loss. Jadi 2.2R berarti potensi profit 2,2 kali lipat lebih besar dari risiko kerugian jika terkena SL."
              align="right"
            />
          </span>
        </div>

        <div className="mt-1 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A] font-mono tabular-nums">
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
              className="bg-[#09090B] p-2.5 text-left transition-colors hover:bg-[#18181B]"
            >
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#A1A1AA]">
                <span>{label}</span>
                {copiedKey === label && <Check className="h-3 w-3 text-[#00C087]" />}
              </div>
              <div
                data-testid={`plan-${label.toLowerCase()}`}
                className="mt-1 text-xs font-bold text-[#00C087]"
              >
                {price.toFixed(2)}
              </div>
              <div className="mt-0.5 text-[9px] text-[#71717A]">{sub}</div>
            </button>
          ))}
        </div>

        {tradePlan.srWarning && (
          <div className="mt-2.5 flex items-start gap-2 rounded-md border border-[#F0B90B]/35 bg-[#F0B90B]/[0.08] px-3 py-2 text-[11px] leading-snug text-[#F0B90B]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{tradePlan.srWarning}</span>
          </div>
        )}

        {/* 3-Currency Quick Lot Calculator (USC / IDR / USD) */}
        {showCalc && (
          <div
            data-testid="quick-lot-calculator"
            className="mt-3 rounded-md border border-[#27272A] bg-[#09090B] p-3"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#FAFAFA]">
                Kalkulator Lot Cepat
              </span>
              <div className="flex rounded border border-[#27272A] bg-[#111114] p-0.5 font-mono text-[10px]">
                {(["USC", "IDR", "USD"] as QuickCalcCurrency[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    data-testid={`calc-mode-${cur.toLowerCase()}`}
                    onClick={() => handleSwitchCalcCurrency(cur)}
                    className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                      calcCurrency === cur
                        ? "bg-[#FAFAFA] text-[#09090B]"
                        : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-[#A1A1AA]">
                Modal ({calcCurrency})
                <input
                  type="number"
                  min={1}
                  value={balanceInput}
                  onChange={(e) => setBalanceInput(e.target.value)}
                  className="mt-1 h-8 w-full rounded border border-[#27272A] bg-[#111114] px-2.5 font-mono text-xs text-[#FAFAFA] focus:border-[#2962FF] focus:outline-none"
                />
              </label>
              <label className="text-[11px] text-[#A1A1AA]">
                Risiko / Trade (%)
                <input
                  type="number"
                  min={0.1}
                  max={20}
                  step={0.5}
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                  className="mt-1 h-8 w-full rounded border border-[#27272A] bg-[#111114] px-2.5 font-mono text-xs text-[#FAFAFA] focus:border-[#2962FF] focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#27272A] pt-2.5 font-mono text-[11px] tabular-nums">
              <div>
                <div className="font-sans text-[10px] text-[#71717A]">Lot Ideal</div>
                <div className="mt-0.5 text-sm font-bold text-[#FAFAFA]">
                  {calcLot.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="font-sans text-[10px] text-[#71717A]">Risiko SL</div>
                <div className="mt-0.5 text-xs font-semibold text-[#F6465D]">
                  {calcRiskText}
                </div>
              </div>
              <div>
                <div className="font-sans text-[10px] text-[#71717A]">TP1 / TP2</div>
                <div className="mt-0.5 text-[11px] font-semibold text-[#00C087]">
                  {calcTp1Text}
                </div>
                <div className="text-[10px] text-[#71717A]">{calcTp2Text}</div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Support & Resistance Ladder */}
      <section className="border-b border-[#27272A] p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Support & Resistance
          </span>
          <span className="text-[10px] text-[#71717A]">Klik untuk sorot</span>
        </div>

        <div className="overflow-hidden rounded-md border border-[#27272A] bg-[#09090B]">
          {[...analysis.resistanceZones].reverse().map(renderZoneRow)}

          <div className="flex items-center justify-between border-y border-[#3F3F46] bg-[#18181B] px-3 py-1.5 font-mono text-[11px] tabular-nums">
            <span className="font-semibold text-[#A1A1AA]">Spot Live</span>
            <span className="font-bold text-[#FAFAFA]">
              ${(quote?.price ?? indicators.price).toFixed(2)}
            </span>
          </div>

          {analysis.supportZones.map(renderZoneRow)}

          {analysis.supportZones.length === 0 && analysis.resistanceZones.length === 0 && (
            <div className="p-3 text-center text-xs text-[#71717A]">
              Menghitung area S/R...
            </div>
          )}
        </div>
      </section>

      {/* 4. Core Indicators & Macro Confluence */}
      <section className="border-b border-[#27272A] p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Indikator & Makro
          </span>
          <span className="flex items-center text-[10px] text-[#71717A]">
            EMA 21/50/200
            <InfoTooltip
              term="EMA (Moving Average)"
              explanation="Garis rata-rata pergerakan harga. Jika harga di atas EMA21, EMA50, dan EMA200, tren emas cenderung naik."
              align="right"
            />
          </span>
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-[#27272A] bg-[#27272A] font-mono text-xs tabular-nums">
          <div className="bg-[#09090B] px-3 py-2.5">
            <div className="font-sans text-[10px] font-medium text-[#71717A]">RSI (14)</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#FAFAFA]">
                {indicators.rsi14 !== null ? indicators.rsi14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#A1A1AA]">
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

          <div className="bg-[#09090B] px-3 py-2.5">
            <div className="flex items-center font-sans text-[10px] font-medium text-[#71717A]">
              <span>ADX (14)</span>
              <InfoTooltip
                term="ADX (Kekuatan Tren)"
                explanation="Mengukur seberapa kuat tren berlangsung (bukan arahnya). Di atas 25 = tren kuat, 18–25 = moderat, di bawah 18 = pasar datar / sideways."
                align="right"
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#FAFAFA]">
                {indicators.adx14 !== null ? indicators.adx14.toFixed(1) : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#A1A1AA]">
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

          <div className="bg-[#09090B] px-3 py-2.5">
            <div className="flex items-center font-sans text-[10px] font-medium text-[#71717A]">
              <span>ATR (14)</span>
              <InfoTooltip
                term="ATR (Volatilitas)"
                explanation="Rata-rata jarak gerak harga emas per candle dalam Dolar ($). Dipakai untuk menentukan jarak Stop Loss yang wajar agar tidak mudah tersentuh."
                align="left"
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#FAFAFA]">
                {indicators.atr14 !== null ? `$${indicators.atr14.toFixed(2)}` : "—"}
              </span>
              <span className="font-sans text-[10px] text-[#A1A1AA]">
                {indicators.atrRatio !== null ? `${indicators.atrRatio.toFixed(1)}× avg` : ""}
              </span>
            </div>
          </div>

          <div className="bg-[#09090B] px-3 py-2.5">
            <div className="flex items-center font-sans text-[10px] font-medium text-[#71717A]">
              <span>DXY</span>
              <InfoTooltip
                term="DXY (Indeks Dolar AS)"
                explanation="Indeks kekuatan Dolar AS yang biasanya bergerak berlawanan dengan emas. Jika DXY melemah, peluang XAU/USD naik lebih kuat."
                align="right"
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-sm font-bold text-[#FAFAFA]">
                {quote?.macro.dxyPrice !== null && quote?.macro.dxyPrice !== undefined
                  ? quote.macro.dxyPrice.toFixed(2)
                  : "—"}
              </span>
              <span
                className={`font-sans text-[10px] font-semibold ${
                  quote?.macro.dxyGoldImpact === "BULLISH_GOLD"
                    ? "text-[#00C087]"
                    : quote?.macro.dxyGoldImpact === "BEARISH_GOLD"
                      ? "text-[#F6465D]"
                      : "text-[#A1A1AA]"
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

      {/* 5. Technical Rationale */}
      <section className="p-4">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
          Ringkasan Analisa
        </div>
        <ul className="space-y-1.5 text-xs leading-relaxed text-[#A1A1AA]">
          {analysis.rationale.map((line, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#71717A]" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
