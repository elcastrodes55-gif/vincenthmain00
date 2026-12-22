import { NextRequest, NextResponse } from "next/server";
import { buildAsymmetricDailyDefaults, DEFAULT_CENT_CONTRACT_OZ, idrToUsc } from "@/lib/lotSizing";
import { fetchLiveUsdIdrRate } from "@/lib/marketData";
import { isPinEnabled, isRequestPinUnlocked } from "@/lib/pinAuth";
import { callAurumDb, getStorageMode, isSupabaseConfigured } from "@/lib/supabaseServer";
import type { DailySessionRecord, StoredTradePlan } from "@/lib/types";
import { getWibDateString } from "@/lib/wibTime";

export const dynamic = "force-dynamic";

interface SessionStateDb {
  session: DailySessionRecord | null;
  last_config: DailySessionRecord | null;
  plans: StoredTradePlan[];
}

export async function GET(req: NextRequest) {
  const todayWib = getWibDateString();
  const [usdIdrRate, storageMode] = await Promise.all([
    fetchLiveUsdIdrRate(),
    Promise.resolve(getStorageMode()),
  ]);

  const pinRequired = isPinEnabled();
  const unlocked = isRequestPinUnlocked(req);

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      storageMode: "local",
      todayWib,
      usdIdrRate,
      pinRequired,
      unlocked,
      session: null,
      lastConfig: null,
      plans: [],
    });
  }

  try {
    const db = await callAurumDb<SessionStateDb>("get_session_state", {
      session_date_wib: todayWib,
    });
    return NextResponse.json(
      {
        storageMode,
        todayWib,
        usdIdrRate,
        pinRequired,
        unlocked,
        session: db.session,
        lastConfig: db.last_config,
        plans: db.plans ?? [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat sesi harian";
    return NextResponse.json({ error: message, storageMode: "local", todayWib, usdIdrRate }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isRequestPinUnlocked(req)) {
    return NextResponse.json(
      { error: "Masukkan PIN akses pribadi terlebih dahulu.", pinRequired: true },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: "start" | "close_manual";
      session_id?: string;
      account_mode?: "USC" | "IDR";
      starting_balance_idr?: number;
      usd_idr_rate?: number;
      cent_contract_oz?: number;
      lot_mode?: "DYNAMIC" | "FIXED_001";
      risk_per_trade_idr?: number;
      daily_profit_target_idr?: number;
      daily_loss_limit_idr?: number;
    };

    const todayWib = getWibDateString();

    if (!isSupabaseConfigured()) {
      return NextResponse.json({
        storageMode: "local",
        todayWib,
        session: null,
        plans: [],
      });
    }

    if (body.action === "close_manual" && body.session_id) {
      const db = await callAurumDb<{ session: DailySessionRecord }>(
        "close_session_manual",
        { session_id: body.session_id }
      );
      return NextResponse.json({
        storageMode: "supabase",
        todayWib,
        session: db.session,
      });
    }

    const rate = Math.max(1000, Number(body.usd_idr_rate) || (await fetchLiveUsdIdrRate()));
    const balanceIdr = Math.max(10_000, Number(body.starting_balance_idr) || 100_000);
    const defaults = buildAsymmetricDailyDefaults(balanceIdr, rate);

    const payload = {
      session_date_wib: todayWib,
      account_mode: body.account_mode === "IDR" ? "IDR" : "USC",
      starting_balance_idr: balanceIdr,
      starting_balance_usc: idrToUsc(balanceIdr, rate),
      usd_idr_rate: rate,
      cent_contract_oz: Math.max(
        0.1,
        Number(body.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ
      ),
      lot_mode: body.lot_mode === "FIXED_001" ? "FIXED_001" : "DYNAMIC",
      risk_per_trade_idr: Math.max(
        500,
        Number(body.risk_per_trade_idr) || defaults.riskPerTradeIdr
      ),
      daily_profit_target_idr: Math.max(
        1000,
        Number(body.daily_profit_target_idr) || defaults.dailyProfitTargetIdr
      ),
      daily_loss_limit_idr: Math.max(
        1000,
        Number(body.daily_loss_limit_idr) || defaults.dailyLossLimitIdr
      ),
    };

    const db = await callAurumDb<{
      session: DailySessionRecord;
      plans: StoredTradePlan[];
    }>("start_session", payload);

    return NextResponse.json({
      storageMode: "supabase",
      todayWib,
      session: db.session,
      plans: db.plans ?? [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan sesi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
