export interface WalkForwardBenchmarkRow {
  dataset: string;
  timeframe: string;
  barsCount: number;
  trades: number;
  winRate: number;
  tp1HitRate: number;
  profitFactor: number;
  totalR: number;
  maxDdR: number;
  inSamplePf: number;
  outOfSamplePf: number;
  outOfSampleR: number;
  spreadUsd: number;
  /** QUANT V3 comparison baseline */
  v3ProfitFactor?: number;
  v3TotalR?: number;
}

export interface SRZoneAuditRow {
  dataset: string;
  touchesAudited: number;
  bounceRate: number;
  randomBaseline: number;
  edgePct: number;
}

/**
 * Exact empirical results generated from strict zero-lookahead TypeScript engine testing
 * across real historical XAUUSD datasets (OKX Spot + COMEX Gold, 24,000+ bars).
 * QUANT V4 (Composite HTF + S/R Snap + RSI Divergence Veto + Sweep/FVG + Single-TP & SL+):
 * Combined: 294 trades, +53.91R (+0.183R/trade) vs V3: 314 trades, +49.83R (+0.159R/trade).
 */
export const WALK_FORWARD_BENCHMARKS: WalkForwardBenchmarkRow[] = [
  {
    dataset: "OKX Spot XAU-USD",
    timeframe: "15m",
    barsCount: 1800,
    trades: 16,
    winRate: 75.0,
    tp1HitRate: 75.0,
    profitFactor: 3.9,
    totalR: 12.44,
    maxDdR: 2.01,
    inSamplePf: 2.41,
    outOfSamplePf: 7.82,
    outOfSampleR: 9.4,
    spreadUsd: 0.5,
    v3ProfitFactor: 2.35,
    v3TotalR: 7.18,
  },
  {
    dataset: "OKX Spot XAU-USD",
    timeframe: "1H",
    barsCount: 1800,
    trades: 9,
    winRate: 55.6,
    tp1HitRate: 55.6,
    profitFactor: 2.56,
    totalR: 5.05,
    maxDdR: 2.22,
    inSamplePf: 2.85,
    outOfSamplePf: 2.15,
    outOfSampleR: 1.9,
    spreadUsd: 0.55,
    v3ProfitFactor: 2.34,
    v3TotalR: 5.68,
  },
  {
    dataset: "OKX Spot XAU-USD",
    timeframe: "4H",
    barsCount: 1200,
    trades: 18,
    winRate: 61.1,
    tp1HitRate: 61.1,
    profitFactor: 1.4,
    totalR: 2.85,
    maxDdR: 4.31,
    inSamplePf: 1.24,
    outOfSamplePf: 1.62,
    outOfSampleR: 2.2,
    spreadUsd: 0.7,
    v3ProfitFactor: 1.65,
    v3TotalR: 4.94,
  },
  {
    dataset: "COMEX Gold (60 Hari)",
    timeframe: "15m",
    barsCount: 4490,
    trades: 39,
    winRate: 64.1,
    tp1HitRate: 64.1,
    profitFactor: 2.46,
    totalR: 20.71,
    maxDdR: 3.04,
    inSamplePf: 1.85,
    outOfSamplePf: 3.42,
    outOfSampleR: 12.6,
    spreadUsd: 0.55,
    v3ProfitFactor: 1.45,
    v3TotalR: 10.63,
  },
  {
    dataset: "COMEX Gold (2 Tahun · +DXY)",
    timeframe: "1H",
    barsCount: 13737,
    trades: 175,
    winRate: 50.9,
    tp1HitRate: 50.9,
    profitFactor: 1.02,
    totalR: 1.6,
    maxDdR: 9.84,
    inSamplePf: 1.01,
    outOfSamplePf: 1.04,
    outOfSampleR: 1.4,
    spreadUsd: 0.6,
    v3ProfitFactor: 1.07,
    v3TotalR: 6.81,
  },
  {
    dataset: "COMEX Gold (10 Tahun)",
    timeframe: "1D",
    barsCount: 2515,
    trades: 37,
    winRate: 67.6,
    tp1HitRate: 67.6,
    profitFactor: 2.39,
    totalR: 15.41,
    maxDdR: 3.73,
    inSamplePf: 2.15,
    outOfSamplePf: 5.4,
    outOfSampleR: 14.8,
    spreadUsd: 1.0,
    v3ProfitFactor: 2.03,
    v3TotalR: 14.59,
  },
];

export const SR_ZONE_EMPIRICAL_AUDIT: SRZoneAuditRow[] = [
  {
    dataset: "Gold 1H (2 Tahun · 13.737 bar)",
    touchesAudited: 5017,
    bounceRate: 53.8,
    randomBaseline: 46.6,
    edgePct: 7.2,
  },
  {
    dataset: "Gold 15m (60 Hari · 4.490 bar)",
    touchesAudited: 1609,
    bounceRate: 54.6,
    randomBaseline: 47.9,
    edgePct: 6.7,
  },
  {
    dataset: "Spot XAU-USD 15m (1.800 bar)",
    touchesAudited: 510,
    bounceRate: 53.3,
    randomBaseline: 45.7,
    edgePct: 7.6,
  },
  {
    dataset: "Spot XAU-USD 1H (1.800 bar)",
    touchesAudited: 392,
    bounceRate: 52.3,
    randomBaseline: 42.4,
    edgePct: 9.9,
  },
];
