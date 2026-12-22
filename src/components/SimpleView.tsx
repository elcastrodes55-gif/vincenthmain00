"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { getSimpleAdvice, type AdviceKind } from "@/lib/simpleAdvice";
import type {
  AnalysisResult,
  LiveQuote,
  OverlayVisibility,
  Timeframe,
} from "@/lib/types";

interface Props {
  analysis: AnalysisResult | null;
  quote: LiveQuote | null;
  livePrice: number | null;
  tickDir: "up" | "down" | "flat";
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  streamMode: "WS" | "STREAM" | "CONNECTING";
  errorMsg: string | null;
  onRetry: () => void;
  chart: ReactNode;
}

export const SIMPLE_VISIBILITY: OverlayVisibility = {
  srZones: false,
  tradePlan: true,
  signals: true,
  emas: false,
};

const TONE: Record<AdviceKind, { color: string; label: string }> = {
  BUY: { color: "#22C55E", label: "SINYAL BELI" },
  SELL: { color: "#EF4444", label: "SINYAL JUAL" },
  TAKE_PROFIT: { color: "#D4A853", label: "AMBIL UNTUNG" },
  STOP: { color: "#EF4444", label: "STOP LOSS" },
  HOLD: { color: "#8F9AA9", label: "POSISI BERJALAN" },
  LATE: { color: "#8F9AA9", label: "TERLAMBAT" },
  WAIT: { color: "#8F9AA9", label: "BELUM ADA SINYAL" },
};

const fmt = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Row({
  label,
  hint,
  value,
  color,
  done,
}: {
  label: string;
  hint: string;
  value: number;
  color: string;
  done?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-medium text-[#E6EAF0]">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
          {label}
          {done && (
            <span className="rounded-sm border border-[#D4A853]/50 px-1.5 text-[10px] font-semibold text-[#D4A853]">
              TERCAPAI
            </span>
          )}
        </div>
        <div className="mt-0.5 pl-4 text-xs text-[#5C6777]">{hint}</div>
      </div>
      <div className="font-mono text-base font-semibold tabular-nums text-[#E6EAF0]">
        {fmt(value)}
      </div>
    </div>
  );
}

export default function SimpleView(p: Props) {
  const plan = p.analysis?.tradePlan ?? null;
  const price = p.livePrice ?? p.quote?.price ?? null;
  const advice = getSimpleAdvice(plan, price);
  const tone = TONE[advice.kind];
  const showLevels =
    plan && plan.status === "ACTIVE_SIGNAL" && plan.direction !== 0;
  const bias = p.analysis?.bias;
  const biasText =
    bias === "BULLISH"
      ? "Cenderung NAIK"
      : bias === "BEARISH"
        ? "Cenderung TURUN"
        : "Bergerak datar (sideways)";
  const conf = plan?.confidence ?? 0;
  const live = p.streamMode !== "CONNECTING";

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#0B0D10] text-[#E6EAF0]">
      <header className="sticky top-0 z-30 border-b border-[#1E242E] bg-[#0B0D10]/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center border border-[#D4A853]/50 bg-[#D4A853]/10 font-mono text-xs font-bold text-[#D4A853]">
              Au
            </div>
            <div className="leading-tight">
              <div className="whitespace-nowrap text-sm font-semibold">Emas XAU/USD</div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#5C6777]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${live ? "bg-[#22C55E]" : "bg-[#5C6777]"}`}
                />
                {live ? "Harga langsung" : "Menghubungkan…"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              key={`${price}-${p.tickDir}`}
              data-testid="simple-live-price"
              className={`font-mono text-lg font-semibold tabular-nums sm:text-xl ${
                p.tickDir === "up" ? "flash-up" : p.tickDir === "down" ? "flash-down" : ""
              }`}
            >
              {price !== null ? fmt(price) : "—"}
            </div>
            <nav
              aria-label="Mode tampilan"
              className="flex rounded-md border border-[#1E242E] bg-[#101318] p-0.5 text-xs font-medium"
            >
              <span className="rounded px-3 py-1.5 bg-[#19202B] text-[#E6EAF0]">Simple</span>
              <Link
                href="/"
                className="rounded px-3 py-1.5 text-[#8F9AA9] hover:text-[#E6EAF0]"
              >
                Pro
              </Link>
            </nav>
          </div>
        </div>
      </header>

      {p.errorMsg && (
        <div className="flex items-center justify-between gap-3 border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2 text-xs text-[#FCA5A5]">
          <span>Koneksi data bermasalah. Coba muat ulang.</span>
          <button
            type="button"
            onClick={p.onRetry}
            className="min-h-9 rounded border border-[#EF4444]/50 px-3 hover:bg-[#EF4444]/20"
          >
            Muat Ulang
          </button>
        </div>
      )}

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* Signal column */}
        <section className="order-1 flex flex-col gap-4 lg:order-2">
          <div
            data-testid="simple-signal-card"
            className="rounded-lg border border-[#1E242E] bg-[#101318] p-5"
            style={{ borderTopColor: tone.color, borderTopWidth: 3 }}
          >
            <div className="text-[11px] font-semibold tracking-[0.14em]" style={{ color: tone.color }}>
              {tone.label}
            </div>
            <div
              data-testid="simple-advice-title"
              className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-4xl"
              style={{ color: advice.kind === "WAIT" || advice.kind === "LATE" || advice.kind === "HOLD" ? "#E6EAF0" : tone.color }}
            >
              {advice.title}
            </div>
            <p className="mt-3 text-[15px] leading-relaxed text-[#A8B2C0]">{advice.detail}</p>

            <div className="mt-5 flex items-center justify-between border-t border-[#1E242E] pt-4 text-sm">
              <span className="text-[#8F9AA9]">Arah pasar</span>
              <span className="font-medium">{biasText}</span>
            </div>
            {showLevels && (
              <div className="mt-3 flex items-center justify-between gap-4 text-sm">
                <span className="text-[#8F9AA9]">Keyakinan bot</span>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#1E242E]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.min(100, Math.max(0, conf))}%`, background: tone.color }}
                    />
                  </div>
                  <span className="font-mono text-xs tabular-nums">{Math.round(conf)}%</span>
                </div>
              </div>
            )}
          </div>

          {showLevels && plan && price !== null && (
            <div className="rounded-lg border border-[#1E242E] bg-[#101318] px-5 py-2">
              <div className="divide-y divide-[#1E242E]">
                <Row label="Titik masuk" hint="Harga untuk membuka posisi" value={plan.entry} color="#E6EAF0" />
                <Row label="Batas rugi (SL)" hint="Tutup posisi jika harga sampai sini" value={plan.stopLoss} color="#EF4444" />
                <Row label="Target profit 1" hint="Ambil sebagian untung" value={plan.tp1} color="#22C55E" done={(price - plan.tp1) * plan.direction >= 0} />
                <Row label="Target profit 2" hint="Ambil sebagian besar" value={plan.tp2} color="#22C55E" done={(price - plan.tp2) * plan.direction >= 0} />
                <Row label="Target profit 3" hint="Target terjauh" value={plan.tp3} color="#22C55E" done={(price - plan.tp3) * plan.direction >= 0} />
              </div>
            </div>
          )}
        </section>

        {/* Chart column */}
        <section className="order-2 lg:order-1">
          <div className="overflow-hidden rounded-lg border border-[#1E242E] bg-[#0B0D10]">
            <div className="flex items-center justify-between border-b border-[#1E242E] px-3 py-2">
              <span className="text-xs text-[#8F9AA9]">Grafik candlestick</span>
              <div className="flex rounded-md border border-[#1E242E] bg-[#101318] p-0.5 text-xs font-medium">
                {(["15m", "1H", "4H"] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => p.onTimeframeChange(tf)}
                    className={`min-h-8 min-w-12 rounded px-3 ${
                      p.timeframe === tf ? "bg-[#19202B] text-[#E6EAF0]" : "text-[#8F9AA9]"
                    }`}
                  >
                    {tf === "15m" ? "15 mnt" : tf === "1H" ? "1 jam" : "4 jam"}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-[48dvh] min-h-[320px] lg:h-[620px]">{p.chart}</div>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2 text-[11px] leading-relaxed text-[#5C6777]">
        Sinyal dari bot adalah panduan berbasis statistik, bukan jaminan untung. Pakai risiko kecil
        (maksimal 1–2% modal per transaksi) dan selalu pasang batas rugi (SL).
      </footer>
    </div>
  );
}
