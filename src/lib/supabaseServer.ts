/**
 * Server-only Supabase persistence client for AURUM Terminal.
 * NEVER imports or exposes any secret into browser bundles (no NEXT_PUBLIC_* keys).
 *
 * Connection precedence:
 * 1. Direct PostgREST RPC via SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (standard)
 * 2. Authenticated Supabase Edge Function via SUPABASE_URL + AURUM_DB_SECRET (server-only)
 * 3. Graceful local fallback when neither is configured (local dev without env)
 */

export type StorageMode = "supabase" | "local";

export function isSupabaseConfigured(): boolean {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bridgeSecret = process.env.AURUM_DB_SECRET;
  return Boolean(url && (serviceKey || bridgeSecret));
}

export function getStorageMode(): StorageMode {
  return isSupabaseConfigured() ? "supabase" : "local";
}

export async function callAurumDb<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bridgeSecret = process.env.AURUM_DB_SECRET;

  if (!url || (!serviceKey && !bridgeSecret)) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }

  let res: Response;
  if (serviceKey) {
    res = await fetch(`${url}/rest/v1/rpc/aurum_db_exec`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_secret: "",
        p_action: action,
        p_payload: payload,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
  } else {
    res = await fetch(`${url}/functions/v1/aurum-db`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-aurum-db-secret": bridgeSecret!,
      },
      body: JSON.stringify({ action, payload }),
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase DB error (${res.status}): ${errText.slice(0, 200)}`);
  }

  return (await res.json()) as T;
}
