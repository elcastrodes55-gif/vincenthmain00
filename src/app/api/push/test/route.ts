import { NextRequest, NextResponse } from "next/server";
import {
  buildSignalCardImageUrl,
  sendPushToSingleSubscription,
} from "@/lib/pushServer";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      kind?: "SIGNAL" | "SL_PLUS";
      subscription?: {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
    };

    const sub = body.subscription;
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      return NextResponse.json(
        { error: "Aktifkan notifikasi perangkat terlebih dahulu." },
        { status: 400 }
      );
    }

    const origin =
      req.nextUrl.origin ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://aurum-xauusd-pi.vercel.app");

    const isSignal = body.kind !== "SL_PLUS";

    const payload = isSignal
      ? {
          title: "Sinyal BUY XAU/USD · 15m (Grade A+)",
          body: "Entry 3605.50 · SL 3600.20 · TP 3618.40 · Lot 0.06",
          kind: "SIGNAL" as const,
          url: "/trade",
          tag: "aurum-test-signal",
          image: buildSignalCardImageUrl(origin, {
            action: "BUY",
            tf: "15m",
            grade: "A+",
            entry: 3605.5,
            sl: 3600.2,
            tp: 3618.4,
            lot: 0.06,
          }),
        }
      : {
          title: "Pasang SL+ Sekarang · XAU/USD",
          body: "Geser SL ke 3608.90 untuk mengunci profit +32 USC.",
          kind: "SL_PLUS" as const,
          url: "/trade",
          tag: "aurum-test-slplus",
        };

    const res = await sendPushToSingleSubscription(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      },
      payload
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error ?? "Gagal mengirim notifikasi uji coba" },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengirim uji notifikasi" },
      { status: 500 }
    );
  }
}
