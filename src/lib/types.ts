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
  slDistanceUsd: number;
  confidence: number;
  outcome?: "TP3" | "TP2_TRAIL" | "BE" | "SL" | "OPEN" | "TIME";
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
