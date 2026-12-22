import type { TradePlan } from "./types";

export type AdviceKind =
  | "BUY"
  | "SELL"
  | "TAKE_PROFIT"
  | "STOP"
  | "HOLD"
  | "LATE"
  | "WAIT";

export interface SimpleAdvice {
  kind: AdviceKind;
  /** Big headline, plain Indonesian */
  title: string;
  /** One-line plain explanation */
  detail: string;
  /** 0 = none, 1..3 reached target level */
  tpReached: 0 | 1 | 2 | 3;
}

/** Maps the bot's trade plan + live price into one plain-language instruction. */
export function getSimpleAdvice(
  plan: TradePlan | null | undefined,
  price: number | null
): SimpleAdvice {
  if (!plan || price === null || plan.action === "WAIT" || plan.direction === 0) {
    return {
      kind: "WAIT",
      title: "TUNGGU DULU",
      detail:
        "Belum ada peluang yang cukup bagus. Jangan buka posisi sekarang — bot akan memberi tahu saat ada sinyal.",
      tpReached: 0,
    };
  }
  if (plan.status !== "ACTIVE_SIGNAL") {
    return {
      kind: "WAIT",
      title: "TUNGGU DULU",
      detail:
        plan.direction === 1
          ? "Bot mengincar peluang BUY, tetapi syaratnya belum lengkap. Belum waktunya masuk."
          : "Bot mengincar peluang SELL, tetapi syaratnya belum lengkap. Belum waktunya masuk.",
      tpReached: 0,
    };
  }

  const d = plan.direction;
  const side = d === 1 ? "BUY" : "SELL";
  // positive = price moved in favour of the trade
  const move = (price - plan.entry) * d;
  const slHit = (price - plan.stopLoss) * d <= 0;
  const reached = (lvl: number) => (price - lvl) * d >= 0;

  if (slHit) {
    return {
      kind: "STOP",
      title: "KELUAR — SL TERKENA",
      detail: `Harga menyentuh batas rugi. Jika sudah ${side}, tutup posisi untuk membatasi kerugian. Jangan masuk lagi dulu.`,
      tpReached: 0,
    };
  }
  if (reached(plan.tp3)) {
    return {
      kind: "TAKE_PROFIT",
      title: "AMBIL PROFIT SEKARANG",
      detail: "Target terakhir tercapai. Tutup seluruh posisi dan amankan keuntungan.",
      tpReached: 3,
    };
  }
  if (reached(plan.tp2)) {
    return {
      kind: "TAKE_PROFIT",
      title: "AMBIL PROFIT SEKARANG",
      detail: "Target kedua tercapai. Tutup sebagian besar posisi, sisanya boleh dibiarkan dengan SL di titik masuk.",
      tpReached: 2,
    };
  }
  if (reached(plan.tp1)) {
    return {
      kind: "TAKE_PROFIT",
      title: "AMBIL PROFIT SEBAGIAN",
      detail: "Target pertama tercapai. Tutup sebagian posisi lalu geser batas rugi ke titik masuk agar aman.",
      tpReached: 1,
    };
  }
  // Fresh entry window: price still within half a stop-distance of entry
  if (move <= plan.slDistanceUsd * 0.5) {
    return {
      kind: side === "BUY" ? "BUY" : "SELL",
      title: `${side} SEKARANG`,
      detail:
        side === "BUY"
          ? "Peluang naik. Masuk di sekitar harga ini, pasang batas rugi (SL) dan target profit (TP) seperti di bawah."
          : "Peluang turun. Masuk di sekitar harga ini, pasang batas rugi (SL) dan target profit (TP) seperti di bawah.",
      tpReached: 0,
    };
  }
  if (move > 0) {
    return {
      kind: "HOLD",
      title: `TAHAN POSISI ${side}`,
      detail: `Harga sudah berjalan sesuai arah. Jika sudah ${side}, tahan sampai target. Jika belum, jangan mengejar — sudah terlambat.`,
      tpReached: 0,
    };
  }
  return {
    kind: "LATE",
    title: "TUNGGU DULU",
    detail: "Harga sudah menjauh dari titik masuk yang ideal. Jangan mengejar harga.",
    tpReached: 0,
  };
}
