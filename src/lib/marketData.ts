import type { Candle, LiveQuote, Timeframe } from "./types";

const TF_TO_OKX_BAR: Record<Timeframe, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "30m": "30m",
  "1H": "1H",
  "4H": "4H",
  "1D": "1D",
};

export const TF_TO_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "1H": 3600,
  "4H": 14400,
  "1D": 86400,
};

export function getGoldSession(now = new Date()): LiveQuote["session"] {
  const h = now.getUTCHours();
  if (h >= 13 && h < 17) {
    return {
      name: "NY OVERLAP",
      labelId: "Overlap London–NY (Likuiditas Puncak)",
      isKillzone: true,
    };
  }
  if (h >= 7 && h < 13) {
    return {
      name: "LONDON",
      labelId: "Sesi London (Volatilitas Aktif)",
      isKillzone: true,
    };
  }
  if (h >= 17 && h < 21) {
    return {
      name: "NEW YORK",
      labelId: "Sesi New York Siang",
      isKillzone: false,
    };
  }
  if (h >= 21 || h < 1) {
    return {
      name: "ROLLOVER",
      labelId: "Jam Rollover · Spread rawan melebar",
      isKillzone: false,
    };
  }
  return {
    name: "ASIA",
    labelId: "Sesi Asia (Pembentukan Range)",
    isKillzone: false,
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6500): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AurumTerminal/1.0)" },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return (await res.json()) as T;
}

/**
 * Fetches accurate Spot XAU-USD OHLC candles from OKX Institutional Index (`XAU-USD`,
 * composite oracle tracking Spot Gold within ~$0.15 of Swissquote Bank Live5).
 * Paginates cleanly to retrieve `targetCount` bars (default 450 bars so EMA200 & live backtest work accurately).
 */
export async function fetchSpotCandles(
  tf: Timeframe,
  targetCount = 450
): Promise<{ candles: Candle[]; source: string }> {
  const bar = TF_TO_OKX_BAR[tf];
  const pages = Math.min(8, Math.ceil(targetCount / 100));
  const map = new Map<number, Candle>();
  let after: string | undefined;

  for (let p = 0; p < pages; p++) {
    const endpoint = p === 0 ? "index-candles" : "history-index-candles";
    const qs = new URLSearchParams({
      instId: "XAU-USD",
      bar,
      limit: "100",
    });
    if (after) qs.set("after", after);

    const payload = await fetchJsonWithTimeout<{
      code: string;
      data?: string[][];
    }>(`https://www.okx.com/api/v5/market/${endpoint}?${qs.toString()}`);

    const rows = payload.data ?? [];
    if (rows.length === 0) break;

    for (const row of rows) {
      const tsMs = Number(row[0]);
      const tSec = Math.floor(tsMs / 1000);
      const open = Number(row[1]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      if (
        Number.isFinite(tSec) &&
        Number.isFinite(open) &&
        Number.isFinite(high) &&
        Number.isFinite(low) &&
        Number.isFinite(close)
      ) {
        map.set(tSec, { time: tSec, open, high, low, close });
      }
    }

    after = rows[rows.length - 1][0];
    if (map.size >= targetCount) break;
  }

  const candles = Array.from(map.values()).sort((a, b) => a.time - b.time);
  if (candles.length === 0) {
    throw new Error("OKX Spot XAU-USD index returned 0 candles");
  }

  return {
    candles,
    source: "OKX Institutional XAU-USD Spot Index",
  };
}

let cachedUsdIdr: { rate: number; fetchedAt: number } | null = null;

export async function fetchLiveUsdIdrRate(): Promise<number> {
  const now = Date.now();
  if (cachedUsdIdr && now - cachedUsdIdr.fetchedAt < 5 * 60 * 1000) {
    return cachedUsdIdr.rate;
  }
  try {
    const res = await fetchJsonWithTimeout<{ rates?: { IDR?: number } }>(
      "https://open.er-api.com/v6/latest/USD",
      3500
    );
    const rate = res.rates?.IDR;
    if (typeof rate === "number" && Number.isFinite(rate) && rate > 10000 && rate < 30000) {
      const rounded = Math.round(rate);
      cachedUsdIdr = { rate: rounded, fetchedAt: now };
      return rounded;
    }
  } catch {
    // Graceful fallback to last cached rate or default 16500
  }
  return cachedUsdIdr?.rate ?? 16500;
}

/**
 * Fetches live institutional Bid/Ask from Swissquote Bank Live5, live composite Spot
 * from OKX XAU-USD Index, independent Gold-API cross-audit price, macro DXY / US10Y,
 * and live USD/IDR exchange rate for MT5 Cent/Standard sizing.
 */
export async function fetchLiveSpotQuote(): Promise<LiveQuote> {
  const [sqRes, okxRes, goldApiRes, dxyRes, tnxRes, usdIdrRes] = await Promise.allSettled([
    fetchJsonWithTimeout<
      {
        ts: number;
        spreadProfilePrices: {
          spreadProfile: string;
          bid: number;
          ask: number;
        }[];
      }[]
    >("https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD", 5000),
    fetchJsonWithTimeout<{
      data?: {
        idxPx: string;
        open24h: string;
        high24h: string;
        low24h: string;
        ts: string;
      }[];
    }>("https://www.okx.com/api/v5/market/index-tickers?instId=XAU-USD", 5000),
    fetchJsonWithTimeout<{ price?: number }>(
      "https://api.gold-api.com/price/XAU",
      4500
    ),
    fetchJsonWithTimeout<{
      chart?: {
        result?: {
          meta?: {
            regularMarketPrice?: number;
            chartPreviousClose?: number;
          };
        }[];
      };
    }>(
      "https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?interval=15m&range=1d",
      4500
    ),
    fetchJsonWithTimeout<{
      chart?: {
        result?: {
          meta?: {
            regularMarketPrice?: number;
            chartPreviousClose?: number;
          };
        }[];
      };
    }>(
      "https://query1.finance.yahoo.com/v8/finance/chart/%5ETNX?interval=1d&range=5d",
      4500
    ),
    fetchLiveUsdIdrRate(),
  ]);

  let swissBid: number | null = null;
  let swissAsk: number | null = null;
  let swissMid: number | null = null;
  let swissTs: number | null = null;

  if (sqRes.status === "fulfilled" && Array.isArray(sqRes.value) && sqRes.value[0]) {
    const profiles = sqRes.value[0].spreadProfilePrices ?? [];
    const prime =
      profiles.find((p) => p.spreadProfile === "prime") ?? profiles[0];
    if (prime && Number.isFinite(prime.bid) && Number.isFinite(prime.ask)) {
      swissBid = prime.bid;
      swissAsk = prime.ask;
      swissMid = (prime.bid + prime.ask) / 2;
      swissTs = sqRes.value[0].ts || Date.now();
    }
  }

  let okxSpot: number | null = null;
  let open24h = 0;
  let high24h = 0;
  let low24h = 0;
  let okxTs = Date.now();

  if (okxRes.status === "fulfilled" && okxRes.value.data?.[0]) {
    const d = okxRes.value.data[0];
    okxSpot = Number(d.idxPx);
    open24h = Number(d.open24h);
    high24h = Number(d.high24h);
    low24h = Number(d.low24h);
    okxTs = Number(d.ts) || Date.now();
  }

  const goldApiSpot =
    goldApiRes.status === "fulfilled" && Number.isFinite(goldApiRes.value.price)
      ? Number(goldApiRes.value.price)
      : null;

  // Primary display price anchored to OKX Spot XAU-USD Index (exact match with candlestick chart)
  // with Swissquote institutional Bid/Ask spread overlay!
  const price = okxSpot ?? swissMid ?? goldApiSpot ?? 0;
  const spreadUsd =
    swissBid !== null && swissAsk !== null
      ? Math.max(0.05, swissAsk - swissBid)
      : 0.45;
  const bid = swissBid ?? price - spreadUsd / 2;
  const ask = swissAsk ?? price + spreadUsd / 2;

  if (open24h <= 0) open24h = price;
  if (high24h <= 0) high24h = Math.max(price, open24h);
  if (low24h <= 0) low24h = Math.min(price, open24h);

  const changeUsd = price - open24h;
  const changePct = open24h > 0 ? (changeUsd / open24h) * 100 : 0;

  // Cross-feed precision audit
  const availablePrices = [okxSpot, swissMid, goldApiSpot].filter(
    (v): v is number => v !== null && Number.isFinite(v) && v > 100
  );
  let maxDeltaUsd: number | null = null;
  if (availablePrices.length >= 2) {
    maxDeltaUsd =
      Math.round(
        (Math.max(...availablePrices) - Math.min(...availablePrices)) * 100
      ) / 100;
  }

  // Macro DXY & US10Y
  let dxyPrice: number | null = null;
  let dxyChangePct: number | null = null;
  let dxyGoldImpact: LiveQuote["macro"]["dxyGoldImpact"] = "NEUTRAL";
  if (dxyRes.status === "fulfilled") {
    const meta = dxyRes.value.chart?.result?.[0]?.meta;
    if (meta?.regularMarketPrice) {
      dxyPrice = Math.round(meta.regularMarketPrice * 1000) / 1000;
      if (meta.chartPreviousClose && meta.chartPreviousClose > 0) {
        dxyChangePct =
          Math.round(
            ((meta.regularMarketPrice - meta.chartPreviousClose) /
              meta.chartPreviousClose) *
              10000
          ) / 100;
        if (dxyChangePct <= -0.1) dxyGoldImpact = "BULLISH_GOLD";
        else if (dxyChangePct >= 0.1) dxyGoldImpact = "BEARISH_GOLD";
      }
    }
  }

  let us10yYield: number | null = null;
  let us10yChangePct: number | null = null;
  if (tnxRes.status === "fulfilled") {
    const meta = tnxRes.value.chart?.result?.[0]?.meta;
    const p = meta?.regularMarketPrice;
    if (typeof p === "number" && Number.isFinite(p)) {
      us10yYield = Math.round(p * 1000) / 1000;
      if (meta?.chartPreviousClose && meta.chartPreviousClose > 0) {
        us10yChangePct =
          Math.round(((p - meta.chartPreviousClose) / meta.chartPreviousClose) * 10000) / 100;
      }
    }
  }

  const usdIdrRate =
    usdIdrRes.status === "fulfilled" ? usdIdrRes.value : (cachedUsdIdr?.rate ?? 16500);

  return {
    symbol: "XAU/USD",
    price: Math.round(price * 100) / 100,
    bid: Math.round(bid * 100) / 100,
    ask: Math.round(ask * 100) / 100,
    spreadUsd: Math.round(spreadUsd * 100) / 100,
    spreadPips: Math.round(spreadUsd * 10 * 10) / 10,
    open24h: Math.round(open24h * 100) / 100,
    high24h: Math.round(high24h * 100) / 100,
    low24h: Math.round(low24h * 100) / 100,
    changeUsd: Math.round(changeUsd * 100) / 100,
    changePct: Math.round(changePct * 100) / 100,
    timestampMs: Math.max(okxTs, swissTs ?? 0),
    primarySource:
      okxSpot !== null && swissMid !== null
        ? "OKX Spot XAU-USD + Swissquote BBO"
        : okxSpot !== null
          ? "OKX Spot XAU-USD"
          : "Swissquote Spot XAU-USD",
    session: getGoldSession(),
    macro: {
      dxyPrice,
      dxyChangePct,
      dxyGoldImpact,
      us10yYield,
      us10yChangePct,
      usdIdrRate,
    },
    feedAudit: {
      okxSpot: okxSpot !== null ? Math.round(okxSpot * 100) / 100 : null,
      swissquoteMid: swissMid !== null ? Math.round(swissMid * 100) / 100 : null,
      goldApiSpot: goldApiSpot !== null ? Math.round(goldApiSpot * 100) / 100 : null,
      maxDeltaUsd,
      auditStatus:
        maxDeltaUsd !== null && maxDeltaUsd <= 5.0 ? "VERIFIED" : "DEGRADED",
    },
  };
}

