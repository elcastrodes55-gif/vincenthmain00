export type Timeframe = "1m" | "5m" | "15m" | "30m" | "1H" | "4H" | "1D";

export interface Candle {
  /** Unix timestamp in seconds (UTC) */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type MarketBias = "BULLISH" | "BEARISH" | "SIDEWAYS";
export type SignalAction = "BUY" | "SELL" | "WAIT";
export type SignalSetupType = "PULLBACK" | "BOS" | "STANDBY";
export type SignalGrade = "A+" | "A" | "B";

export interface SRZone {
  id: string;
  type: "SUPPORT" | "RESISTANCE";
  /** Lower bound of price band */
  low: number;
  /** Upper bound of price band */
  high: number;
  /** Weighted midpoint of price band */
  mid: number;
  /** Number of confirmed swing pivot touches */
  touches: number;
  /** 1..100 strength score combining touch count, recency, and round-level confluence */
  strength: number;
  strengthLabel: "KUAT" | "SEDANG" | "MINOR";
  /** Distance from live price in USD */
  distanceUsd: number;
  /** Distance in XAUUSD pips (1 pip = $0.10) */
  distancePips: number;
  /** True if zone aligns with psychological $50/$100 level */
  isPsychological: boolean;
  /** Last bar timestamp when zone was tested */
  lastTouchedTime: number;
  /** Label rendered on chart right edge, e.g. R1, S1 */
  label: string;
}

/** Compact normalized feature snapshot (<= 500 bytes JSON) for QUANT V4 & Self-Learning */
export interface SignalFeatureSnapshot {
  /** +1 aligned with HTF (4H/1D), 0 neutral, -1 opposing */
  htfAligned: number;
  /** +1 aligned with DXY gold impact, 0 neutral, -1 opposing */
  dxyAligned: number;
  /** Normalized ADX strength 0..1 */
  adxStrength: number;
  /** Normalized RSI optimality 0..1 */
  rsiZone: number;
  /** Normalized clearance to nearest strong opposing S/R (0..1, capped at 3R) */
  srClearance: number;
  /** 1 if liquidity sweep or FVG retest confirmed, else 0 */
  hasSweepOrFvg: number;
  /** 1 = killzone (London / NY Overlap), 0.5 = NY, 0 = Asia/Rollover */
  sessionType: number;
  /** 1 = PULLBACK, 0 = BOS */
  setupType: number;
  /** 0.25 (5m), 0.5 (15m), 0.75 (1H), 1.0 (4H/1D) */
  timeframe: number;
  /** Optional readable metadata tags */
  hasSweep?: boolean;
  hasFvg?: boolean;
  hasOpposingRsiDiv?: boolean;
  sessionName?: string;
  tfLabel?: Timeframe;
}

export interface TradePlan {
  action: SignalAction;
  /** Whether a live confirmed trigger fired on the most recent closed bars or if this is a standby limit/breakout plan */
  status: "ACTIVE_SIGNAL" | "STANDBY_PLAN";
  setupType: SignalSetupType;
  setupNameId: string;
  direction: 1 | -1 | 0;
  entry: number;
  entryZoneLow: number;
  entryZoneHigh: number;
  stopLoss: number;
  slDistanceUsd: number;
  slDistancePips: number;
  tp1: number;
  tp2: number;
  tp3: number;
  rrTp1: number;
  rrTp2: number;
  rrTp3: number;
  /** QUANT V4 Single TP target (2.0R - 2.5R, snapped cleanly before strong S/R) */
  singleTp: number;
  singleTpR: number;
  grade: SignalGrade;
  /** Learning-calibrated win probability (0..1) */
  calibratedProb?: number;
  /** Active V4 confluence reasons (plain Indonesian) */
  v4Badges?: string[];
  v4Features?: SignalFeatureSnapshot;
  /** Non-null if live spread guard withheld entry */
  spreadBlocked?: string | null;
  slReason: string;
  tpReason: string;
  srWarning: string | null;
  signalTime: number;
  confidence: number;
}

export interface HistoricalSignal {
  id: string;
  barIndex: number;
  time: number;
  action: "BUY" | "SELL";
  setupType: "PULLBACK" | "BOS";
  entry: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  singleTp?: number;
  singleTpR?: number;
  grade?: SignalGrade;
  slDistanceUsd: number;
  confidence: number;
  featureSnapshot?: SignalFeatureSnapshot;
  outcome?: "TP3" | "TP2_TRAIL" | "TP" | "SL_PLUS" | "BE" | "SL" | "OPEN" | "TIME";
  realizedR?: number;
  exitTime?: number;
}

export interface StructureEvent {
  time: number;
  price: number;
  type: "BOS_BULL" | "BOS_BEAR" | "CHOCH_BULL" | "CHOCH_BEAR";
  label: string;
}

export interface BacktestMetrics {
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  tp1HitRate: number;
  profitFactor: number;
  totalR: number;
  expectancyR: number;
  maxDrawdownR: number;
  sharpe: number;
  spreadAssumedUsd: number;
  equityCurve: { time: number; r: number }[];
  recentTrades: HistoricalSignal[];
}

export interface IndicatorSnapshot {
  price: number;
  ema9: number | null;
  ema21: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  adx14: number | null;
  plusDi: number | null;
  minusDi: number | null;
  atr14: number | null;
  atrRatio: number | null;
  macdHist: number | null;
}

export interface MtfBiasItem {
  timeframe: Timeframe;
  bias: MarketBias;
  adx: number;
  rsi: number;
  priceVsEma50Pct: number;
}

export interface LiveQuote {
  symbol: "XAU/USD";
  price: number;
  bid: number;
  ask: number;
  spreadUsd: number;
  spreadPips: number;
  open24h: number;
  high24h: number;
  low24h: number;
  changeUsd: number;
  changePct: number;
  timestampMs: number;
  primarySource: string;
  session: {
    name: "ASIA" | "LONDON" | "NY OVERLAP" | "NEW YORK" | "ROLLOVER";
    labelId: string;
    isKillzone: boolean;
  };
  macro: {
    dxyPrice: number | null;
    dxyChangePct: number | null;
    dxyGoldImpact: "BULLISH_GOLD" | "BEARISH_GOLD" | "NEUTRAL";
    us10yYield: number | null;
    us10yChangePct?: number | null;
    usdIdrRate?: number | null;
  };
  feedAudit: {
    okxSpot: number | null;
    swissquoteMid: number | null;
    goldApiSpot: number | null;
    maxDeltaUsd: number | null;
    auditStatus: "VERIFIED" | "DEGRADED";
  };
}

export interface OverlayVisibility {
  srZones: boolean;
  tradePlan: boolean;
  signals: boolean;
  emas: boolean;
}

export interface AnalysisResult {
  timeframe: Timeframe;
  engineVersion?: "QUANT_V3" | "QUANT_V4";
  updatedAt: number;
  bias: MarketBias;
  biasStrength: number; // 0..100
  regimeLabel: string;
  indicators: IndicatorSnapshot;
  emaSeries: {
    ema21: { time: number; value: number }[];
    ema50: { time: number; value: number }[];
    ema200: { time: number; value: number }[];
  };
  supportZones: SRZone[];
  resistanceZones: SRZone[];
  tradePlan: TradePlan;
  signals: HistoricalSignal[];
  structureEvents: StructureEvent[];
  rationale: string[];
  backtest: BacktestMetrics;
}

// === QUANT V4 GUIDED SEQUENTIAL TRADING, WIB SESSION, LOT SIZING & SELF-LEARNING ===

export type AccountMode = "USC" | "IDR" | "DEMO_USD";
export type LotMode = "DYNAMIC" | "FIXED_001";
export type SessionStatus =
  | "ACTIVE"
  | "PAUSED"
  | "LOCKED_TARGET"
  | "LOCKED_LOSS"
  | "CLOSED_MANUAL";
export type PlanStatus =
  | "PENDING"
  | "EXECUTING"
  | "HIT_TP"
  | "HIT_SL_PLUS"
  | "HIT_SL"
  | "CLOSED_MANUAL"
  | "SKIPPED";

export interface DailySessionRecord {
  id: string;
  session_date_wib: string; // YYYY-MM-DD (Asia/Jakarta)
  account_mode: AccountMode;
  starting_balance_idr: number;
  starting_balance_usc: number;
  starting_balance_usd?: number;
  usd_idr_rate: number;
  cent_contract_oz: number;
  lot_mode: LotMode;
  risk_per_trade_idr: number;
  daily_profit_target_idr: number;
  daily_loss_limit_idr: number;
  risk_per_trade_native?: number | null;
  daily_profit_target_native?: number | null;
  daily_loss_limit_native?: number | null;
  total_plans_generated: number;
  total_executed: number;
  total_skipped: number;
  count_tp: number;
  count_sl_plus: number;
  count_sl: number;
  net_pnl_idr: number;
  net_pnl_usc: number;
  net_pnl_usd?: number;
  status: SessionStatus;
  locked_at_wib: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface StoredTradePlan {
  id: string;
  session_id: string;
  session_date_wib: string;
  plan_number: number;
  created_at_wib: string;
  timeframe: Timeframe;
  action: "BUY" | "SELL";
  setup_type: string;
  grade: SignalGrade;
  confidence: number;
  lot_size: number;
  signal_entry: number;
  actual_mt5_entry: number | null;
  stop_loss: number;
  take_profit: number;
  sl_distance_usd: number;
  est_risk_idr: number;
  est_reward_idr: number;
  est_risk_usd?: number | null;
  est_reward_usd?: number | null;
  sl_plus_reached: boolean;
  status: PlanStatus;
  realized_pnl_idr: number | null;
  realized_pnl_usc: number | null;
  realized_pnl_usd?: number | null;
  feature_snapshot: SignalFeatureSnapshot | Record<string, unknown>;
  entered_at_wib: string | null;
  closed_at_wib: string | null;
}

export interface LogisticWeights {
  bias: number;
  htfAligned: number;
  dxyAligned: number;
  adxStrength: number;
  rsiZone: number;
  srClearance: number;
  hasSweepOrFvg: number;
  sessionType: number;
  setupType: number;
  timeframe: number;
}

export interface PersonalBucketStat {
  wins: number;
  total: number;
  avgR: number;
}

export interface PersonalCalibrationState {
  bySession: Record<string, PersonalBucketStat>;
  byTimeframe: Record<string, PersonalBucketStat>;
  avgSlippageUsd: number;
  totalTrades: number;
  winRatePct: number;
}

export interface LearningMetricsSummary {
  marketWinRatePct: number;
  personalWinRatePct: number;
  brierScore: number;
  bestSession: string | null;
  bestTimeframe: string | null;
  avgSlippageUsd: number;
  accuracyTrend: { step: number; winRate: number }[];
}

export interface LearningWeightsState {
  id: number;
  version: number;
  weights_json: {
    logistic: LogisticWeights;
    personal: PersonalCalibrationState;
  };
  market_samples_count: number;
  user_trades_count: number;
  last_calibrated_at_wib: string;
  metrics_summary: LearningMetricsSummary;
}

export interface MarketSignalSample {
  signal_hash: string;
  timeframe: Timeframe;
  session_name: string;
  feature_snapshot: SignalFeatureSnapshot;
  outcome: "TP" | "SL" | "BE";
  realized_r: number;
  recorded_at_wib: string;
}

export type SlPlusStage = "HOLD" | "BE_PLUS" | "SL_PLUS";

export interface SlPlusGuidance {
  stage: SlPlusStage;
  currentR: number;
  floatingPnlIdr: number;
  floatingPnlUsc: number;
  badgeText: string;
  headline: string;
  detail: string;
  recommendedSl: number | null;
  lockedProfitIdr: number | null;
  lockedProfitUsc: number | null;
  hitAlert: "TP" | "SL_PLUS" | "SL" | null;
  hitAlertMessage: string | null;
}

export interface GuidedScanCandidate {
  timeframe: Timeframe;
  timeframeLabelId: string;
  action: "BUY" | "SELL";
  setupType: "PULLBACK" | "BOS";
  setupNameId: string;
  grade: SignalGrade;
  confidence: number;
  calibratedProb: number;
  score: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  slDistanceUsd: number;
  tpDistanceUsd: number;
  rrRatio: number;
  signalTime: number;
  badges: string[];
  featureSnapshot: SignalFeatureSnapshot;
  candles: Candle[];
  analysis: AnalysisResult;
}

export interface GuidedScanResponse {
  scannedAtWib: string;
  scanDurationMs: number;
  quote: LiveQuote;
  mtfConfluence: MtfBiasItem[];
  readiness: {
    sessionName: string;
    sessionLabelId: string;
    isKillzone: boolean;
    spreadStatus: "NORMAL" | "WIDE";
    spreadLabelId: string;
    macroTrend: MarketBias;
    macroLabelId: string;
    dxyLabelId: string;
    readyToTrade: boolean;
    blockReason: string | null;
  };
  bestCandidate: GuidedScanCandidate | null;
  waitReason: string | null;
  timeframeSummaries: {
    timeframe: Timeframe;
    bias: MarketBias;
    status: "SIGNAL" | "WAIT";
    reason: string;
  }[];
  learningInfo: {
    marketSamplesCount: number;
    userTradesCount: number;
    version: number;
  };
}
