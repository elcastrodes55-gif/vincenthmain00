import { NextRequest, NextResponse } from "next/server";
import { triggerAutoLearningIfNeeded } from "@/lib/learningServer";
import {
  buildNativeDailyDefaults,
  DEFAULT_BALANCE_DEMO_USD,
  DEFAULT_BALANCE_IDR,
  DEFAULT_BALANCE_USC,
  DEFAULT_CENT_CONTRACT_OZ,
  idrToUsc,
  round2,
  roundIdr,
  uscToIdr,
  usdToIdr,
} from "@/lib/lotSizing";
import { fetchLiveUsdIdrRate } from "@/lib/marketData";
import { isPinEnabled, isRequestPinUnlocked } from "@/lib/pinAuth";
import { callAurumDb, getStorageMode, isSupabaseConfigured } from "@/lib/supabaseServer";
import type { AccountMode, DailySessionRecord, StoredTradePlan } from "@/lib/types";
import { getWibDateString } from "@/lib/wibTime";

export const dynamic = "force-dynamic";

interface SessionStateDb {
  session: DailySessionRecord | null;
  last_config: DailySessionRecord | null;
  plans: StoredTradePlan[];
}

function normalizeAccountMode(raw: unknown): AccountMode {
  if (raw === "IDR" || raw === "DEMO_USD" || raw === "USC") return raw;
  return "USC";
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
    return NextResponse.json(
      { error: message, storageMode: "local", todayWib, usdIdrRate },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isRequestPinUnlocked(req)) {
    return NextResponse.json(
      { error: "Masukkan PIN akses terlebih dahulu.", pinRequired: true },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: "start" | "pause" | "resume" | "close_manual";
      session_id?: string;
      account_mode?: AccountMode;
      /** Native currency inputs (USC for Cent, IDR for Standard, USD for Demo USD) */
      starting_balance_native?: number;
      risk_per_trade_native?: number;
      daily_profit_target_native?: number;
      daily_loss_limit_native?: number;
      /** Backward-compatible IDR inputs */
      starting_balance_idr?: number;
      risk_per_trade_idr?: number;
      daily_profit_target_idr?: number;
      daily_loss_limit_idr?: number;
      usd_idr_rate?: number;
      cent_contract_oz?: number;
      lot_mode?: "DYNAMIC" | "FIXED_001";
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

    if ((body.action === "pause" || body.action === "close_manual") && body.session_id) {
      const db = await callAurumDb<{ session: DailySessionRecord }>("pause_session", {
        session_id: body.session_id,
      });
      // Efficient automatic self-learning when user exits/pauses a trading session
      void triggerAutoLearningIfNeeded("SESSION_FINISHED");
      return NextResponse.json({
        storageMode: "supabase",
        todayWib,
        session: db.session,
      });
    }

    if (body.action === "resume" && body.session_id) {
      const db = await callAurumDb<{
        session: DailySessionRecord;
        plans: StoredTradePlan[];
      }>("resume_session", {
        session_id: body.session_id,
      });
      return NextResponse.json({
        storageMode: "supabase",
        todayWib,
        session: db.session,
        plans: db.plans ?? [],
      });
    }

    const mode = normalizeAccountMode(body.account_mode);
    const rate = Math.max(1000, Number(body.usd_idr_rate) || (await fetchLiveUsdIdrRate()));

    let balanceNative: number;
    if (typeof body.starting_balance_native === "number" && body.starting_balance_native > 0) {
      balanceNative = body.starting_balance_native;
    } else if (typeof body.starting_balance_idr === "number" && body.starting_balance_idr > 0) {
      balanceNative =
        mode === "USC"
          ? idrToUsc(body.starting_balance_idr, rate)
          : mode === "DEMO_USD"
            ? round2(body.starting_balance_idr / rate)
            : body.starting_balance_idr;
    } else {
      balanceNative =
        mode === "USC"
          ? DEFAULT_BALANCE_USC
          : mode === "DEMO_USD"
            ? DEFAULT_BALANCE_DEMO_USD
            : DEFAULT_BALANCE_IDR;
    }

    const defaults = buildNativeDailyDefaults(mode, balanceNative);

    const riskNative = Math.max(
      mode === "IDR" ? 500 : 1,
      Number(body.risk_per_trade_native) || defaults.riskPerTrade
    );
    const lossNative = Math.max(
      mode === "IDR" ? 1000 : 2,
      Number(body.daily_loss_limit_native) || defaults.dailyLossLimit
    );
    const targetNative = Math.max(
      mode === "IDR" ? 1000 : 2,
      Number(body.daily_profit_target_native) || defaults.dailyProfitTarget
    );

    let startingBalanceIdr: number;
    let startingBalanceUsc: number;
    let startingBalanceUsd: number;
    let riskIdr: number;
    let lossIdr: number;
    let targetIdr: number;

    if (mode === "USC") {
      startingBalanceUsc = round2(defaults.balanceNative);
      startingBalanceUsd = round2(startingBalanceUsc / 100);
      startingBalanceIdr = uscToIdr(startingBalanceUsc, rate);
      riskIdr = uscToIdr(riskNative, rate);
      lossIdr = uscToIdr(lossNative, rate);
      targetIdr = uscToIdr(targetNative, rate);
    } else if (mode === "DEMO_USD") {
      startingBalanceUsd = round2(defaults.balanceNative);
      startingBalanceUsc = round2(startingBalanceUsd * 100);
      startingBalanceIdr = usdToIdr(startingBalanceUsd, rate);
      riskIdr = usdToIdr(riskNative, rate);
      lossIdr = usdToIdr(lossNative, rate);
      targetIdr = usdToIdr(targetNative, rate);
    } else {
      startingBalanceIdr = roundIdr(defaults.balanceNative);
      startingBalanceUsc = idrToUsc(startingBalanceIdr, rate);
      startingBalanceUsd = round2(startingBalanceIdr / rate);
      riskIdr = roundIdr(riskNative);
      lossIdr = roundIdr(lossNative);
      targetIdr = roundIdr(targetNative);
    }

    const payload = {
      session_date_wib: todayWib,
      account_mode: mode,
      starting_balance_idr: startingBalanceIdr,
      starting_balance_usc: startingBalanceUsc,
      starting_balance_usd: startingBalanceUsd,
      usd_idr_rate: rate,
      cent_contract_oz: Math.max(
        0.1,
        Number(body.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ
      ),
      lot_mode: body.lot_mode === "FIXED_001" ? "FIXED_001" : "DYNAMIC",
      risk_per_trade_idr: riskIdr,
      daily_profit_target_idr: targetIdr,
      daily_loss_limit_idr: lossIdr,
      risk_per_trade_native: round2(riskNative),
      daily_profit_target_native: round2(targetNative),
      daily_loss_limit_native: round2(lossNative),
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
