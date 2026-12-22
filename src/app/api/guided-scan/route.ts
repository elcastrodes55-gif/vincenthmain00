import { NextResponse } from "next/server";
import {
  getOrBootstrapLearningState,
  recalibrateWithUserTrades,
} from "@/lib/learningServer";
import { fetchLiveSpotQuote, fetchSpotCandles } from "@/lib/marketData";
import {
  analyzeXAUUSD,
  evaluateQuickBias,
  extractCompletedMarketSamples,
  getMaxAllowedLiveSpread,
} from "@/lib/signalEngine";
import type {
  Candle,
  GuidedScanCandidate,
  GuidedScanResponse,
  MarketBias,
  MtfBiasItem,
  Timeframe,
} from "@/lib/types";
import { getWibIsoTimestamp } from "@/lib/wibTime";

export const dynamic = "force-dynamic";

const SCAN_TFS: Timeframe[] = ["5m", "15m", "1H", "4H"];
const TF_LABELS_ID: Record<Timeframe, string> = {
  "1m": "Candle 1 Menit",
  "5m": "Candle 5 Menit",
  "15m": "Candle 15 Menit",
  "30m": "Candle 30 Menit",
  "1H": "Candle 1 Jam",
  "4H": "Candle 4 Jam",
  "1D": "Candle Harian",
};

const TF_PREFERENCE_BONUS: Record<Timeframe, number> = {
  "1m": 0,
  "5m": 2,
  "15m": 8, // sweet spot for intraday small-account Cent execution
  "30m": 6,
  "1H": 7,
  "4H": 4,
  "1D": 0,
};

function syncLastBar(candles: Candle[], price: number): Candle[] {
  if (candles.length === 0 || price <= 0) return candles;
  const copy = [...candles];
  const last = { ...copy[copy.length - 1] };
  if (Math.abs(price - last.close) / last.close < 0.02) {
    last.close = price;
    if (price > last.high) last.high = price;
    if (price < last.low) last.low = price;
    copy[copy.length - 1] = last;
  }
  return copy;
}

export async function GET() {
  const started = Date.now();

  try {
    // 1. Parallel fetch: Live Quote + 5m/15m/1H/4H/1D candles + Active Learning State (target ~1-2s!)
    const [quote, learningBundle, c5m, c15m, c1h, c4h, c1d] = await Promise.all([
      fetchLiveSpotQuote(),
      getOrBootstrapLearningState(false).catch(() => null),
      fetchSpotCandles("5m", 260).catch(() => null),
      fetchSpotCandles("15m", 320).catch(() => null),
      fetchSpotCandles("1H", 280).catch(() => null),
      fetchSpotCandles("4H", 240).catch(() => null),
      fetchSpotCandles("1D", 140).catch(() => null),
    ]);

    const candleMap: Partial<Record<Timeframe, Candle[]>> = {
      "5m": c5m ? syncLastBar(c5m.candles, quote.price) : undefined,
      "15m": c15m ? syncLastBar(c15m.candles, quote.price) : undefined,
      "1H": c1h ? syncLastBar(c1h.candles, quote.price) : undefined,
      "4H": c4h ? syncLastBar(c4h.candles, quote.price) : undefined,
      "1D": c1d ? syncLastBar(c1d.candles, quote.price) : undefined,
    };

    // 2. Build MTF Confluence (15m, 1H, 4H, 1D)
    const mtfList: Timeframe[] = ["15m", "1H", "4H", "1D"];
    const mtfConfluence: MtfBiasItem[] = mtfList.map((tf) => {
      const bars = candleMap[tf];
      if (bars && bars.length >= 60) {
        return { timeframe: tf, ...evaluateQuickBias(bars) };
      }
      return { timeframe: tf, bias: "SIDEWAYS", adx: 0, rsi: 50, priceVsEma50Pct: 0 };
    });

    const b4h = mtfConfluence.find((m) => m.timeframe === "4H")?.bias ?? "SIDEWAYS";
    const b1d = mtfConfluence.find((m) => m.timeframe === "1D")?.bias ?? "SIDEWAYS";
    const macroTrend: MarketBias =
      b4h === b1d
        ? b4h
        : b4h !== "SIDEWAYS"
          ? b4h
          : b1d;

    const maxNormalSpread = getMaxAllowedLiveSpread("15m");
    const spreadWide = quote.spreadUsd > maxNormalSpread;
    const isRollover = quote.session.name === "ROLLOVER";

    const dxyLabelId =
      quote.macro.dxyGoldImpact === "BULLISH_GOLD"
        ? `DXY melemah (${quote.macro.dxyChangePct?.toFixed(2) ?? "—"}%) — dukung Emas NAIK`
        : quote.macro.dxyGoldImpact === "BEARISH_GOLD"
          ? `DXY menguat (+${quote.macro.dxyChangePct?.toFixed(2) ?? "—"}%) — tekan Emas TURUN`
          : quote.macro.dxyPrice
            ? `DXY netral (${quote.macro.dxyPrice.toFixed(2)})`
            : "Data DXY netral";

    const macroLabelId =
      macroTrend === "BULLISH"
        ? "Tren Besar (4H/1D) NAIK"
        : macroTrend === "BEARISH"
          ? "Tren Besar (4H/1D) TURUN"
          : "Tren Besar (4H/1D) DATAR";

    const learningState = learningBundle?.state ?? null;

    // 3. Evaluate QUANT V4 across non-scalping timeframes (5m, 15m, 1H, 4H)
    const candidates: GuidedScanCandidate[] = [];
    const timeframeSummaries: GuidedScanResponse["timeframeSummaries"] = [];
    const newMarketSamples = [];

    for (const tf of SCAN_TFS) {
      const bars = candleMap[tf];
      if (!bars || bars.length < 210) {
        timeframeSummaries.push({
          timeframe: tf,
          bias: "SIDEWAYS",
          status: "WAIT",
          reason: "Data candle tidak cukup",
        });
        continue;
      }

      const analysis = analyzeXAUUSD(
        bars,
        tf,
        quote.price > 0 ? quote.price : undefined,
        {
          mtfConfluence,
          dxyGoldImpact: quote.macro.dxyGoldImpact,
          us10yChangePct: quote.macro.us10yChangePct,
          liveSpreadUsd: quote.spreadUsd,
          learningState,
        }
      );

      if (tf === "15m" || tf === "1H" || tf === "4H") {
        newMarketSamples.push(...extractCompletedMarketSamples(analysis.signals, tf));
      }

      const plan = analysis.tradePlan;
      if (
        plan.status === "ACTIVE_SIGNAL" &&
        (plan.action === "BUY" || plan.action === "SELL") &&
        !plan.spreadBlocked
      ) {
        // Check entry freshness: don't recommend chasing if live price moved > 0.65R past entry
        const d = plan.action === "BUY" ? 1 : -1;
        const moveFromEntry = (quote.price - plan.entry) * d;
        const slHitAlready = (quote.price - plan.stopLoss) * d <= 0;
        const tooLate = moveFromEntry > plan.slDistanceUsd * 0.65;

        if (slHitAlready || tooLate) {
          timeframeSummaries.push({
            timeframe: tf,
            bias: analysis.bias,
            status: "WAIT",
            reason: tooLate
              ? "Sinyal sudah melaju — jangan kejar harga"
              : "Sinyal terakhir sudah invalid",
          });
          continue;
        }

        const prob = plan.calibratedProb ?? plan.confidence / 100;
        const gradeBonus = plan.grade === "A+" ? 14 : plan.grade === "A" ? 7 : 0;
        const rankScore =
          plan.confidence +
          prob * 25 +
          gradeBonus +
          TF_PREFERENCE_BONUS[tf];

        const tpDistanceUsd = Math.round(Math.abs(plan.singleTp - plan.entry) * 100) / 100;

        candidates.push({
          timeframe: tf,
          timeframeLabelId: TF_LABELS_ID[tf],
          action: plan.action,
          setupType: plan.setupType === "BOS" ? "BOS" : "PULLBACK",
          setupNameId: plan.setupNameId,
          grade: plan.grade,
          confidence: plan.confidence,
          calibratedProb: Math.round(prob * 100) / 100,
          score: Math.round(rankScore * 10) / 10,
          entry: plan.entry,
          stopLoss: plan.stopLoss,
          takeProfit: plan.singleTp,
          slDistanceUsd: plan.slDistanceUsd,
          tpDistanceUsd,
          rrRatio: plan.singleTpR,
          signalTime: plan.signalTime,
          badges: plan.v4Badges ?? [],
          featureSnapshot: plan.v4Features ?? {
            htfAligned: 0,
            dxyAligned: 0,
            adxStrength: 0.5,
            rsiZone: 0.5,
            srClearance: 0.7,
            hasSweepOrFvg: 0,
            sessionType: quote.session.isKillzone ? 1 : 0.5,
            setupType: plan.setupType === "PULLBACK" ? 1 : 0,
            timeframe: tf === "5m" ? 0.25 : tf === "15m" ? 0.5 : tf === "1H" ? 0.75 : 1,
            sessionName: quote.session.name,
            tfLabel: tf,
          },
          candles: bars.slice(-160),
          analysis,
        });

        timeframeSummaries.push({
          timeframe: tf,
          bias: analysis.bias,
          status: "SIGNAL",
          reason: `${plan.action} Grade ${plan.grade} (${plan.singleTpR}R)`,
        });
      } else {
        timeframeSummaries.push({
          timeframe: tf,
          bias: analysis.bias,
          status: "WAIT",
          reason: plan.spreadBlocked
            ? "Ditahan: spread melebar"
            : analysis.bias === "SIDEWAYS"
              ? "Pasar datar (ADX rendah)"
              : "Menunggu konfirmasi pullback/struktur",
        });
      }
    }

    // Background-safe throttled sample sync into Supabase (never slows response if skipped)
    if (newMarketSamples.length > 0) {
      void recalibrateWithUserTrades(newMarketSamples.slice(-60));
    }

    candidates.sort((a, b) => b.score - a.score);
    const bestCandidate = !spreadWide && !isRollover ? (candidates[0] ?? null) : null;

    let blockReason: string | null = null;
    if (spreadWide) {
      blockReason = `Spread live Swissquote sedang melebar ($${quote.spreadUsd.toFixed(2)}). Tahan entry sampai spread kembali normal (< $${maxNormalSpread.toFixed(2)}).`;
    } else if (isRollover) {
      blockReason =
        "Sedang jam Rollover harian (likuiditas tipis & spread rawan loncat). Tunggu sesi Asia/London dibuka.";
    }

    let waitReason: string | null = null;
    if (!bestCandidate) {
      if (blockReason) {
        waitReason = blockReason;
      } else {
        waitReason =
          "Belum ada setup berprobabilitas tinggi di 5m, 15m, 1H, maupun 4H. Disiplin tunggu — bot terus memantau otomatis.";
      }
    }

    const response: GuidedScanResponse = {
      scannedAtWib: getWibIsoTimestamp(),
      scanDurationMs: Date.now() - started,
      quote,
      mtfConfluence,
      readiness: {
        sessionName: quote.session.name,
        sessionLabelId: quote.session.labelId,
        isKillzone: quote.session.isKillzone,
        spreadStatus: spreadWide ? "WIDE" : "NORMAL",
        spreadLabelId: spreadWide
          ? `Melebar ($${quote.spreadUsd.toFixed(2)}) — Tahan Entry`
          : `Normal ($${quote.spreadUsd.toFixed(2)} · ${quote.spreadPips.toFixed(1)}p)`,
        macroTrend,
        macroLabelId,
        dxyLabelId,
        readyToTrade: !spreadWide && !isRollover,
        blockReason,
      },
      bestCandidate,
      waitReason,
      timeframeSummaries,
      learningInfo: {
        marketSamplesCount: learningBundle?.recentSamplesCount ?? 0,
        userTradesCount: learningBundle?.userTradesCount ?? 0,
        version: learningBundle?.state.version ?? 1,
      },
    };

    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memindai pasar XAU/USD";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
