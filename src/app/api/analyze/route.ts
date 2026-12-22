import { NextRequest, NextResponse } from "next/server";
import { fetchLiveSpotQuote, fetchSpotCandles } from "@/lib/marketData";
import { analyzeXAUUSD, evaluateQuickBias } from "@/lib/signalEngine";
import type { MtfBiasItem, Timeframe } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_TFS = new Set<Timeframe>(["1m", "5m", "15m", "30m", "1H", "4H", "1D"]);
const MTF_LIST: Timeframe[] = ["15m", "1H", "4H", "1D"];

export async function GET(req: NextRequest) {
  try {
    const tfParam = (req.nextUrl.searchParams.get("tf") ?? "15m") as Timeframe;
    const tf: Timeframe = VALID_TFS.has(tfParam) ? tfParam : "15m";
    const targetBars = tf === "1D" ? 360 : 500;

    // Fetch active timeframe candles, live quote, and MTF quick-bias candles in parallel
    const [primaryRes, quote, ...mtfResults] = await Promise.all([
      fetchSpotCandles(tf, targetBars),
      fetchLiveSpotQuote(),
      ...MTF_LIST.map((mtf) =>
        mtf === tf
          ? Promise.resolve(null)
          : fetchSpotCandles(mtf, 220)
              .then((r) => ({ tf: mtf, candles: r.candles }))
              .catch(() => null)
      ),
    ]);

    const candles = primaryRes.candles;

    // Sync final candle close/high/low gently with live spot price if within sane bounds
    if (candles.length > 0 && quote.price > 0) {
      const last = candles[candles.length - 1];
      if (Math.abs(quote.price - last.close) / last.close < 0.02) {
        last.close = quote.price;
        if (quote.price > last.high) last.high = quote.price;
        if (quote.price < last.low) last.low = quote.price;
      }
    }

    const analysis = analyzeXAUUSD(candles, tf, quote.price > 0 ? quote.price : undefined);

    const mtfConfluence: MtfBiasItem[] = MTF_LIST.map((mtf, idx) => {
      if (mtf === tf) {
        const q = evaluateQuickBias(candles);
        return { timeframe: mtf, ...q };
      }
      const res = mtfResults[idx];
      if (res && res.candles.length >= 60) {
        const q = evaluateQuickBias(res.candles);
        return { timeframe: mtf, ...q };
      }
      return {
        timeframe: mtf,
        bias: "SIDEWAYS",
        adx: 0,
        rsi: 50,
        priceVsEma50Pct: 0,
      };
    });

    return NextResponse.json(
      {
        timeframe: tf,
        source: primaryRes.source,
        candles,
        quote,
        analysis,
        mtfConfluence,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Analysis pipeline failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
