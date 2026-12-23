import * as webpush from "web-push";
import { callAurumDb, isSupabaseConfigured } from "./supabaseServer";

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string | null;
  notify_signals: boolean;
  notify_sl_plus: boolean;
}

export interface AurumPushPayload {
  title: string;
  body: string;
  kind: "SIGNAL" | "SL_PLUS" | "BE_PLUS" | "HIT" | "TEST";
  url?: string;
  tag?: string;
  image?: string;
}

let vapidConfigured = false;

export function isPushConfigured(): boolean {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY &&
      process.env.VAPID_SUBJECT
  );
}

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subj = process.env.VAPID_SUBJECT || "mailto:alerts@aurum-terminal.app";
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subj, pub, priv);
  vapidConfigured = true;
  return true;
}

export function buildSignalCardImageUrl(
  baseUrl: string,
  params: {
    action: "BUY" | "SELL";
    tf: string;
    grade: string;
    entry: number;
    sl: number;
    tp: number;
    lot?: number;
  }
): string {
  const qs = new URLSearchParams({
    action: params.action,
    tf: params.tf,
    grade: params.grade,
    entry: params.entry.toFixed(2),
    sl: params.sl.toFixed(2),
    tp: params.tp.toFixed(2),
    ...(params.lot ? { lot: params.lot.toFixed(2) } : {}),
  });
  return `${baseUrl.replace(/\/$/, "")}/api/og/signal?${qs.toString()}`;
}

export async function sendPushToSingleSubscription(
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: AurumPushPayload
): Promise<{ ok: boolean; expired?: boolean; error?: string }> {
  if (!ensureVapidConfigured()) {
    return { ok: false, error: "Push belum aktif di server" };
  }
  try {
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      },
      JSON.stringify(payload),
      { TTL: 900, urgency: payload.kind === "SIGNAL" ? "high" : "normal" }
    );
    return { ok: true };
  } catch (err: unknown) {
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode?: number }).statusCode)
        : 0;
    if (statusCode === 404 || statusCode === 410) {
      return { ok: false, expired: true, error: "Subscription kadaluarsa" };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal mengirim notifikasi",
    };
  }
}

/**
 * Broadcasts a deduplicated Web Push notification to all subscribed devices.
 * Automatically removes expired endpoints (HTTP 404/410) from the database.
 */
export async function broadcastDeduplicatedPush(
  eventKey: string,
  payload: AurumPushPayload
): Promise<{ sent: number; skippedDuplicate: boolean; failed: number }> {
  if (!isSupabaseConfigured() || !ensureVapidConfigured()) {
    return { sent: 0, skippedDuplicate: false, failed: 0 };
  }

  const dedupe = await callAurumDb<{ should_send: boolean }>(
    "check_and_log_push_event",
    { event_key: eventKey, kind: payload.kind }
  );

  if (!dedupe.should_send) {
    return { sent: 0, skippedDuplicate: true, failed: 0 };
  }

  const { subscriptions } = await callAurumDb<{
    subscriptions: PushSubscriptionRow[];
  }>("list_push_subscriptions");

  const targets = (subscriptions ?? []).filter((s) =>
    payload.kind === "SIGNAL" ? s.notify_signals : s.notify_sl_plus
  );

  let sent = 0;
  let failed = 0;

  await Promise.all(
    targets.map(async (row) => {
      const res = await sendPushToSingleSubscription(
        {
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth },
        },
        payload
      );
      if (res.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (res.expired) {
          await callAurumDb("delete_push_subscription", {
            endpoint: row.endpoint,
          }).catch(() => {});
        }
      }
    })
  );

  return { sent, skippedDuplicate: false, failed };
}
