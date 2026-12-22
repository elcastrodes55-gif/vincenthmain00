import { NextRequest, NextResponse } from "next/server";
import { recalibrateWithUserTrades } from "@/lib/learningServer";
import { isRequestPinUnlocked } from "@/lib/pinAuth";
import { callAurumDb, isSupabaseConfigured } from "@/lib/supabaseServer";
import type { DailySessionRecord, PlanStatus, StoredTradePlan } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isRequestPinUnlocked(req)) {
    return NextResponse.json(
      { error: "Masukkan PIN akses pribadi terlebih dahulu.", pinRequired: true },
      { status: 401 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ storageMode: "local", ok: true });
  }

  try {
    const body = (await req.json()) as {
      action: "create" | "enter" | "mark_sl_plus" | "close";
      session_id?: string;
      plan_id?: string;
      timeframe?: string;
      side?: "BUY" | "SELL";
      setup_type?: string;
      grade?: "A+" | "A" | "B";
      confidence?: number;
      lot_size?: number;
      signal_entry?: number;
      actual_mt5_entry?: number;
      stop_loss?: number;
      take_profit?: number;
      sl_distance_usd?: number;
      est_risk_idr?: number;
      est_reward_idr?: number;
      feature_snapshot?: Record<string, unknown>;
      status?: PlanStatus;
      realized_pnl_idr?: number;
      realized_pnl_usc?: number;
      sl_plus_reached?: boolean;
    };

    if (body.action === "create") {
      const db = await callAurumDb<{
        plan: StoredTradePlan;
        session: DailySessionRecord;
        already_active: boolean;
      }>("create_plan", {
        session_id: body.session_id,
        timeframe: body.timeframe,
        action: body.side,
        setup_type: body.setup_type ?? "PULLBACK",
        grade: body.grade ?? "A",
        confidence: Math.round(Number(body.confidence) || 75),
        lot_size: Number(body.lot_size) || 0.01,
        signal_entry: Number(body.signal_entry),
        stop_loss: Number(body.stop_loss),
        take_profit: Number(body.take_profit),
        sl_distance_usd: Number(body.sl_distance_usd),
        est_risk_idr: Number(body.est_risk_idr),
        est_reward_idr: Number(body.est_reward_idr),
        feature_snapshot: body.feature_snapshot ?? {},
      });
      return NextResponse.json({ storageMode: "supabase", ...db });
    }

    if (body.action === "enter") {
      const db = await callAurumDb<{
        plan: StoredTradePlan;
        session: DailySessionRecord;
      }>("enter_plan", {
        plan_id: body.plan_id,
        actual_mt5_entry: body.actual_mt5_entry ?? null,
      });
      return NextResponse.json({ storageMode: "supabase", ...db });
    }

    if (body.action === "mark_sl_plus") {
      const db = await callAurumDb<{ plan: StoredTradePlan }>("mark_sl_plus", {
        plan_id: body.plan_id,
      });
      return NextResponse.json({ storageMode: "supabase", ...db });
    }

    if (body.action === "close") {
      const db = await callAurumDb<{
        plan: StoredTradePlan;
        session: DailySessionRecord;
      }>("close_plan", {
        plan_id: body.plan_id,
        status: body.status,
        realized_pnl_idr: Number(body.realized_pnl_idr ?? 0),
        realized_pnl_usc: Number(body.realized_pnl_usc ?? 0),
        sl_plus_reached: body.sl_plus_reached,
      });

      // Automatically recalibrate Layer-2 Personal MT5 Learning whenever a real execution closes!
      let learningUpdated = false;
      if (body.status && body.status !== "SKIPPED") {
        const res = await recalibrateWithUserTrades();
        learningUpdated = Boolean(res);
      }

      return NextResponse.json({
        storageMode: "supabase",
        ...db,
        learningUpdated,
      });
    }

    return NextResponse.json({ error: "Aksi plan tidak dikenali" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memperbarui rencana";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
