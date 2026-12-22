"use client";

import type { DailySessionRecord, StoredTradePlan } from "./types";

const SESSIONS_KEY = "aurum_v4_local_sessions";
const PLANS_KEY = "aurum_v4_local_plans";

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadLocalSessions(): DailySessionRecord[] {
  if (typeof window === "undefined") return [];
  return safeParse<DailySessionRecord[]>(localStorage.getItem(SESSIONS_KEY), []);
}

export function saveLocalSessions(sessions: DailySessionRecord[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, 60)));
}

export function loadLocalPlans(): StoredTradePlan[] {
  if (typeof window === "undefined") return [];
  return safeParse<StoredTradePlan[]>(localStorage.getItem(PLANS_KEY), []);
}

export function saveLocalPlans(plans: StoredTradePlan[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(PLANS_KEY, JSON.stringify(plans.slice(0, 200)));
}

export function recomputeLocalSessionRollup(
  session: DailySessionRecord,
  allPlans: StoredTradePlan[]
): DailySessionRecord {
  const mine = allPlans.filter((p) => p.session_id === session.id);
  const closedExecuted = mine.filter((p) =>
    ["HIT_TP", "HIT_SL_PLUS", "HIT_SL", "CLOSED_MANUAL"].includes(p.status)
  );
  const netIdr = closedExecuted.reduce((s, p) => s + Number(p.realized_pnl_idr ?? 0), 0);
  const netUsc = closedExecuted.reduce((s, p) => s + Number(p.realized_pnl_usc ?? 0), 0);
  const netUsd = closedExecuted.reduce(
    (s, p) => s + Number(p.realized_pnl_usd ?? Number(p.realized_pnl_usc ?? 0) / 100),
    0
  );

  // Compare Hard Daily Lock in the session's native currency
  const rate = Math.max(1000, session.usd_idr_rate || 16500);
  let cmpPnl = netIdr;
  let cmpTarget = session.daily_profit_target_idr;
  let cmpLoss = session.daily_loss_limit_idr;

  if (session.account_mode === "DEMO_USD") {
    cmpPnl = netUsd;
    cmpTarget = session.daily_profit_target_native ?? session.daily_profit_target_idr / rate;
    cmpLoss = session.daily_loss_limit_native ?? session.daily_loss_limit_idr / rate;
  } else if (session.account_mode === "USC" && session.daily_profit_target_native != null) {
    cmpPnl = netUsc;
    cmpTarget = session.daily_profit_target_native;
    cmpLoss = session.daily_loss_limit_native ?? (session.daily_loss_limit_idr / rate) * 100;
  }

  let status = session.status;
  let lockedAt = session.locked_at_wib;
  if (status === "ACTIVE") {
    if (cmpTarget > 0 && cmpPnl >= cmpTarget) {
      status = "LOCKED_TARGET";
      lockedAt = lockedAt ?? new Date().toISOString();
    } else if (cmpLoss > 0 && cmpPnl <= -Math.abs(cmpLoss)) {
      status = "LOCKED_LOSS";
      lockedAt = lockedAt ?? new Date().toISOString();
    }
  }

  return {
    ...session,
    total_plans_generated: mine.length,
    total_executed: mine.filter((p) =>
      ["EXECUTING", "HIT_TP", "HIT_SL_PLUS", "HIT_SL", "CLOSED_MANUAL"].includes(p.status)
    ).length,
    total_skipped: mine.filter((p) => p.status === "SKIPPED").length,
    count_tp: mine.filter((p) => p.status === "HIT_TP").length,
    count_sl_plus: mine.filter((p) => p.status === "HIT_SL_PLUS").length,
    count_sl: mine.filter((p) => p.status === "HIT_SL").length,
    net_pnl_idr: Math.round(netIdr),
    net_pnl_usc: Math.round(netUsc * 100) / 100,
    net_pnl_usd: Math.round(netUsd * 100) / 100,
    status,
    locked_at_wib: lockedAt,
    updated_at: new Date().toISOString(),
  };
}
