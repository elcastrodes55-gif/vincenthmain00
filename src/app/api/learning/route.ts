import { NextRequest, NextResponse } from "next/server";
import { getOrBootstrapLearningState } from "@/lib/learningServer";
import { isRequestPinUnlocked } from "@/lib/pinAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await getOrBootstrapLearningState(false);
    return NextResponse.json(res, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat data belajar bot";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isRequestPinUnlocked(req)) {
    return NextResponse.json(
      { error: "Masukkan PIN akses pribadi untuk memperbarui kalibrasi.", pinRequired: true },
      { status: 401 }
    );
  }
  try {
    const res = await getOrBootstrapLearningState(true);
    return NextResponse.json({ ...res, recalibrated: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal kalibrasi ulang";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
