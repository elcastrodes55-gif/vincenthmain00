import { computeATR } from "./indicators";
import type { Candle, SRZone } from "./types";

interface PivotPoint {
  index: number;
  time: number;
  price: number;
  kind: "HIGH" | "LOW";
  weight: number;
}

interface RawCluster {
  prices: number[];
  weights: number[];
  lastTime: number;
  lastIndex: number;
  touches: number;
  mid: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Checks whether a price zone aligns with a major Gold psychological figure
 * ($50 or $100 round numbers, e.g., 3500, 3550, 3600).
 */
function isNearPsychologicalGoldLevel(mid: number, tolerance: number): boolean {
  const nearest50 = Math.round(mid / 50) * 50;
  return Math.abs(mid - nearest50) <= Math.max(tolerance, 3.5);
}

/**
 * Detects strictly causal, multi-scale Support & Resistance zones for XAUUSD.
 * Combines short-term (3,3) and structural (6,6) fractal swing highs/lows,
 * clusters them within an ATR-adaptive tolerance band, scores each zone by
 * touch density, recency, and Gold $50/$100 psychological confluence, and
 * separates into ranked Support (below live price) and Resistance (above live price).
 */
export function detectSRZones(
  bars: Candle[],
  livePrice?: number,
  atrSeries?: (number | null)[]
): { supportZones: SRZone[]; resistanceZones: SRZone[] } {
  const n = bars.length;
  if (n < 30) return { supportZones: [], resistanceZones: [] };

  const atr = atrSeries ?? computeATR(bars, 14);
  const currentPrice = livePrice ?? bars[n - 1].close;
  const currentAtr =
    atr[n - 1] ?? atr[n - 2] ?? Math.max(1.5, currentPrice * 0.002);

  const lookback = Math.min(n, 280);
  const startIdx = n - lookback;
  const pivots: PivotPoint[] = [];

  // Multi-scale fractal swing pivots (strictly causal: only pivots confirmed before bar n)
  const scales: { left: number; right: number; weight: number }[] = [
    { left: 3, right: 3, weight: 1.0 },
    { left: 6, right: 6, weight: 1.8 },
  ];

  for (const { left, right, weight } of scales) {
    const first = Math.max(startIdx + left, left);
    const last = n - 1 - right;
    for (let p = first; p <= last; p++) {
      let isHigh = true;
      let isLow = true;
      for (let j = p - left; j <= p + right; j++) {
        if (j === p) continue;
        if (bars[j].high > bars[p].high) isHigh = false;
        if (bars[j].low < bars[p].low) isLow = false;
        if (!isHigh && !isLow) break;
      }
      if (isHigh) {
        pivots.push({
          index: p,
          time: bars[p].time,
          price: bars[p].high,
          kind: "HIGH",
          weight,
        });
      }
      if (isLow) {
        pivots.push({
          index: p,
          time: bars[p].time,
          price: bars[p].low,
          kind: "LOW",
          weight,
        });
      }
    }
  }

  // Also include recent session/window extremes so price always has a clear boundary
  const recentWindow = bars.slice(Math.max(0, n - 96));
  let maxBar = recentWindow[0];
  let minBar = recentWindow[0];
  for (const b of recentWindow) {
    if (b.high > maxBar.high) maxBar = b;
    if (b.low < minBar.low) minBar = b;
  }
  pivots.push({
    index: n - 1,
    time: maxBar.time,
    price: maxBar.high,
    kind: "HIGH",
    weight: 1.5,
  });
  pivots.push({
    index: n - 1,
    time: minBar.time,
    price: minBar.low,
    kind: "LOW",
    weight: 1.5,
  });

  // Sort pivots by price and greedily cluster within ATR-adaptive band
  const clusterRadius = Math.max(currentAtr * 0.55, currentPrice * 0.0008);
  pivots.sort((a, b) => a.price - b.price);

  const clusters: RawCluster[] = [];
  for (const pv of pivots) {
    let matched: RawCluster | null = null;
    let bestDist = Infinity;
    for (const cl of clusters) {
      const dist = Math.abs(pv.price - cl.mid);
      if (dist <= clusterRadius && dist < bestDist) {
        bestDist = dist;
        matched = cl;
      }
    }
    if (matched) {
      matched.prices.push(pv.price);
      matched.weights.push(pv.weight);
      matched.touches += 1;
      matched.lastTime = Math.max(matched.lastTime, pv.time);
      matched.lastIndex = Math.max(matched.lastIndex, pv.index);
      let wSum = 0;
      let wpSum = 0;
      for (let i = 0; i < matched.prices.length; i++) {
        wSum += matched.weights[i];
        wpSum += matched.prices[i] * matched.weights[i];
      }
      matched.mid = wpSum / wSum;
    } else {
      clusters.push({
        prices: [pv.price],
        weights: [pv.weight],
        lastTime: pv.time,
        lastIndex: pv.index,
        touches: 1,
        mid: pv.price,
      });
    }
  }

  // Count how many actual candle wicks respected each cluster band (rejection audit)
  const halfBandBase = Math.max(currentAtr * 0.28, currentPrice * 0.00045);

  const scored: SRZone[] = [];
  for (const cl of clusters) {
    const pMin = Math.min(...cl.prices);
    const pMax = Math.max(...cl.prices);
    const halfSpan = Math.min(
      currentAtr * 0.48,
      Math.max(halfBandBase, (pMax - pMin) * 0.5 + currentAtr * 0.12)
    );
    const low = round2(cl.mid - halfSpan);
    const high = round2(cl.mid + halfSpan);
    const mid = round2(cl.mid);

    // Filter out zones that are too far (> 9 ATR away) to stay clean and actionable
    const distUsd = Math.abs(mid - currentPrice);
    if (distUsd > currentAtr * 10) continue;

    // Count clean rejections within recent window
    let wickTouches = 0;
    for (let i = startIdx; i < n; i++) {
      const b = bars[i];
      if (b.low <= high && b.high >= low) {
        const bodyTop = Math.max(b.open, b.close);
        const bodyBot = Math.min(b.open, b.close);
        if (bodyBot >= low || bodyTop <= high) {
          wickTouches++;
        }
      }
    }

    const totalWeight = cl.weights.reduce((a, b) => a + b, 0);
    const recencyFactor = 0.5 + 0.5 * ((cl.lastIndex - startIdx) / Math.max(1, lookback));
    const isPsych = isNearPsychologicalGoldLevel(mid, halfSpan * 1.2);
    const rawScore =
      totalWeight * 14 +
      Math.min(wickTouches, 12) * 3.2 +
      recencyFactor * 14 +
      (isPsych ? 12 : 0);
    const strength = Math.max(20, Math.min(99, Math.round(rawScore)));
    const strengthLabel: SRZone["strengthLabel"] =
      strength >= 72 ? "KUAT" : strength >= 48 ? "SEDANG" : "MINOR";

    const type: SRZone["type"] = mid >= currentPrice ? "RESISTANCE" : "SUPPORT";
    scored.push({
      id: `${type}-${mid.toFixed(2)}`,
      type,
      low,
      high,
      mid,
      touches: Math.max(cl.touches, Math.min(wickTouches, 9)),
      strength,
      strengthLabel,
      distanceUsd: round2(distUsd),
      distancePips: Math.round(distUsd * 10),
      isPsychological: isPsych,
      lastTouchedTime: cl.lastTime,
      label: "",
    });
  }

  // De-overlap zones of same side (keep stronger zone if two overlap within 0.9 ATR)
  const minSep = Math.max(currentAtr * 0.95, currentPrice * 0.0014);
  const pickNonOverlapping = (list: SRZone[], sortAscByPrice: boolean): SRZone[] => {
    const byStrength = [...list].sort((a, b) => b.strength - a.strength);
    const kept: SRZone[] = [];
    for (const z of byStrength) {
      if (kept.some((k) => Math.abs(k.mid - z.mid) < minSep)) continue;
      kept.push(z);
      if (kept.length >= 4) break;
    }
    kept.sort((a, b) => (sortAscByPrice ? a.mid - b.mid : b.mid - a.mid));
    return kept.slice(0, 3);
  };

  const resistanceZones = pickNonOverlapping(
    scored.filter((z) => z.type === "RESISTANCE"),
    true
  ).map((z, idx) => ({ ...z, label: `R${idx + 1}` }));

  const supportZones = pickNonOverlapping(
    scored.filter((z) => z.type === "SUPPORT"),
    false
  ).map((z, idx) => ({ ...z, label: `S${idx + 1}` }));

  return { supportZones, resistanceZones };
}
