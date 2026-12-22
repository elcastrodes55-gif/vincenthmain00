import { NextResponse } from "next/server";
import { getOrBootstrapLearningState } from "@/lib/learningServer";

export const dynamic = "force-dynamic";

/**
 * Returns clean, trader-useful performance insights (win rate, strongest session,
 * strongest timeframe, and simple accuracy trend). Internal ML calibration runs
 * 100% automatically on the server with zero manual button.
 */
export async function GET() {
  try {
    const res = await getOrBootstrapLearningState();
    const m = res.state.metrics_summary;
    const personal = res.state.weights_json.personal;

    return NextResponse.json(
      {
        summary: {
          personalWinRatePct: m.personalWinRatePct,
          marketWinRatePct: m.marketWinRatePct,
          bestSession: m.bestSession,
          bestTimeframe: m.bestTimeframe,
          totalEvaluatedTrades: res.userTradesCount,
          accuracyTrend: m.accuracyTrend ?? [],
          bySession: personal.bySession ?? {},
          byTimeframe: personal.byTimeframe ?? {},
        },
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat ringkasan performa";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
