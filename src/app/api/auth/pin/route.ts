import { NextRequest, NextResponse } from "next/server";
import {
  isPinEnabled,
  isRequestPinUnlocked,
  PIN_COOKIE_NAME,
  verifyPinInput,
} from "@/lib/pinAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return NextResponse.json({
    pinRequired: isPinEnabled(),
    unlocked: isRequestPinUnlocked(req),
  });
}

export async function POST(req: NextRequest) {
  if (!isPinEnabled()) {
    return NextResponse.json({ pinRequired: false, unlocked: true });
  }
  try {
    const body = (await req.json()) as { pin?: string };
    const res = verifyPinInput(String(body?.pin ?? ""));
    if (!res.valid || !res.token) {
      return NextResponse.json(
        { error: "PIN salah. Coba lagi.", unlocked: false },
        { status: 401 }
      );
    }
    const response = NextResponse.json({ pinRequired: true, unlocked: true });
    response.cookies.set(PIN_COOKIE_NAME, res.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Payload PIN tidak valid" }, { status: 400 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ pinRequired: isPinEnabled(), unlocked: !isPinEnabled() });
  response.cookies.delete(PIN_COOKIE_NAME);
  return response;
}
