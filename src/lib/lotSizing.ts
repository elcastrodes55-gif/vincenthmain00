import type { AccountMode, LotMode, SlPlusGuidance } from "./types";

export const DEFAULT_USD_IDR_RATE = 16500;
export const DEFAULT_BALANCE_IDR = 100_000;
export const DEFAULT_CENT_CONTRACT_OZ = 1.0; // 1.00 Cent lot = 1 troy oz (0.01 lot = 1 USC per $1 move)

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function roundIdr(n: number): number {
  return Math.round(n);
}

export function formatIdr(amount: number, showSign = false): string {
  const abs = Math.round(Math.abs(amount));
  const formatted = abs.toLocaleString("id-ID");
  if (amount < 0) return `-Rp ${formatted}`;
  if (showSign && amount > 0) return `+Rp ${formatted}`;
  return `Rp ${formatted}`;
}

export function formatUsc(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: abs < 10 ? 1 : 0,
    maximumFractionDigits: 1,
  });
  if (amount < 0) return `-${formatted} USC`;
  if (showSign && amount > 0) return `+${formatted} USC`;
  return `${formatted} USC`;
}

/** Converts IDR balance into equivalent USC (US Cents: $1 = 100 USC) */
export function idrToUsc(balanceIdr: number, usdIdrRate: number): number {
  const rate = Math.max(1000, usdIdrRate || DEFAULT_USD_IDR_RATE);
  return round2((balanceIdr / rate) * 100);
}

/** Converts USC to IDR */
export function uscToIdr(usc: number, usdIdrRate: number): number {
  const rate = Math.max(1000, usdIdrRate || DEFAULT_USD_IDR_RATE);
  return roundIdr((usc / 100) * rate);
}

/**
 * Generates asymmetric, anti-MC daily risk & profit recommendations for small capital.
 * Example for Rp 100.000:
 * - Risk / plan: Rp 3.500 (3.5%)
 * - Daily Loss Limit: Rp 8.000 (~2.3x SL — strictly prevents 50% drawdown / MC)
 * - Daily Profit Target: Rp 25.000 (~3.1x daily loss limit — asymmetric upside)
 */
export function buildAsymmetricDailyDefaults(
  balanceIdr: number,
  usdIdrRate: number = DEFAULT_USD_IDR_RATE
): {
  balanceUsc: number;
  riskPerTradeIdr: number;
  dailyLossLimitIdr: number;
  dailyProfitTargetIdr: number;
} {
  const safeBal = Math.max(10_000, balanceIdr);
  const rawRisk = safeBal * 0.035;
  const riskPerTradeIdr = Math.max(1000, Math.round(rawRisk / 500) * 500);
  const dailyLossLimitIdr = Math.max(
    riskPerTradeIdr * 2,
    Math.round((safeBal * 0.08) / 1000) * 1000
  );
  const dailyProfitTargetIdr = Math.max(
    dailyLossLimitIdr * 3,
    Math.round((safeBal * 0.25) / 1000) * 1000
  );

  return {
    balanceUsc: idrToUsc(safeBal, usdIdrRate),
    riskPerTradeIdr,
    dailyLossLimitIdr,
    dailyProfitTargetIdr,
  };
}

/**
 * Computes USD value moved per $1.00 XAUUSD price change per 1.00 lot:
 * - Standard Account (IDR): 1.00 lot = 100 troy oz -> $100 USD per $1 move (0.01 lot = $1 = ~Rp 16.500)
 * - Cent Account (USC): 1.00 lot = centContractOz (default 1 oz) -> $1 USD = 100 USC per $1 move
 *   (so 0.01 Cent lot = $0.01 = 1 USC ≈ Rp 165 per $1 move!)
 */
export function getUsdPerDollarPerLot(
  accountMode: AccountMode,
  centContractOz: number = DEFAULT_CENT_CONTRACT_OZ
): number {
  if (accountMode === "IDR") return 100;
  return Math.max(0.1, centContractOz || DEFAULT_CENT_CONTRACT_OZ);
}

export interface LotCalculationInput {
  accountMode: AccountMode;
  balanceIdr: number;
  usdIdrRate: number;
  centContractOz?: number;
  lotMode: LotMode;
  riskPerTradeIdr: number;
  slDistanceUsd: number;
  tpDistanceUsd: number;
}

export interface LotCalculationResult {
  lotSize: number;
  estRiskUsd: number;
  estRiskUsc: number;
  estRiskIdr: number;
  estRewardUsd: number;
  estRewardUsc: number;
  estRewardIdr: number;
  minLotRiskIdr: number;
  blockedByBudget: boolean;
  budgetBlockReason: string | null;
  standardAccountWarning: string | null;
}

/**
 * Dynamic MT5 Lot Sizer + Budget SL Guard + Standard Account Small-Capital Warning.
 */
export function calculateLotSizing(input: LotCalculationInput): LotCalculationResult {
  const rate = Math.max(1000, input.usdIdrRate || DEFAULT_USD_IDR_RATE);
  const contractOz = input.centContractOz ?? DEFAULT_CENT_CONTRACT_OZ;
  const usdPerDollarPerLot = getUsdPerDollarPerLot(input.accountMode, contractOz);
  const slDist = Math.max(0.5, input.slDistanceUsd);
  const tpDist = Math.max(0.5, input.tpDistanceUsd);
  const riskBudgetIdr = Math.max(500, input.riskPerTradeIdr);

  const minLot = 0.01;
  const maxLot = input.accountMode === "USC" ? 50.0 : 5.0;
  const minLotRiskUsd = slDist * minLot * usdPerDollarPerLot;
  const minLotRiskIdr = roundIdr(minLotRiskUsd * rate);

  let lotSize = minLot;
  if (input.lotMode === "DYNAMIC") {
    const riskBudgetUsd = riskBudgetIdr / rate;
    const rawLot = riskBudgetUsd / (slDist * usdPerDollarPerLot);
    // Floor to 0.01 lot step so risk NEVER accidentally jumps above budget
    const floored = Math.floor(rawLot * 100) / 100;
    lotSize = Math.min(maxLot, Math.max(minLot, floored));
  } else {
    lotSize = minLot;
  }

  const estRiskUsd = round2(slDist * lotSize * usdPerDollarPerLot);
  const estRiskUsc = round2(estRiskUsd * 100);
  const estRiskIdr = roundIdr(estRiskUsd * rate);

  const estRewardUsd = round2(tpDist * lotSize * usdPerDollarPerLot);
  const estRewardUsc = round2(estRewardUsd * 100);
  const estRewardIdr = roundIdr(estRewardUsd * rate);

  // Budget SL Guard: if even the selected/minimum lot exceeds 1.35x risk budget (or > 15% of balance)
  const hardBudgetCapIdr = Math.min(riskBudgetIdr * 1.35, input.balanceIdr * 0.15);
  const blockedByBudget = estRiskIdr > hardBudgetCapIdr;

  let budgetBlockReason: string | null = null;
  if (blockedByBudget) {
    if (input.accountMode === "IDR") {
      budgetBlockReason = `Jarak SL $${slDist.toFixed(2)} pada 0,01 lot Standard berisiko ${formatIdr(estRiskIdr)} — jauh melampaui batas risiko ${formatIdr(riskBudgetIdr)}. Pindah ke akun USC (Cent) agar aman dari Margin Call.`;
    } else {
      budgetBlockReason = `Jarak SL teknikal saat ini ($${slDist.toFixed(2)}) membuat risiko lot terkecil 0,01 (${formatIdr(estRiskIdr)}) melampaui batas aman ${formatIdr(riskBudgetIdr)}. Sinyal ditahan otomatis — tunggu volatilitas lebih tenang.`;
    }
  }

  const standardAccountWarning =
    input.accountMode === "IDR" && input.balanceIdr < 1_000_000
      ? `Peringatan Risiko Tinggi: Pada akun Standard, 0,01 lot XAUUSD bergerak ≈ ${formatIdr(rate)} per $1 harga emas. Dengan modal ${formatIdr(input.balanceIdr)}, gerak $${(input.balanceIdr / rate).toFixed(1)} saja sudah berisiko Margin Call. Sangat disarankan memakai akun USC (Cent).`
      : null;

  return {
    lotSize: round2(lotSize),
    estRiskUsd,
    estRiskUsc,
    estRiskIdr,
    estRewardUsd,
    estRewardUsc,
    estRewardIdr,
    minLotRiskIdr,
    blockedByBudget,
    budgetBlockReason,
    standardAccountWarning,
  };
}

/** Calculates realized or floating PnL for a given entry and exit/live price */
export function calculateTradePnl(params: {
  direction: 1 | -1;
  entryPrice: number;
  exitPrice: number;
  lotSize: number;
  accountMode: AccountMode;
  usdIdrRate: number;
  centContractOz?: number;
  slDistanceUsd: number;
}): {
  priceDeltaUsd: number;
  pnlUsd: number;
  pnlUsc: number;
  pnlIdr: number;
  realizedR: number;
} {
  const rate = Math.max(1000, params.usdIdrRate || DEFAULT_USD_IDR_RATE);
  const usdPerDollarPerLot = getUsdPerDollarPerLot(
    params.accountMode,
    params.centContractOz ?? DEFAULT_CENT_CONTRACT_OZ
  );
  const priceDeltaUsd = (params.exitPrice - params.entryPrice) * params.direction;
  const pnlUsd = round2(priceDeltaUsd * params.lotSize * usdPerDollarPerLot);
  const pnlUsc = round2(pnlUsd * 100);
  const pnlIdr = roundIdr(pnlUsd * rate);
  const realizedR =
    params.slDistanceUsd > 0 ? round2(priceDeltaUsd / params.slDistanceUsd) : 0;

  return { priceDeltaUsd: round2(priceDeltaUsd), pnlUsd, pnlUsc, pnlIdr, realizedR };
}

/**
 * Live SL+ Assistant (Breakeven+ & Trailing Stop) per PRD §4.3:
 * - Stage 1 (< +0.8R): Tahan posisi — biarkan harga bernapas normal.
 * - Stage 2 (+0.8R .. < +1.4R): GESER SL KE BE+ (IMPAS) at Entry ± ~$0.30 spread buffer.
 * - Stage 3 (>= +1.4R): PASANG SL+ SEKARANG locking +0.65R (or +1.0R once >= +1.85R) in USC & Rp.
 */
export function evaluateSlPlusGuidance(params: {
  direction: 1 | -1;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  slDistanceUsd: number;
  livePrice: number;
  spreadUsd: number;
  lotSize: number;
  accountMode: AccountMode;
  usdIdrRate: number;
  centContractOz?: number;
  slPlusAlreadyReached?: boolean;
}): SlPlusGuidance {
  const d = params.direction;
  const slDist = Math.max(0.5, params.slDistanceUsd);
  const moveUsd = (params.livePrice - params.entryPrice) * d;
  const currentR = round2(moveUsd / slDist);

  const floating = calculateTradePnl({
    direction: d,
    entryPrice: params.entryPrice,
    exitPrice: params.livePrice,
    lotSize: params.lotSize,
    accountMode: params.accountMode,
    usdIdrRate: params.usdIdrRate,
    centContractOz: params.centContractOz,
    slDistanceUsd: slDist,
  });

  const beBuffer = Math.max(0.3, round2(params.spreadUsd * 0.65));
  const bePrice = round2(params.entryPrice + d * beBuffer);
  const lockR = currentR >= 1.85 ? 1.0 : 0.65;
  const slPlusPrice = round2(params.entryPrice + d * slDist * lockR);

  const slPlusPnl = calculateTradePnl({
    direction: d,
    entryPrice: params.entryPrice,
    exitPrice: slPlusPrice,
    lotSize: params.lotSize,
    accountMode: params.accountMode,
    usdIdrRate: params.usdIdrRate,
    centContractOz: params.centContractOz,
    slDistanceUsd: slDist,
  });

  // Detect live level hits for quick confirmation banner
  const tpHit = (params.livePrice - params.takeProfit) * d >= 0;
  const initialSlHit = (params.livePrice - params.stopLoss) * d <= 0;
  const slPlusHit =
    Boolean(params.slPlusAlreadyReached) &&
    (params.livePrice - bePrice) * d <= 0 &&
    !initialSlHit;

  let hitAlert: SlPlusGuidance["hitAlert"] = null;
  let hitAlertMessage: string | null = null;
  if (tpHit) {
    hitAlert = "TP";
    hitAlertMessage = "Harga sudah menyentuh area TP — posisi di MT5 sudah tertutup profit?";
  } else if (slPlusHit) {
    hitAlert = "SL_PLUS";
    hitAlertMessage = "Harga kembali menyentuh area BE+ / SL+ — posisi sudah tertutup aman?";
  } else if (initialSlHit) {
    hitAlert = "SL";
    hitAlertMessage = "Harga menyentuh area SL — posisi sudah tertutup di batas rugi?";
  }

  if (currentR >= 1.4 || (params.slPlusAlreadyReached && currentR >= 0.9)) {
    return {
      stage: "SL_PLUS",
      currentR,
      floatingPnlIdr: floating.pnlIdr,
      floatingPnlUsc: floating.pnlUsc,
      badgeText: "PASANG SL+ SEKARANG",
      headline: `Kunci profit di ${slPlusPrice.toFixed(2)}`,
      detail: `Profit sudah melaju +${currentR.toFixed(2)}R. Geser SL di MT5 ke ${slPlusPrice.toFixed(2)} untuk mengunci minimal ${formatUsc(slPlusPnl.pnlUsc, true)} (${formatIdr(slPlusPnl.pnlIdr, true)}) sambil mengejar TP penuh.`,
      recommendedSl: slPlusPrice,
      lockedProfitIdr: slPlusPnl.pnlIdr,
      lockedProfitUsc: slPlusPnl.pnlUsc,
      hitAlert,
      hitAlertMessage,
    };
  }

  if (currentR >= 0.8) {
    return {
      stage: "BE_PLUS",
      currentR,
      floatingPnlIdr: floating.pnlIdr,
      floatingPnlUsc: floating.pnlUsc,
      badgeText: "GESER SL KE BE+ (IMPAS)",
      headline: `Geser SL ke ${bePrice.toFixed(2)}`,
      detail: `Harga sudah naik +${currentR.toFixed(2)}R. Pindahkan SL di MT5 ke ${bePrice.toFixed(2)} (entry + buffer spread) supaya risiko transaksi ini menjadi nol.`,
      recommendedSl: bePrice,
      lockedProfitIdr: 0,
      lockedProfitUsc: 0,
      hitAlert,
      hitAlertMessage,
    };
  }

  return {
    stage: "HOLD",
    currentR,
    floatingPnlIdr: floating.pnlIdr,
    floatingPnlUsc: floating.pnlUsc,
    badgeText: "TAHAN POSISI",
    headline: "Biarkan harga bernapas normal",
    detail:
      "Belum mencapai +0,8R. Jangan geser SL dulu agar tidak tersapu fluktuasi normal emas. Bot memantau harga live untukmu.",
    recommendedSl: null,
    lockedProfitIdr: null,
    lockedProfitUsc: null,
    hitAlert,
    hitAlertMessage,
  };
}
