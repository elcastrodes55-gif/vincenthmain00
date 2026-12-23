import { NextRequest, NextResponse } from "next/server";
import { isPushConfigured } from "@/lib/pushServer";
import { callAurumDb, isSupabaseConfigured } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      enabled: isPushConfigured(),
      publicKey: process.env.VAPID_PUBLIC_KEY ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  if (!isPushConfigured() || !isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Layanan notifikasi latar belakang belum siap." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      subscription?: {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      notify_signals?: boolean;
      notify_sl_plus?: boolean;
    };

    const endpoint = body.subscription?.endpoint?.trim();
    const p256dh = body.subscription?.keys?.p256dh?.trim();
    const auth = body.subscription?.keys?.auth?.trim();

    if (!endpoint || !p256dh || !auth || !endpoint.startsWith("https://")) {
      return NextResponse.json(
        { error: "Data langganan notifikasi tidak valid." },
        { status: 400 }
      );
    }

    await callAurumDb("upsert_push_subscription", {
      endpoint,
      p256dh,
      auth,
      user_agent: req.headers.get("user-agent") ?? "",
      notify_signals: body.notify_signals ?? true,
      notify_sl_plus: body.notify_sl_plus ?? true,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengaktifkan notifikasi" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true });
  }

  try {
    const body = (await req.json()) as { endpoint?: string };
    if (body.endpoint) {
      await callAurumDb("delete_push_subscription", { endpoint: body.endpoint });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menonaktifkan notifikasi" },
      { status: 500 }
    );
  }
}
