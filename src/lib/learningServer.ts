import {
  calibrateLearningModel,
  createDefaultLearningState,
} from "./learningEngine";
import { fetchSpotCandles } from "./marketData";
import { analyzeXAUUSD, extractCompletedMarketSamples } from "./signalEngine";
import { callAurumDb, isSupabaseConfigured } from "./supabaseServer";
import type {
  LearningWeightsState,
  MarketSignalSample,
  StoredTradePlan,
  Timeframe,
} from "./types";

interface DbLearningResponse {
  weights: LearningWeightsState | null;
  market_samples_count: number;
  user_trades: Partial<StoredTradePlan>[];
  recent_samples: MarketSignalSample[];
}

export type LearningTriggerReason =
  | "SESSION_FINISHED"
  | "TRADE_CLOSED"
  | "SCAN_CHECK";

let lastMarketHarvestMs = 0;
let lastCalibrationMs = 0;

const MARKET_HARVEST_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours for background market sample refresh
const SESSION_FINISH_COOLDOWN_MS = 60 * 1000; // 1 minute dedupe on pause/lock
const TRADE_CLOSED_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes cooldown on urgent trade-driven update

/**
 * Reads active learning state silently. On a fresh database (0 samples),
 * automatically bootstraps Layer 1 from live OKX historical signals once.
 */
export async function getOrBootstrapLearningState(): Promise<{
  state: LearningWeightsState;
  storageMode: "supabase" | "local";
  recentSamplesCount: number;
  userTradesCount: number;
  recentUserTrades: Partial<StoredTradePlan>[];
}> {
  if (!isSupabaseConfigured()) {
    return {
      state: createDefaultLearningState(),
      storageMode: "local",
      recentSamplesCount: 0,
      userTradesCount: 0,
      recentUserTrades: [],
    };
  }

  const db = await callAurumDb<DbLearningResponse>("get_learning");
  if (db.weights && db.market_samples_count > 0) {
    return {
      state: db.weights,
      storageMode: "supabase",
      recentSamplesCount: db.market_samples_count,
      userTradesCount: db.user_trades.length,
      recentUserTrades: db.user_trades,
    };
  }

  return runFullCalibration(true);
}

/**
 * Efficient, 100% automatic event-driven self-learning trigger (zero manual UI button):
 * 1. SESSION_FINISHED (session paused, target hit, or loss limit hit): always learns (1m dedupe).
 * 2. TRADE_CLOSED: triggers immediately if >= 3 new trades accumulated OR performance shift
 *    detected (2 consecutive SLs), protected by 5m cooldown.
 * 3. SCAN_CHECK: silently refreshes market samples at most once every 6 hours.
 */
export async function triggerAutoLearningIfNeeded(
  reason: LearningTriggerReason,
  extraSamples: MarketSignalSample[] = []
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const now = Date.now();
  try {
    if (reason === "SCAN_CHECK") {
      if (now - lastMarketHarvestMs < MARKET_HARVEST_COOLDOWN_MS) return false;
      if (extraSamples.length === 0) return false;
      await callAurumDb("ingest_samples", { samples: extraSamples });
      lastMarketHarvestMs = now;
      await runFullCalibration(false);
      return true;
    }

    if (reason === "SESSION_FINISHED") {
      if (now - lastCalibrationMs < SESSION_FINISH_COOLDOWN_MS) return false;
      const shouldHarvest = now - lastMarketHarvestMs >= 3 * 60 * 60 * 1000;
      await runFullCalibration(shouldHarvest);
      return true;
    }

    // TRADE_CLOSED: check significant new data (>= 3 trades) or regime shift (2 consecutive SL)
    if (now - lastCalibrationMs < TRADE_CLOSED_COOLDOWN_MS) return false;
    const db = await callAurumDb<DbLearningResponse>("get_learning");
    const lastUserCount = db.weights?.user_trades_count ?? 0;
    const newTradesDelta = db.user_trades.length - lastUserCount;
    const recentTwoSl =
      db.user_trades.length >= 2 &&
      db.user_trades[0]?.status === "HIT_SL" &&
      db.user_trades[1]?.status === "HIT_SL";

    if (newTradesDelta >= 3 || recentTwoSl || !db.weights) {
      await runFullCalibration(false);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function runFullCalibration(harvestMarket: boolean): Promise<{
  state: LearningWeightsState;
  storageMode: "supabase";
  recentSamplesCount: number;
  userTradesCount: number;
  recentUserTrades: Partial<StoredTradePlan>[];
}> {
  if (harvestMarket) {
    const freshSamples = await harvestFreshMarketSamples();
    if (freshSamples.length > 0) {
      await callAurumDb("ingest_samples", { samples: freshSamples }).catch(() => {});
    }
    lastMarketHarvestMs = Date.now();
  }

  const updated = await callAurumDb<DbLearningResponse>("get_learning");
  const calibrated = calibrateLearningModel({
    marketSamples: updated.recent_samples,
    userTrades: updated.user_trades,
    previousVersion: updated.weights?.version ?? 0,
  });

  const saved = await callAurumDb<{ weights: LearningWeightsState }>("save_learning", {
    version: calibrated.version,
    weights_json: calibrated.weights_json,
    market_samples_count: updated.market_samples_count,
    user_trades_count: updated.user_trades.length,
    metrics_summary: calibrated.metrics_summary,
  });

  lastCalibrationMs = Date.now();
  return {
    state: saved.weights ?? calibrated,
    storageMode: "supabase",
    recentSamplesCount: updated.market_samples_count,
    userTradesCount: updated.user_trades.length,
    recentUserTrades: updated.user_trades,
  };
}

export async function harvestFreshMarketSamples(): Promise<MarketSignalSample[]> {
  const tfs: Timeframe[] = ["15m", "1H", "4H"];
  const settled = await Promise.allSettled(
    tfs.map(async (tf) => {
      const { candles } = await fetchSpotCandles(tf, 480);
      const res = analyzeXAUUSD(candles, tf);
      return extractCompletedMarketSamples(res.signals, tf);
    })
  );
  const all: MarketSignalSample[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled") all.push(...r.value);
  }
  return all;
}
