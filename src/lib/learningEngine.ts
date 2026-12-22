import type {
  LearningMetricsSummary,
  LearningWeightsState,
  LogisticWeights,
  MarketSignalSample,
  PersonalBucketStat,
  PersonalCalibrationState,
  SignalFeatureSnapshot,
  StoredTradePlan,
} from "./types";
import { getWibIsoTimestamp } from "./wibTime";

/**
 * Domain-informed L2 regularization priors for QUANT V4 Online Logistic Regression.
 * Keeps online weight updates stable and prevents overfitting on small sample counts.
 */
export const DEFAULT_LOGISTIC_PRIORS: LogisticWeights = {
  bias: -0.15,
  htfAligned: 0.45,
  dxyAligned: 0.2,
  adxStrength: 0.35,
  rsiZone: 0.25,
  srClearance: 0.3,
  hasSweepOrFvg: 0.4,
  sessionType: 0.3,
  setupType: 0.15,
  timeframe: 0.1,
};

export function createDefaultLearningState(): LearningWeightsState {
  return {
    id: 1,
    version: 1,
    weights_json: {
      logistic: { ...DEFAULT_LOGISTIC_PRIORS },
      personal: {
        bySession: {},
        byTimeframe: {},
        avgSlippageUsd: 0,
        totalTrades: 0,
        winRatePct: 0,
      },
    },
    market_samples_count: 0,
    user_trades_count: 0,
    last_calibrated_at_wib: getWibIsoTimestamp(),
    metrics_summary: {
      marketWinRatePct: 0,
      personalWinRatePct: 0,
      brierScore: 0.25,
      bestSession: null,
      bestTimeframe: null,
      avgSlippageUsd: 0,
      accuracyTrend: [],
    },
  };
}

function sigmoid(z: number): number {
  const clamped = Math.max(-10, Math.min(10, z));
  return 1 / (1 + Math.exp(-clamped));
}

function clampWeight(w: number): number {
  return Math.round(Math.max(-1.8, Math.min(1.8, w)) * 10000) / 10000;
}

/**
 * Layer 1 prediction: Online Logistic Regression probability of a positive trade outcome.
 */
export function predictMarketProbability(
  f: SignalFeatureSnapshot,
  weights: LogisticWeights = DEFAULT_LOGISTIC_PRIORS
): number {
  const z =
    weights.bias +
    weights.htfAligned * (f.htfAligned ?? 0) +
    weights.dxyAligned * (f.dxyAligned ?? 0) +
    weights.adxStrength * (f.adxStrength ?? 0.5) +
    weights.rsiZone * (f.rsiZone ?? 0.5) +
    weights.srClearance * (f.srClearance ?? 0.5) +
    weights.hasSweepOrFvg * (f.hasSweepOrFvg ?? 0) +
    weights.sessionType * (f.sessionType ?? 0.5) +
    weights.setupType * (f.setupType ?? 0.5) +
    weights.timeframe * (f.timeframe ?? 0.5);

  const p = sigmoid(z);
  return Math.round(Math.max(0.18, Math.min(0.88, p)) * 1000) / 1000;
}

/**
 * Layer 2 prediction: Bayesian-shrunk combination of Layer 1 market probability
 * and personal MT5 execution history (session + timeframe calibration).
 * Prior pseudo-count m = 8 ensures safety when user trade count is small.
 */
export function predictCalibratedProbability(
  f: SignalFeatureSnapshot,
  state?: LearningWeightsState | null
): {
  marketProb: number;
  calibratedProb: number;
  personalWeight: number;
} {
  const logistic = state?.weights_json?.logistic ?? DEFAULT_LOGISTIC_PRIORS;
  const personal = state?.weights_json?.personal;
  const marketProb = predictMarketProbability(f, logistic);

  if (!personal || personal.totalTrades === 0) {
    return { marketProb, calibratedProb: marketProb, personalWeight: 0 };
  }

  const PRIOR_STRENGTH = 8; // Bayesian shrinkage pseudo-observations
  const sessBucket = f.sessionName ? personal.bySession[f.sessionName] : undefined;
  const tfBucket = f.tfLabel ? personal.byTimeframe[f.tfLabel] : undefined;

  let wins = 0;
  let total = 0;
  if (sessBucket) {
    wins += sessBucket.wins;
    total += sessBucket.total;
  }
  if (tfBucket) {
    wins += tfBucket.wins;
    total += tfBucket.total;
  }

  if (total === 0) {
    // Fall back gently to overall personal calibration
    const overallN = personal.totalTrades;
    const overallWins = (personal.winRatePct / 100) * overallN;
    const shrunk =
      (PRIOR_STRENGTH * marketProb + overallWins) / (PRIOR_STRENGTH + overallN);
    return {
      marketProb,
      calibratedProb: Math.round(Math.max(0.18, Math.min(0.88, shrunk)) * 1000) / 1000,
      personalWeight: Math.round((overallN / (PRIOR_STRENGTH + overallN)) * 100) / 100,
    };
  }

  const shrunkProb = (PRIOR_STRENGTH * marketProb + wins) / (PRIOR_STRENGTH + total);
  return {
    marketProb,
    calibratedProb: Math.round(Math.max(0.18, Math.min(0.88, shrunkProb)) * 1000) / 1000,
    personalWeight: Math.round((total / (PRIOR_STRENGTH + total)) * 100) / 100,
  };
}

/**
 * Layer 1 + Layer 2 Walk-Forward Online Calibration.
 * Runs Online Logistic Regression with L2 regularization toward priors over market samples,
 * then builds Layer 2 personal MT5 execution stats with Bayesian shrinkage.
 */
export function calibrateLearningModel(params: {
  marketSamples: MarketSignalSample[];
  userTrades: Partial<StoredTradePlan>[];
  previousVersion?: number;
}): LearningWeightsState {
  const w: LogisticWeights = { ...DEFAULT_LOGISTIC_PRIORS };
  const L2_LAMBDA = 0.08;
  const BASE_LR = 0.075;

  // Sort chronologically (oldest -> newest) for true walk-forward online updates
  const ordered = [...params.marketSamples].sort((a, b) =>
    a.recorded_at_wib.localeCompare(b.recorded_at_wib)
  );

  let brierSum = 0;
  let marketWins = 0;
  const trend: { step: number; winRate: number }[] = [];
  let rollingWinWindow: number[] = [];

  for (let idx = 0; idx < ordered.length; idx++) {
    const s = ordered[idx];
    const f = s.feature_snapshot;
    if (!f) continue;

    // Target label: TP = 1.0, BE/SL+ = 0.62 (capital protected/small gain), SL = 0.0
    const y = s.outcome === "TP" ? 1.0 : s.outcome === "BE" ? 0.62 : 0.0;
    const isWin = s.realized_r > 0 || s.outcome === "TP";
    if (isWin) marketWins++;

    const pHat = predictMarketProbability(f, w);
    brierSum += (y - pHat) ** 2;

    const lr = BASE_LR / (1 + idx / 80);
    const err = y - pHat;

    w.bias = clampWeight(
      w.bias + lr * (err - L2_LAMBDA * (w.bias - DEFAULT_LOGISTIC_PRIORS.bias))
    );
    w.htfAligned = clampWeight(
      w.htfAligned +
        lr *
          (err * (f.htfAligned ?? 0) -
            L2_LAMBDA * (w.htfAligned - DEFAULT_LOGISTIC_PRIORS.htfAligned))
    );
    w.dxyAligned = clampWeight(
      w.dxyAligned +
        lr *
          (err * (f.dxyAligned ?? 0) -
            L2_LAMBDA * (w.dxyAligned - DEFAULT_LOGISTIC_PRIORS.dxyAligned))
    );
    w.adxStrength = clampWeight(
      w.adxStrength +
        lr *
          (err * (f.adxStrength ?? 0.5) -
            L2_LAMBDA * (w.adxStrength - DEFAULT_LOGISTIC_PRIORS.adxStrength))
    );
    w.rsiZone = clampWeight(
      w.rsiZone +
        lr *
          (err * (f.rsiZone ?? 0.5) -
            L2_LAMBDA * (w.rsiZone - DEFAULT_LOGISTIC_PRIORS.rsiZone))
    );
    w.srClearance = clampWeight(
      w.srClearance +
        lr *
          (err * (f.srClearance ?? 0.5) -
            L2_LAMBDA * (w.srClearance - DEFAULT_LOGISTIC_PRIORS.srClearance))
    );
    w.hasSweepOrFvg = clampWeight(
      w.hasSweepOrFvg +
        lr *
          (err * (f.hasSweepOrFvg ?? 0) -
            L2_LAMBDA * (w.hasSweepOrFvg - DEFAULT_LOGISTIC_PRIORS.hasSweepOrFvg))
    );
    w.sessionType = clampWeight(
      w.sessionType +
        lr *
          (err * (f.sessionType ?? 0.5) -
            L2_LAMBDA * (w.sessionType - DEFAULT_LOGISTIC_PRIORS.sessionType))
    );
    w.setupType = clampWeight(
      w.setupType +
        lr *
          (err * (f.setupType ?? 0.5) -
            L2_LAMBDA * (w.setupType - DEFAULT_LOGISTIC_PRIORS.setupType))
    );
    w.timeframe = clampWeight(
      w.timeframe +
        lr *
          (err * (f.timeframe ?? 0.5) -
            L2_LAMBDA * (w.timeframe - DEFAULT_LOGISTIC_PRIORS.timeframe))
    );

    rollingWinWindow.push(isWin ? 1 : 0);
    if (rollingWinWindow.length > 20) rollingWinWindow = rollingWinWindow.slice(-20);
    if ((idx + 1) % Math.max(1, Math.floor(ordered.length / 10)) === 0 || idx === ordered.length - 1) {
      const wr =
        (rollingWinWindow.reduce((a, b) => a + b, 0) / rollingWinWindow.length) * 100;
      trend.push({ step: idx + 1, winRate: Math.round(wr * 10) / 10 });
    }
  }

  // Layer 2: Personal MT5 execution calibration (plus gentle 1.5x weighted SGD reinforcement!)
  const bySession: Record<string, PersonalBucketStat> = {};
  const byTimeframe: Record<string, PersonalBucketStat> = {};
  let userWins = 0;
  let userCount = 0;
  let slippageSum = 0;
  let slippageCount = 0;

  for (const t of params.userTrades) {
    if (
      !t.status ||
      !["HIT_TP", "HIT_SL_PLUS", "HIT_SL", "CLOSED_MANUAL"].includes(t.status)
    ) {
      continue;
    }
    userCount++;
    const pnl = Number(t.realized_pnl_idr ?? 0);
    const isWin = t.status === "HIT_TP" || t.status === "HIT_SL_PLUS" || pnl > 0;
    if (isWin) userWins++;

    if (
      typeof t.actual_mt5_entry === "number" &&
      typeof t.signal_entry === "number" &&
      t.actual_mt5_entry > 0
    ) {
      slippageSum += Math.abs(t.actual_mt5_entry - t.signal_entry);
      slippageCount++;
    }

    const snap = (t.feature_snapshot ?? {}) as Partial<SignalFeatureSnapshot>;
    const sessKey = snap.sessionName ?? "UMUM";
    const tfKey = t.timeframe ?? snap.tfLabel ?? "15m";
    const rApprox =
      t.status === "HIT_TP"
        ? 2.2
        : t.status === "HIT_SL_PLUS"
          ? 0.65
          : t.status === "HIT_SL"
            ? -1.0
            : pnl >= 0
              ? 0.5
              : -0.5;

    if (!bySession[sessKey]) bySession[sessKey] = { wins: 0, total: 0, avgR: 0 };
    bySession[sessKey].total += 1;
    if (isWin) bySession[sessKey].wins += 1;
    bySession[sessKey].avgR =
      Math.round(
        ((bySession[sessKey].avgR * (bySession[sessKey].total - 1) + rApprox) /
          bySession[sessKey].total) *
          100
      ) / 100;

    if (!byTimeframe[tfKey]) byTimeframe[tfKey] = { wins: 0, total: 0, avgR: 0 };
    byTimeframe[tfKey].total += 1;
    if (isWin) byTimeframe[tfKey].wins += 1;
    byTimeframe[tfKey].avgR =
      Math.round(
        ((byTimeframe[tfKey].avgR * (byTimeframe[tfKey].total - 1) + rApprox) /
          byTimeframe[tfKey].total) *
          100
      ) / 100;

    // Gentle L2-regularized personal calibration step on logistic weights when feature snapshot is valid
    if (typeof snap.htfAligned === "number") {
      const fullSnap = snap as SignalFeatureSnapshot;
      const yUser = t.status === "HIT_TP" ? 1.0 : t.status === "HIT_SL_PLUS" ? 0.72 : pnl > 0 ? 0.6 : 0.0;
      const pHat = predictMarketProbability(fullSnap, w);
      const err = yUser - pHat;
      const uLr = 0.04;
      w.bias = clampWeight(w.bias + uLr * (err - L2_LAMBDA * (w.bias - DEFAULT_LOGISTIC_PRIORS.bias)));
      w.htfAligned = clampWeight(w.htfAligned + uLr * (err * fullSnap.htfAligned - L2_LAMBDA * (w.htfAligned - DEFAULT_LOGISTIC_PRIORS.htfAligned)));
      w.hasSweepOrFvg = clampWeight(w.hasSweepOrFvg + uLr * (err * (fullSnap.hasSweepOrFvg ?? 0) - L2_LAMBDA * (w.hasSweepOrFvg - DEFAULT_LOGISTIC_PRIORS.hasSweepOrFvg)));
      w.sessionType = clampWeight(w.sessionType + uLr * (err * (fullSnap.sessionType ?? 0.5) - L2_LAMBDA * (w.sessionType - DEFAULT_LOGISTIC_PRIORS.sessionType)));
    }
  }

  // Pick strongest session & timeframe across combined market + personal stats
  const sessionStats: Record<string, { wins: number; total: number }> = {};
  const tfStats: Record<string, { wins: number; total: number }> = {};

  for (const s of ordered) {
    const sk = s.session_name || "LONDON";
    const tk = s.timeframe || "15m";
    const win = s.realized_r > 0 || s.outcome === "TP" ? 1 : 0;
    if (!sessionStats[sk]) sessionStats[sk] = { wins: 0, total: 0 };
    sessionStats[sk].total += 1;
    sessionStats[sk].wins += win;

    if (!tfStats[tk]) tfStats[tk] = { wins: 0, total: 0 };
    tfStats[tk].total += 1;
    tfStats[tk].wins += win;
  }
  // Blend user trades with 2x weight for personal relevance
  for (const [k, v] of Object.entries(bySession)) {
    if (!sessionStats[k]) sessionStats[k] = { wins: 0, total: 0 };
    sessionStats[k].total += v.total * 2;
    sessionStats[k].wins += v.wins * 2;
  }
  for (const [k, v] of Object.entries(byTimeframe)) {
    if (!tfStats[k]) tfStats[k] = { wins: 0, total: 0 };
    tfStats[k].total += v.total * 2;
    tfStats[k].wins += v.wins * 2;
  }

  const pickBest = (map: Record<string, { wins: number; total: number }>): string | null => {
    let bestKey: string | null = null;
    let bestScore = -1;
    for (const [k, v] of Object.entries(map)) {
      if (v.total < 2) continue;
      // Bayesian lower-bound adjusted rate so 1/1 doesn't beat 15/20
      const shrunk = (v.wins + 2.5) / (v.total + 5);
      if (shrunk > bestScore) {
        bestScore = shrunk;
        bestKey = k;
      }
    }
    return bestKey;
  };

  const marketWinRatePct =
    ordered.length > 0 ? Math.round((1000 * marketWins) / ordered.length) / 10 : 0;
  const personalWinRatePct =
    userCount > 0 ? Math.round((1000 * userWins) / userCount) / 10 : 0;
  const avgSlippageUsd =
    slippageCount > 0 ? Math.round((slippageSum / slippageCount) * 100) / 100 : 0;

  const personal: PersonalCalibrationState = {
    bySession,
    byTimeframe,
    avgSlippageUsd,
    totalTrades: userCount,
    winRatePct: personalWinRatePct,
  };

  const metrics: LearningMetricsSummary = {
    marketWinRatePct,
    personalWinRatePct,
    brierScore:
      ordered.length > 0 ? Math.round((brierSum / ordered.length) * 1000) / 1000 : 0.25,
    bestSession: pickBest(sessionStats),
    bestTimeframe: pickBest(tfStats),
    avgSlippageUsd,
    accuracyTrend: trend,
  };

  return {
    id: 1,
    version: (params.previousVersion ?? 0) + 1,
    weights_json: {
      logistic: w,
      personal,
    },
    market_samples_count: ordered.length,
    user_trades_count: userCount,
    last_calibrated_at_wib: getWibIsoTimestamp(),
    metrics_summary: metrics,
  };
}
