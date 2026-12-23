import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { computeADX, computeATR, computeEMA, computeRSI } from "../indicators";
import {
  calibrateLearningModel,
  createDefaultLearningState,
  predictCalibratedProbability,
} from "../learningEngine";
import {
  buildAsymmetricDailyDefaults,
  buildNativeDailyDefaults,
  calculateLotSizing,
  calculateTradePnl,
  evaluateSlPlusGuidance,
  formatNativeAmount,
  uscToIdr,
} from "../lotSizing";
import {
  analyzeXAUUSD,
  analyzeXAUUSD_V3,
  extractCompletedMarketSamples,
  QUANT_V4_PARAMS,
} from "../signalEngine";
import { getSimpleAdvice } from "../simpleAdvice";
import { detectSRZones } from "../srZones";
import type { Candle, Timeframe } from "../types";
import {
  getWibDateString,
  getWibSessionSchedule,
  msUntilNextWibMidnight,
} from "../wibTime";

const RESEARCH_DIR =
  "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/2a71dd2b-e71f-4084-8440-cf2e921113da/scratch/research";

function loadRealDataset(filename: string): Candle[] | null {
  const fullPath = `${RESEARCH_DIR}/${filename}`;
  if (!fs.existsSync(fullPath)) return null;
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
  assert.equal(computeRSI(rising, 14)[59], 100);

  const falling = Array.from({ length: 60 }, (_, i) => 3500 - i * 5);
  assert.equal(computeRSI(falling, 14)[59], 0);

  const syn = makeSyntheticTrend(120, 1.5);
  const atr = computeATR(syn, 14);
  const { adx, plusDi, minusDi } = computeADX(syn, 14);
  assert.ok(atr[119]! > 0);
  assert.ok(adx[119]! >= 0 && adx[119]! <= 100);
  assert.ok(plusDi[119]! > minusDi[119]!);
});

test("2. Strict Zero-Lookahead Invariance Audit for QUANT V4 on Real OKX Spot 15m", () => {
  const full = loadRealDataset("okx_xauusd_15m.json");
  if (!full) return; // Skip gracefully if scratch dataset unavailable on external CI
  assert.ok(full.length >= 1000);

  const cutoff = 900;
  const prefix = full.slice(0, cutoff);

  const resPrefix = analyzeXAUUSD(prefix, "15m");
  const resFull = analyzeXAUUSD(full, "15m");

  assert.equal(resPrefix.engineVersion, "QUANT_V4");

  const prefixEma21Last = resPrefix.emaSeries.ema21[resPrefix.emaSeries.ema21.length - 1];
  const fullEma21AtCut = resFull.emaSeries.ema21.find((p) => p.time === prefix[cutoff - 1].time);
  assert.ok(prefixEma21Last && fullEma21AtCut);
  assert.equal(prefixEma21Last.value, fullEma21AtCut.value);

  const sigTimesPrefix = resPrefix.signals
    .filter((s) => s.barIndex < cutoff - 65)
    .map((s) => `${s.time}:${s.action}:${s.setupType}:${s.entry}:${s.stopLoss}:${s.singleTp}`);
  const sigTimesFull = resFull.signals
    .filter((s) => s.barIndex < cutoff - 65)
    .map((s) => `${s.time}:${s.action}:${s.setupType}:${s.entry}:${s.stopLoss}:${s.singleTp}`);

  assert.deepEqual(
    sigTimesPrefix,
    sigTimesFull,
    "ZERO LOOKAHEAD VIOLATION in QUANT V4: future candles altered past signals!"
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
    if (!bars) continue;
    const live = bars[bars.length - 1].close;
    const { supportZones, resistanceZones } = detectSRZones(bars, live);

    assert.ok(supportZones.length >= 1 || resistanceZones.length >= 1);
    for (let i = 0; i < supportZones.length; i++) {
      const z = supportZones[i];
      assert.equal(z.type, "SUPPORT");
      assert.ok(z.low <= z.mid && z.mid <= z.high && z.mid < live);
      if (i > 0) assert.ok(supportZones[i - 1].mid > z.mid);
    }
    for (let i = 0; i < resistanceZones.length; i++) {
      const z = resistanceZones[i];
      assert.equal(z.type, "RESISTANCE");
      assert.ok(z.low <= z.mid && z.mid <= z.high && z.mid >= live);
      if (i > 0) assert.ok(resistanceZones[i - 1].mid < z.mid);
    }
  }
});

test("4. QUANT V4 Trade Plan Single-TP Geometry & Live Spread Guard", () => {
  const bullBars = makeSyntheticTrend(320, 1.8, 3200);
  const bearBars = makeSyntheticTrend(320, -1.8, 3900);

  const bullRes = analyzeXAUUSD(bullBars, "15m");
  assert.equal(bullRes.bias, "BULLISH");
  assert.ok(bullRes.tradePlan.stopLoss < bullRes.tradePlan.entry);
  assert.ok(bullRes.tradePlan.entry < bullRes.tradePlan.singleTp);
  assert.ok(
    bullRes.tradePlan.singleTpR >= QUANT_V4_PARAMS.minSnappedTpR &&
      bullRes.tradePlan.singleTpR <= QUANT_V4_PARAMS.maxSnappedTpR
  );

  const bearRes = analyzeXAUUSD(bearBars, "15m");
  assert.equal(bearRes.bias, "BEARISH");
  assert.ok(bearRes.tradePlan.stopLoss > bearRes.tradePlan.entry);
  assert.ok(bearRes.tradePlan.entry > bearRes.tradePlan.singleTp);
});

test("5. Objective Before (QUANT V3) vs After (QUANT V4) Empirical Backtest Audit", () => {
  const checks: [string, Timeframe][] = [
    ["okx_xauusd_15m.json", "15m"],
    ["okx_xauusd_1H.json", "1H"],
    ["okx_xauusd_4H.json", "4H"],
    ["yahoo_gcf_15m_60d.json", "15m"],
  ];

  let v3TotalR = 0;
  let v4TotalR = 0;
  let v3Trades = 0;
  let v4Trades = 0;
  let loadedAny = false;

  for (const [file, tf] of checks) {
    const bars = loadRealDataset(file);
    if (!bars) continue;
    loadedAny = true;

    const rV3 = analyzeXAUUSD_V3(bars, tf).backtest;
    const rV4 = analyzeXAUUSD(bars, tf).backtest;

    v3TotalR += rV3.totalR;
    v4TotalR += rV4.totalR;
    v3Trades += rV3.totalTrades;
    v4Trades += rV4.totalTrades;

    assert.ok(rV4.profitFactor > 1.2, `${file} V4 PF should exceed 1.2, got ${rV4.profitFactor}`);
    assert.ok(rV4.totalR > 0, `${file} V4 totalR should be positive, got ${rV4.totalR}`);
  }

  if (loadedAny) {
    const v3Exp = v3TotalR / Math.max(1, v3Trades);
    const v4Exp = v4TotalR / Math.max(1, v4Trades);
    assert.ok(
      v4Exp > v3Exp,
      `Expected QUANT V4 expectancy (${v4Exp.toFixed(3)}R) to beat QUANT V3 (${v3Exp.toFixed(3)}R)`
    );
    assert.ok(
      v4TotalR > v3TotalR,
      `Expected QUANT V4 totalR (+${v4TotalR.toFixed(2)}R) to beat QUANT V3 (+${v3TotalR.toFixed(2)}R)`
    );
  }
});

test("6. MT5 USC (Cent) vs IDR (Standard) Lot Sizing, Budget SL Guard & 3-Stage SL+ Guidance", () => {
  // Asymmetric defaults for Rp 100.000 capital
  const defaults = buildAsymmetricDailyDefaults(100_000, 16_500);
  assert.equal(defaults.riskPerTradeIdr, 3500);
  assert.equal(defaults.dailyLossLimitIdr, 8000);
  assert.equal(defaults.dailyProfitTargetIdr, 25000);
  assert.ok(defaults.balanceUsc >= 600 && defaults.balanceUsc <= 610);

  // Cent dynamic lot sizing: $5 SL, budget Rp 3.500, rate 16.500 -> 0.04 lot (risk Rp 3.300)
  const centSizing = calculateLotSizing({
    accountMode: "USC",
    balanceIdr: 100_000,
    usdIdrRate: 16_500,
    centContractOz: 1.0,
    lotMode: "DYNAMIC",
    riskPerTradeIdr: 3500,
    slDistanceUsd: 5.0,
    tpDistanceUsd: 11.0,
  });
  assert.equal(centSizing.lotSize, 0.04);
  assert.equal(centSizing.estRiskUsc, 20);
  assert.equal(centSizing.estRiskIdr, 3300);
  assert.equal(centSizing.blockedByBudget, false);
  assert.equal(centSizing.standardAccountWarning, null);

  // Standard small-capital warning + Budget SL Guard block!
  const stdSizing = calculateLotSizing({
    accountMode: "IDR",
    balanceIdr: 100_000,
    usdIdrRate: 16_500,
    lotMode: "DYNAMIC",
    riskPerTradeIdr: 3500,
    slDistanceUsd: 5.0,
    tpDistanceUsd: 11.0,
  });
  assert.equal(stdSizing.lotSize, 0.01);
  assert.equal(stdSizing.estRiskIdr, 82500);
  assert.equal(stdSizing.blockedByBudget, true);
  assert.ok(stdSizing.standardAccountWarning !== null);

  // 3-Stage SL+ Assistant verification (BUY @ 3600, SL 3595, TP 3611, slDist = 5)
  const stageHold = evaluateSlPlusGuidance({
    direction: 1,
    entryPrice: 3600,
    stopLoss: 3595,
    takeProfit: 3611,
    slDistanceUsd: 5,
    livePrice: 3602, // +0.4R
    spreadUsd: 0.4,
    lotSize: 0.04,
    accountMode: "USC",
    usdIdrRate: 16_500,
  });
  assert.equal(stageHold.stage, "HOLD");
  assert.equal(stageHold.recommendedSl, null);

  const stageBe = evaluateSlPlusGuidance({
    direction: 1,
    entryPrice: 3600,
    stopLoss: 3595,
    takeProfit: 3611,
    slDistanceUsd: 5,
    livePrice: 3604.5, // +0.9R
    spreadUsd: 0.4,
    lotSize: 0.04,
    accountMode: "USC",
    usdIdrRate: 16_500,
  });
  assert.equal(stageBe.stage, "BE_PLUS");
  assert.ok(stageBe.recommendedSl! > 3600 && stageBe.recommendedSl! <= 3600.5);

  const stageSlPlus = evaluateSlPlusGuidance({
    direction: 1,
    entryPrice: 3600,
    stopLoss: 3595,
    takeProfit: 3611,
    slDistanceUsd: 5,
    livePrice: 3607.5, // +1.5R
    spreadUsd: 0.4,
    lotSize: 0.04,
    accountMode: "USC",
    usdIdrRate: 16_500,
  });
  assert.equal(stageSlPlus.stage, "SL_PLUS");
  assert.equal(stageSlPlus.recommendedSl, 3603.25); // +0.65R locked
  assert.ok((stageSlPlus.lockedProfitIdr ?? 0) > 0);
});

test("7. Strict WIB (Asia/Jakarta, UTC+7) Midnight Reset Invariants", () => {
  // 2026-12-22 16:59:59 UTC == 2026-12-22 23:59:59 WIB
  const beforeMidnight = new Date("2026-12-22T16:59:59Z");
  assert.equal(getWibDateString(beforeMidnight), "2026-12-22");
  assert.equal(msUntilNextWibMidnight(beforeMidnight), 1000);

  // 2026-12-22 17:00:00 UTC == 2026-12-23 00:00:00 WIB (exact WIB day rollover!)
  const atMidnight = new Date("2026-12-22T17:00:00Z");
  assert.equal(getWibDateString(atMidnight), "2026-12-23");
});

test("8. Hybrid 2-Layer Self-Learning Engine (L2 Online Logistic + Bayesian Shrinkage)", () => {
  const bars = loadRealDataset("okx_xauusd_15m.json") ?? makeSyntheticTrend(400, 1.5);
  const res = analyzeXAUUSD(bars, "15m");
  const samples = extractCompletedMarketSamples(res.signals, "15m");

  const model = calibrateLearningModel({
    marketSamples: samples,
    userTrades: [
      {
        status: "HIT_TP",
        timeframe: "15m",
        signal_entry: 3600,
        actual_mt5_entry: 3600.2,
        realized_pnl_idr: 7500,
        feature_snapshot: {
          htfAligned: 1,
          dxyAligned: 1,
          adxStrength: 0.7,
          rsiZone: 0.85,
          srClearance: 0.9,
          hasSweepOrFvg: 1,
          sessionType: 1,
          setupType: 1,
          timeframe: 0.5,
          sessionName: "LONDON",
          tfLabel: "15m",
        },
      },
    ],
    previousVersion: 1,
  });

  assert.equal(model.version, 2);
  assert.equal(model.user_trades_count, 1);
  assert.equal(model.metrics_summary.avgSlippageUsd, 0.2);

  // All weights must stay tightly regularized in [-1.8, 1.8]
  for (const val of Object.values(model.weights_json.logistic)) {
    assert.ok(val >= -1.8 && val <= 1.8, `Unbounded weight: ${val}`);
  }

  const pred = predictCalibratedProbability(
    {
      htfAligned: 1,
      dxyAligned: 1,
      adxStrength: 0.75,
      rsiZone: 0.9,
      srClearance: 0.9,
      hasSweepOrFvg: 1,
      sessionType: 1,
      setupType: 1,
      timeframe: 0.5,
      sessionName: "LONDON",
      tfLabel: "15m",
    },
    model
  );
  assert.ok(pred.calibratedProb >= 0.18 && pred.calibratedProb <= 0.88);

  // Default state sanity + SimpleAdvice sanity
  const def = createDefaultLearningState();
  assert.equal(def.version, 1);
  assert.equal(getSimpleAdvice(null, null).kind, "WAIT");
});

test("9. PRD v2 3-Mode Native Inputs (USC / IDR / DEMO_USD) & Demo USD Lot Sizing", () => {
  // Custom free USC balance (632 USC -> ~Rp 104.280 at 16.500)
  const uscDef = buildNativeDailyDefaults("USC", 632);
  assert.equal(uscDef.balanceNative, 632);
  assert.ok(uscDef.riskPerTrade >= 20 && uscDef.dailyProfitTarget >= uscDef.dailyLossLimit * 3);
  assert.equal(uscToIdr(632, 16_500), 104_280);

  // Demo USD ($1,000 -> risk $15, loss $35, target $105 = 3:1 asymmetric)
  const demoDef = buildNativeDailyDefaults("DEMO_USD", 1000);
  assert.equal(demoDef.balanceNative, 1000);
  assert.equal(demoDef.riskPerTrade, 15);
  assert.equal(demoDef.dailyLossLimit, 35);
  assert.equal(demoDef.dailyProfitTarget, 105);

  // Demo USD lot sizing: $5 SL, $15 risk budget, 100 oz contract -> 0.03 lot, est risk $15
  const demoSizing = calculateLotSizing({
    accountMode: "DEMO_USD",
    balanceIdr: 16_500_000,
    balanceUsd: 1000,
    usdIdrRate: 16_500,
    lotMode: "DYNAMIC",
    riskPerTradeIdr: 247_500,
    riskPerTradeUsd: 15,
    slDistanceUsd: 5,
    tpDistanceUsd: 11,
  });
  assert.equal(demoSizing.lotSize, 0.03);
  assert.equal(demoSizing.estRiskUsd, 15);
  assert.equal(demoSizing.estRewardUsd, 33);
  assert.equal(demoSizing.blockedByBudget, false);
  assert.equal(demoSizing.standardAccountWarning, null);

  // Demo USD PnL & native currency formatting
  const demoPnl = calculateTradePnl({
    direction: 1,
    entryPrice: 3600,
    exitPrice: 3611,
    lotSize: 0.03,
    accountMode: "DEMO_USD",
    usdIdrRate: 16_500,
    slDistanceUsd: 5,
  });
  assert.equal(demoPnl.pnlUsd, 33);
  assert.equal(formatNativeAmount("DEMO_USD", { usd: 33 }, true), "+$33.00");
  assert.equal(formatNativeAmount("USC", { usc: 125 }, true), "+125 USC");
  assert.equal(formatNativeAmount("IDR", { idr: -8000 }, true), "-Rp 8.000");
});

test("10. WIB Session Countdown Schedule & Intensity Accuracy", () => {
  // 12:20 WIB (05:20 UTC) -> Sesi Asia, London opens in 1 jam 40 menit (14:00 WIB)
  const asia = getWibSessionSchedule(new Date("2026-12-23T05:20:00Z"));
  assert.equal(asia.currentName, "Sesi Asia");
  assert.equal(asia.nextSessionName, "Sesi London");
  assert.equal(asia.countdownText, "1 jam 40 menit");
  assert.equal(asia.nextOpenWibLabel, "14:00 WIB");

  // 21:00 WIB (14:00 UTC) -> Overlap London-NY (OPTIMAL)
  const overlap = getWibSessionSchedule(new Date("2026-12-23T14:00:00Z"));
  assert.equal(overlap.currentName, "Overlap London–NY");
  assert.equal(overlap.intensity, "OPTIMAL");

  // 05:30 WIB (22:30 UTC) -> Jam Rollover
  const rollover = getWibSessionSchedule(new Date("2026-12-22T22:30:00Z"));
  assert.equal(rollover.currentName, "Jam Rollover");
  assert.equal(rollover.nextOpenWibLabel, "08:00 WIB");
});

test("11. Daily Profit Target Slice Guard prevents chasing 1-day target in 1 single plan", () => {
  // User sets $100,000 balance, $10,000 1-day target, and $5,000 risk budget:
  // Without daily target guard, a $25 SL / $55 TP trade would risk $5,000 to chase $11,000 in 1 shot!
  // With dailyProfitTargetUsd: 10_000, single-trade reward MUST stay <= 35% ($3,500) -> ~3 disciplined wins!
  const capped = calculateLotSizing({
    accountMode: "DEMO_USD",
    balanceIdr: 100_000 * 16_500,
    balanceUsd: 100_000,
    usdIdrRate: 16_500,
    lotMode: "DYNAMIC",
    riskPerTradeIdr: 5_000 * 16_500,
    riskPerTradeUsd: 5_000,
    dailyProfitTargetUsd: 10_000,
    slDistanceUsd: 25,
    tpDistanceUsd: 55,
  });
  assert.ok(
    capped.estRewardUsd <= 3_500,
    `Expected single-trade reward <= $3,500 (35% of $10,000 1-day target), got $${capped.estRewardUsd}`
  );
  assert.ok(capped.lotSize < 0.7, `Expected capped lot < 0.70, got ${capped.lotSize}`);
  assert.equal(capped.blockedByBudget, false);
});



