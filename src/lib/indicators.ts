import type { Candle, StructureEvent } from "./types";

/**
 * Exponential Moving Average (strictly causal).
 */
export function computeEMA(values: number[], period: number): (number | null)[] {
  const n = values.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (n < period || period <= 0) return out;

  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;

  for (let i = period; i < n; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/**
 * Wilder Average True Range (ATR) - strictly causal.
 */
export function computeATR(bars: Candle[], period = 14): (number | null)[] {
  const n = bars.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (n < period) return out;

  const tr: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const { high, low } = bars[i];
    if (i === 0) {
      tr[i] = high - low;
    } else {
      const pc = bars[i - 1].close;
      tr[i] = Math.max(high - low, Math.abs(high - pc), Math.abs(low - pc));
    }
  }

  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  let smooth = sum / period;
  out[period - 1] = smooth;

  for (let i = period; i < n; i++) {
    smooth = (smooth * (period - 1) + tr[i]) / period;
    out[i] = smooth;
  }
  return out;
}

/**
 * Wilder Relative Strength Index (RSI) - strictly causal.
 */
export function computeRSI(closes: number[], period = 14): (number | null)[] {
  const n = closes.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (n <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gainSum += d;
    else lossSum += -d;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < n; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

/**
 * Wilder ADX, +DI, -DI - strictly causal.
 */
export function computeADX(
  bars: Candle[],
  period = 14
): {
  adx: (number | null)[];
  plusDi: (number | null)[];
  minusDi: (number | null)[];
} {
  const n = bars.length;
  const adx: (number | null)[] = new Array(n).fill(null);
  const plusDi: (number | null)[] = new Array(n).fill(null);
  const minusDi: (number | null)[] = new Array(n).fill(null);
  if (n < period * 2 + 2) return { adx, plusDi, minusDi };

  const trArr = new Array<number>(n).fill(0);
  const pdmArr = new Array<number>(n).fill(0);
  const mdmArr = new Array<number>(n).fill(0);

  for (let i = 1; i < n; i++) {
    const h = bars[i].high;
    const l = bars[i].low;
    const ph = bars[i - 1].high;
    const pl = bars[i - 1].low;
    const pc = bars[i - 1].close;
    trArr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    const up = h - ph;
    const dn = pl - l;
    pdmArr[i] = up > dn && up > 0 ? up : 0;
    mdmArr[i] = dn > up && dn > 0 ? dn : 0;
  }

  let smTr = 0;
  let smPdm = 0;
  let smMdm = 0;
  for (let i = 1; i <= period; i++) {
    smTr += trArr[i];
    smPdm += pdmArr[i];
    smMdm += mdmArr[i];
  }

  const dxList: number[] = [];
  let curAdx = 0;

  for (let i = period; i < n; i++) {
    if (i > period) {
      smTr = smTr - smTr / period + trArr[i];
      smPdm = smPdm - smPdm / period + pdmArr[i];
      smMdm = smMdm - smMdm / period + mdmArr[i];
    }
    const pdi = smTr > 0 ? (100 * smPdm) / smTr : 0;
    const mdi = smTr > 0 ? (100 * smMdm) / smTr : 0;
    plusDi[i] = pdi;
    minusDi[i] = mdi;

    const dx = pdi + mdi > 0 ? (100 * Math.abs(pdi - mdi)) / (pdi + mdi) : 0;
    dxList.push(dx);

    if (dxList.length === period) {
      let dxSum = 0;
      for (const v of dxList) dxSum += v;
      curAdx = dxSum / period;
      adx[i] = curAdx;
    } else if (dxList.length > period) {
      curAdx = (curAdx * (period - 1) + dx) / period;
      adx[i] = curAdx;
    }
  }
  return { adx, plusDi, minusDi };
}

/**
 * MACD (12, 26, 9) histogram - strictly causal.
 */
export function computeMACDHist(closes: number[]): (number | null)[] {
  const n = closes.length;
  const out: (number | null)[] = new Array(n).fill(null);
  const ema12 = computeEMA(closes, 12);
  const ema26 = computeEMA(closes, 26);

  const macdVals: number[] = [];
  const macdIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (ema12[i] !== null && ema26[i] !== null) {
      macdVals.push(ema12[i]! - ema26[i]!);
      macdIndices.push(i);
    }
  }
  const sig = computeEMA(macdVals, 9);
  for (let j = 0; j < sig.length; j++) {
    if (sig[j] !== null) {
      out[macdIndices[j]] = macdVals[j] - sig[j]!;
    }
  }
  return out;
}

/**
 * Causal Market Structure Event Detector (BOS / CHoCH).
 * Swing pivots only become confirmed `right` bars after occurring (zero lookahead).
 */
export function detectMarketStructure(
  bars: Candle[],
  left = 5,
  right = 5
): StructureEvent[] {
  const events: StructureEvent[] = [];
  let lastSwingHigh: number | null = null;
  let lastSwingLow: number | null = null;
  let structureBias: 1 | -1 | 0 = 0;
  let brokenHigh = false;
  let brokenLow = false;

  for (let i = left + right; i < bars.length; i++) {
    const p = i - right;
    let isHigh = true;
    let isLow = true;
    for (let j = p - left; j <= p + right; j++) {
      if (j === p) continue;
      if (bars[j].high > bars[p].high) isHigh = false;
      if (bars[j].low < bars[p].low) isLow = false;
    }
    if (isHigh) {
      lastSwingHigh = bars[p].high;
      brokenHigh = false;
    }
    if (isLow) {
      lastSwingLow = bars[p].low;
      brokenLow = false;
    }

    const bar = bars[i];
    if (lastSwingHigh !== null && !brokenHigh && bar.close > lastSwingHigh) {
      brokenHigh = true;
      const isChoch = structureBias === -1;
      structureBias = 1;
      events.push({
        time: bar.time,
        price: lastSwingHigh,
        type: isChoch ? "CHOCH_BULL" : "BOS_BULL",
        label: isChoch ? "CHoCH ↑" : "BOS ↑",
      });
    } else if (lastSwingLow !== null && !brokenLow && bar.close < lastSwingLow) {
      brokenLow = true;
      const isChoch = structureBias === 1;
      structureBias = -1;
      events.push({
        time: bar.time,
        price: lastSwingLow,
        type: isChoch ? "CHOCH_BEAR" : "BOS_BEAR",
        label: isChoch ? "CHoCH ↓" : "BOS ↓",
      });
    }
  }

  return events.slice(-16);
}

/**
 * Strictly causal higher-timeframe bias aligned to each bar `i`.
 * Only updates EMA21 / EMA50 when a complete `mult`-bar HTF bucket finishes (zero lookahead).
 */
export function computeCausalHtfBias(
  bars: Candle[],
  mult: number
): (1 | -1 | 0)[] {
  const n = bars.length;
  const out: (1 | -1 | 0)[] = new Array(n).fill(0);
  if (n < 60 || mult <= 1) return out;

  const htfCloses: number[] = [];
  let e21: number | null = null;
  let e50: number | null = null;
  const k21 = 2 / 22;
  const k50 = 2 / 51;
  let curBias: 1 | -1 | 0 = 0;

  for (let i = 0; i < n; i++) {
    out[i] = curBias;
    if ((i + 1) % mult === 0) {
      const c = bars[i].close;
      htfCloses.push(c);
      if (htfCloses.length === 21) {
        let s = 0;
        for (let j = htfCloses.length - 21; j < htfCloses.length; j++) s += htfCloses[j];
        e21 = s / 21;
      } else if (htfCloses.length > 21 && e21 !== null) {
        e21 = c * k21 + e21 * (1 - k21);
      }

      if (htfCloses.length === 50) {
        let s = 0;
        for (let j = htfCloses.length - 50; j < htfCloses.length; j++) s += htfCloses[j];
        e50 = s / 50;
      } else if (htfCloses.length > 50 && e50 !== null) {
        e50 = c * k50 + e50 * (1 - k50);
      }

      if (e21 !== null && e50 !== null) {
        if (c > e50 && e21 > e50) curBias = 1;
        else if (c < e50 && e21 < e50) curBias = -1;
        else curBias = 0;
      }
    }
  }
  return out;
}

/**
 * Strictly causal Liquidity Sweep / Wick Rejection detector at bar `i`.
 * Detects stop-hunt sweep beyond prior 10-bar extreme followed by close back inside range.
 */
export function detectLiquiditySweep(
  bars: Candle[],
  i: number,
  dir: 1 | -1
): boolean {
  if (i < 12) return false;
  let prevLo = Infinity;
  let prevHi = -Infinity;
  for (let k = i - 11; k < i - 1; k++) {
    if (bars[k].low < prevLo) prevLo = bars[k].low;
    if (bars[k].high > prevHi) prevHi = bars[k].high;
  }

  for (const bar of [bars[i], bars[i - 1]]) {
    const rng = Math.max(1e-6, bar.high - bar.low);
    if (dir === 1) {
      const lowerWick = Math.min(bar.open, bar.close) - bar.low;
      if (bar.low < prevLo && bar.close > prevLo && lowerWick / rng >= 0.32) {
        return true;
      }
    } else {
      const upperWick = bar.high - Math.max(bar.open, bar.close);
      if (bar.high > prevHi && bar.close < prevHi && upperWick / rng >= 0.32) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Strictly causal 3-candle Fair Value Gap (FVG) retest detector within prior 12 bars.
 */
export function detectFvgRetest(
  bars: Candle[],
  i: number,
  atrVal: number,
  dir: 1 | -1
): boolean {
  if (i < 5 || atrVal <= 0) return false;
  const b = bars[i];
  const pb = bars[i - 1];
  const minGap = atrVal * 0.18;
  const start = Math.max(2, i - 12);

  for (let k = start; k < i - 1; k++) {
    if (dir === 1) {
      const gapLo = bars[k - 2].high;
      const gapHi = bars[k].low;
      if (gapHi - gapLo >= minGap) {
        if (
          (b.low <= gapHi && b.close > gapLo) ||
          (pb.low <= gapHi && b.close > gapHi)
        ) {
          return true;
        }
      }
    } else {
      const gapHi = bars[k - 2].low;
      const gapLo = bars[k].high;
      if (gapHi - gapLo >= minGap) {
        if (
          (b.high >= gapLo && b.close < gapHi) ||
          (pb.high >= gapLo && b.close < gapLo)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Strictly causal opposing Regular RSI Divergence exhaustion detector.
 * Blocks BUY when price makes a higher high while RSI prints a lower high (>= 5 pts lower at RSI >= 60).
 * Blocks SELL when price makes a lower low while RSI prints a higher low (>= 5 pts higher at RSI <= 40).
 */
export function detectOpposingRsiDivergence(
  bars: Candle[],
  rsi: (number | null)[],
  i: number,
  dir: 1 | -1
): boolean {
  const curRsi = rsi[i];
  if (curRsi === null || i < 25) return false;
  const b = bars[i];

  if (dir === 1) {
    if (curRsi < 60) return false;
    let bestK = i - 24;
    for (let k = i - 23; k < i - 4; k++) {
      if (bars[k].high > bars[bestK].high) bestK = k;
    }
    const prevRsi = rsi[bestK];
    if (prevRsi !== null && b.high > bars[bestK].high && curRsi < prevRsi - 5.0) {
      return true;
    }
  } else {
    if (curRsi > 40) return false;
    let bestK = i - 24;
    for (let k = i - 23; k < i - 4; k++) {
      if (bars[k].low < bars[bestK].low) bestK = k;
    }
    const prevRsi = rsi[bestK];
    if (prevRsi !== null && b.low < bars[bestK].low && curRsi > prevRsi + 5.0) {
      return true;
    }
  }
  return false;
}

export interface CausalSRCluster {
  mid: number;
  touches: number;
}

/**
 * Strictly causal rolling S/R cluster tracker for backtest & signal filtering.
 * Pivot `p` is ONLY added at bar `i = p + right`, guaranteeing 100% zero lookahead.
 */
export function buildCausalSRClustersByBar(
  bars: Candle[],
  atr: (number | null)[],
  left = 4,
  right = 4,
  windowBars = 160
): CausalSRCluster[][] {
  const n = bars.length;
  const out: CausalSRCluster[][] = new Array(n);
  const pivots: { idx: number; price: number }[] = [];

  for (let i = 0; i < n; i++) {
    const p = i - right;
    if (p >= left) {
      let isHi = true;
      let isLo = true;
      for (let j = p - left; j <= p + right; j++) {
        if (j === p) continue;
        if (bars[j].high > bars[p].high) isHi = false;
        if (bars[j].low < bars[p].low) isLo = false;
        if (!isHi && !isLo) break;
      }
      if (isHi) pivots.push({ idx: p, price: bars[p].high });
      if (isLo) pivots.push({ idx: p, price: bars[p].low });
    }

    const a = atr[i];
    if (a === null || pivots.length === 0) {
      out[i] = [];
      continue;
    }

    const minIdx = i - windowBars;
    const tol = a * 0.45;
    const clusters: { sum: number; n: number; mid: number }[] = [];

    for (let k = pivots.length - 1; k >= 0; k--) {
      if (pivots[k].idx < minIdx) break;
      const px = pivots[k].price;
      let matched = false;
      for (const cl of clusters) {
        if (Math.abs(px - cl.mid) <= tol) {
          cl.sum += px;
          cl.n += 1;
          cl.mid = cl.sum / cl.n;
          matched = true;
          break;
        }
      }
      if (!matched) {
        clusters.push({ sum: px, n: 1, mid: px });
      }
    }

    out[i] = clusters
      .filter((c) => c.n >= 2)
      .map((c) => ({ mid: c.mid, touches: c.n }));
  }

  return out;
}

