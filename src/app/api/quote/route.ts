import { NextRequest, NextResponse } from "next/server";
import { fetchLiveSpotQuote, fetchSpotCandles } from "@/lib/marketData";
import type { Timeframe } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_TFS = new Set<Timeframe>(["1m", "5m", "15m", "30m", "1H", "4H", "1D"]);

export async function GET(req: NextRequest) {
  try {
    const tfParam = (req.nextUrl.searchParams.get("tf") ?? "15m") as Timeframe;
    const tf: Timeframe = VALID_TFS.has(tfParam) ? tfParam : "15m";
    const includeLatestBar = req.nextUrl.searchParams.get("bar") === "1";

    const [quote, latestBars] = await Promise.all([
      fetchLiveSpotQuote(),
      includeLatestBar
        ? fetchSpotCandles(tf, 3).then((r) => r.candles.slice(-2)).catch(() => [])
        : Promise.resolve([]),
    ]);

    return NextResponse.json(
      { quote, latestBars },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch live XAUUSD quote";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
