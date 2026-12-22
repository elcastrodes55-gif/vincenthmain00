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
