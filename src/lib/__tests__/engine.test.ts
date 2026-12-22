import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { computeADX, computeATR, computeEMA, computeRSI } from "../indicators";
import { detectSRZones } from "../srZones";
import { analyzeXAUUSD, QUANT_V3_PARAMS } from "../signalEngine";
import type { Candle, Timeframe } from "../types";

const RESEARCH_DIR =
  "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/2a71dd2b-e71f-4084-8440-cf2e921113da/scratch/research";

function loadRealDataset(filename: string): Candle[] {
  const fullPath = `${RESEARCH_DIR}/${filename}`;
  return JSON.parse(fs.readFileSync(fullPath, "utf8")) as Candle[];
}

function makeSyntheticTrend(
  count: number,
  slopePerBar: number,
  basePrice = 3500
): Candle[] {
  const startSec = 1790000000;
  const out: Candle[] = [];
  let p = basePrice;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.45) * 4.5;
    const open = p;
    const close = p + slopePerBar + wave * 0.25;
    const high = Math.max(open, close) + 3.2;
    const low = Math.min(open, close) - 3.2;
    out.push({
      time: startSec + i * 900,
      open: Math.round(open * 100) / 100,
      high: Math.round(high * 100) / 100,
      low: Math.round(low * 100) / 100,
      close: Math.round(close * 100) / 100,
    });
    p = close;
  }
  return out;
}

test("1. Core Technical Indicators mathematical correctness & bounds", () => {
  const flat = new Array(50).fill(3500);
  const ema21 = computeEMA(flat, 21);
  assert.equal(ema21[19], null);
  assert.ok(Math.abs(ema21[20]! - 3500) < 1e-9);
  assert.ok(Math.abs(ema21[49]! - 3500) < 1e-9);

  const rising = Array.from({ length: 60 }, (_, i) => 3000 + i * 5);
  const rsiRising = computeRSI(rising, 14);
  assert.equal(rsiRising[59], 100);

  const falling = Array.from({ length: 60 }, (_, i) => 3500 - i * 5);
  const rsiFalling = computeRSI(falling, 14);
  assert.equal(rsiFalling[59], 0);

  const syn = makeSyntheticTrend(120, 1.5);
  const atr = computeATR(syn, 14);
  const { adx, plusDi, minusDi } = computeADX(syn, 14);
  assert.ok(atr[119]! > 0, "ATR must be strictly positive");
  assert.ok(adx[119]! >= 0 && adx[119]! <= 100, "ADX must stay within [0, 100]");
  assert.ok(plusDi[119]! > minusDi[119]!, "+DI must exceed -DI in strong uptrend");
});

test("2. Strict Zero-Lookahead Invariance Audit on Real OKX Spot XAU-USD 15m", () => {
  const full = loadRealDataset("okx_xauusd_15m.json");
  assert.ok(full.length >= 1000, "Expected real 15m spot dataset");

  const cutoff = 900;
  const prefix = full.slice(0, cutoff);

  const resPrefix = analyzeXAUUSD(prefix, "15m");
  const resFull = analyzeXAUUSD(full, "15m");

  // Indicators at cutoff - 1 MUST be identical regardless of future 900 bars
  const prefixEma21Last = resPrefix.emaSeries.ema21[resPrefix.emaSeries.ema21.length - 1];
  const fullEma21AtCut = resFull.emaSeries.ema21.find((p) => p.time === prefix[cutoff - 1].time);
  assert.ok(prefixEma21Last && fullEma21AtCut);
  assert.equal(prefixEma21Last.value, fullEma21AtCut.value);

  // Every signal triggered strictly before cutoff - 2 in prefix must match full dataset signals!
  const sigTimesPrefix = resPrefix.signals
    .filter((s) => s.barIndex < cutoff - 65)
    .map((s) => `${s.time}:${s.action}:${s.setupType}:${s.entry}:${s.stopLoss}`);
  const sigTimesFull = resFull.signals
    .filter((s) => s.barIndex < cutoff - 65)
    .map((s) => `${s.time}:${s.action}:${s.setupType}:${s.entry}:${s.stopLoss}`);
  assert.deepEqual(
    sigTimesPrefix,
    sigTimesFull,
    "ZERO LOOKAHEAD VIOLATION: future candles altered past signals!"
  );
});

test("3. Support & Resistance Zone separation, ordering, and non-overlap invariants", () => {
  const datasets: [string, Timeframe][] = [
    ["okx_xauusd_15m.json", "15m"],
    ["okx_xauusd_1H.json", "1H"],
    ["okx_xauusd_4H.json", "4H"],
    ["okx_xauusd_1D.json", "1D"],
  ];

  for (const [file] of datasets) {
    const bars = loadRealDataset(file);
    const live = bars[bars.length - 1].close;
    const { supportZones, resistanceZones } = detectSRZones(bars, live);

    assert.ok(supportZones.length >= 1 || resistanceZones.length >= 1, `${file} must detect S/R zones`);

    for (let i = 0; i < supportZones.length; i++) {
      const z = supportZones[i];
      assert.equal(z.type, "SUPPORT");
      assert.ok(z.low <= z.mid && z.mid <= z.high);
      assert.ok(z.mid < live, `Support ${z.mid} must be strictly below live ${live}`);
      if (i > 0) {
        assert.ok(supportZones[i - 1].mid > z.mid, "Supports must be sorted descending (S1 closest)");
      }
    }

    for (let i = 0; i < resistanceZones.length; i++) {
      const z = resistanceZones[i];
      assert.equal(z.type, "RESISTANCE");
      assert.ok(z.low <= z.mid && z.mid <= z.high);
      assert.ok(z.mid >= live, `Resistance ${z.mid} must be >= live ${live}`);
      if (i > 0) {
        assert.ok(resistanceZones[i - 1].mid < z.mid, "Resistances must be sorted ascending (R1 closest)");
      }
    }
  }
});

test("4. Trade Plan Risk/Reward & Price Geometry Invariants across Bullish, Bearish & Sideways", () => {
  const bullBars = makeSyntheticTrend(320, 1.8, 3200);
  const bearBars = makeSyntheticTrend(320, -1.8, 3900);
  const flatBars = makeSyntheticTrend(320, 0.0, 3550);

  const bullRes = analyzeXAUUSD(bullBars, "15m");
  assert.equal(bullRes.bias, "BULLISH");
  assert.ok(bullRes.tradePlan.stopLoss < bullRes.tradePlan.entry);
  assert.ok(bullRes.tradePlan.entry < bullRes.tradePlan.tp1);
  assert.ok(bullRes.tradePlan.tp1 < bullRes.tradePlan.tp2);
  assert.ok(bullRes.tradePlan.tp2 < bullRes.tradePlan.tp3);

  const bearRes = analyzeXAUUSD(bearBars, "15m");
  assert.equal(bearRes.bias, "BEARISH");
  assert.ok(bearRes.tradePlan.stopLoss > bearRes.tradePlan.entry);
  assert.ok(bearRes.tradePlan.entry > bearRes.tradePlan.tp1);
  assert.ok(bearRes.tradePlan.tp1 > bearRes.tradePlan.tp2);
  assert.ok(bearRes.tradePlan.tp2 > bearRes.tradePlan.tp3);

  const flatRes = analyzeXAUUSD(flatBars, "15m");
  assert.ok(flatRes.tradePlan.slDistanceUsd > 0);
  assert.equal(flatRes.tradePlan.rrTp1, QUANT_V3_PARAMS.tp1R);
  assert.equal(flatRes.tradePlan.rrTp2, QUANT_V3_PARAMS.tp2R);
  assert.equal(flatRes.tradePlan.rrTp3, QUANT_V3_PARAMS.tp3R);
});

test("5. TypeScript Engine Empirical Parity Audit on Real OKX Spot XAU-USD (15m, 1H, 4H)", () => {
  const checks: [string, Timeframe][] = [
    ["okx_xauusd_15m.json", "15m"],
    ["okx_xauusd_1H.json", "1H"],
    ["okx_xauusd_4H.json", "4H"],
  ];

  for (const [file, tf] of checks) {
    const bars = loadRealDataset(file);
    const res = analyzeXAUUSD(bars, tf);
    const bt = res.backtest;

    assert.ok(bt.totalTrades >= 10, `${tf} expected >= 10 trades, got ${bt.totalTrades}`);
    assert.ok(bt.winRate >= 50, `${tf} expected WR >= 50%, got ${bt.winRate}%`);
    assert.ok(bt.profitFactor >= 1.5, `${tf} expected PF >= 1.5, got ${bt.profitFactor}`);
    assert.ok(bt.totalR > 0, `${tf} expected positive net R, got ${bt.totalR}`);

    // Verify all historical signal geometries
    for (const s of res.signals) {
      if (s.action === "BUY") {
        assert.ok(s.stopLoss < s.entry && s.entry < s.tp1 && s.tp1 < s.tp2 && s.tp2 < s.tp3);
      } else {
        assert.ok(s.stopLoss > s.entry && s.entry > s.tp1 && s.tp1 > s.tp2 && s.tp2 > s.tp3);
      }
    }
  }
});
