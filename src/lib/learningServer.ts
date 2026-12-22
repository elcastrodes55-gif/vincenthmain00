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

let lastAutoSyncMs = 0;

/**
 * Fetches active learning state from Supabase.
 * If database has 0 market samples yet (fresh deployment), automatically bootstraps
 * Layer 1 online learning from real OKX historical XAU-USD candles (15m, 1H, 4H) so
 * self-learning is active from Day 1!
 */
export async function getOrBootstrapLearningState(
  forceRefreshSamples = false
): Promise<{
  state: LearningWeightsState;
  storageMode: "supabase" | "local";
  recentSamplesCount: number;
  userTradesCount: number;
  recentUserTrades: Partial<StoredTradePlan>[];
}> {
  if (!isSupabaseConfigured()) {
    // Local fallback: still run real Layer-1 learning on live OKX data if requested
    if (forceRefreshSamples) {
      const samples = await harvestFreshMarketSamples();
      const calibrated = calibrateLearningModel({
        marketSamples: samples,
        userTrades: [],
        previousVersion: 0,
      });
      return {
        state: calibrated,
        storageMode: "local",
        recentSamplesCount: samples.length,
        userTradesCount: 0,
        recentUserTrades: [],
      };
    }
    return {
      state: createDefaultLearningState(),
      storageMode: "local",
      recentSamplesCount: 0,
      userTradesCount: 0,
      recentUserTrades: [],
    };
  }

  const db = await callAurumDb<DbLearningResponse>("get_learning");
  const shouldHarvest =
    forceRefreshSamples ||
    db.market_samples_count === 0 ||
    !db.weights;

  if (!shouldHarvest && db.weights) {
    return {
      state: db.weights,
      storageMode: "supabase",
      recentSamplesCount: db.market_samples_count,
      userTradesCount: db.user_trades.length,
      recentUserTrades: db.user_trades,
    };
  }

  // Harvest real completed QUANT V4 signals across 15m, 1H, 4H and ingest with dedupe
  const freshSamples = await harvestFreshMarketSamples();
  if (freshSamples.length > 0) {
    await callAurumDb("ingest_samples", { samples: freshSamples }).catch(() => {});
  }

  // Re-fetch combined rolling window + user trades and calibrate
  const updated = await callAurumDb<DbLearningResponse>("get_learning");
  const samplesForModel =
    updated.recent_samples.length > 0 ? updated.recent_samples : freshSamples;
  const calibrated = calibrateLearningModel({
    marketSamples: samplesForModel,
    userTrades: updated.user_trades,
    previousVersion: updated.weights?.version ?? 0,
  });

  const saved = await callAurumDb<{ weights: LearningWeightsState }>("save_learning", {
    version: calibrated.version,
    weights_json: calibrated.weights_json,
    market_samples_count: updated.market_samples_count || samplesForModel.length,
    user_trades_count: updated.user_trades.length,
    metrics_summary: calibrated.metrics_summary,
  });

  lastAutoSyncMs = Date.now();
  return {
    state: saved.weights ?? calibrated,
    storageMode: "supabase",
    recentSamplesCount: updated.market_samples_count || samplesForModel.length,
    userTradesCount: updated.user_trades.length,
    recentUserTrades: updated.user_trades,
  };
}

/**
 * Recalibrates Layer 1 + Layer 2 weights after a user closes a manual MT5 trade,
 * or periodically when new completed market signals appear.
 */
export async function recalibrateWithUserTrades(
  extraSamples: MarketSignalSample[] = []
): Promise<LearningWeightsState | null> {
  if (!isSupabaseConfigured()) return null;

  try {
    if (extraSamples.length > 0 && Date.now() - lastAutoSyncMs > 10 * 60 * 1000) {
      await callAurumDb("ingest_samples", { samples: extraSamples });
      lastAutoSyncMs = Date.now();
    }

    const db = await callAurumDb<DbLearningResponse>("get_learning");
    const calibrated = calibrateLearningModel({
      marketSamples: db.recent_samples,
      userTrades: db.user_trades,
      previousVersion: db.weights?.version ?? 0,
    });

    const saved = await callAurumDb<{ weights: LearningWeightsState }>("save_learning", {
      version: calibrated.version,
      weights_json: calibrated.weights_json,
      market_samples_count: db.market_samples_count,
      user_trades_count: db.user_trades.length,
      metrics_summary: calibrated.metrics_summary,
    });

    return saved.weights ?? calibrated;
  } catch {
    return null;
  }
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
