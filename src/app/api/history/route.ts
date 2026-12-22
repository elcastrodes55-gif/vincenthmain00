import { NextResponse } from "next/server";
import { callAurumDb, isSupabaseConfigured } from "@/lib/supabaseServer";
import type { DailySessionRecord, StoredTradePlan } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      storageMode: "local",
      sessions: [],
      plans: [],
    });
  }

  try {
    const db = await callAurumDb<{
      sessions: DailySessionRecord[];
      plans: StoredTradePlan[];
    }>("get_history", { limit_days: 60, limit_plans: 150 });

    return NextResponse.json(
      {
        storageMode: "supabase",
        sessions: db.sessions ?? [],
        plans: db.plans ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat riwayat trading";
    return NextResponse.json({ error: message, storageMode: "local", sessions: [], plans: [] }, { status: 500 });
  }
}
