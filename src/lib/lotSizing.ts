import type { AccountMode, LotMode, SlPlusGuidance } from "./types";

export const DEFAULT_USD_IDR_RATE = 16500;
export const DEFAULT_BALANCE_IDR = 100_000;
export const DEFAULT_BALANCE_USC = 500;
export const DEFAULT_BALANCE_DEMO_USD = 1_000;
export const DEFAULT_CENT_CONTRACT_OZ = 1.0; // 1.00 Cent lot = 1 oz (0.01 lot = 1 USC per $1 move)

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
    minimumFractionDigits: abs < 10 && abs % 1 !== 0 ? 1 : 0,
    maximumFractionDigits: 1,
  });
  if (amount < 0) return `-${formatted} USC`;
  if (showSign && amount > 0) return `+${formatted} USC`;
  return `${formatted} USC`;
}

export function formatUsd(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (amount < 0) return `-$${formatted}`;
  if (showSign && amount > 0) return `+$${formatted}`;
  return `$${formatted}`;
}

/** Formats money cleanly in the session's native account currency */
export function formatNativeAmount(
  mode: AccountMode,
  amounts: { idr?: number; usc?: number; usd?: number },
  showSign = false
): string {
  if (mode === "DEMO_USD") {
    return formatUsd(amounts.usd ?? (amounts.usc ?? 0) / 100, showSign);
  }
  if (mode === "USC") {
    return formatUsc(amounts.usc ?? (amounts.usd ?? 0) * 100, showSign);
  }
  return formatIdr(amounts.idr ?? 0, showSign);
}

/** Converts IDR into USC (1 USD = 100 USC) */
export function idrToUsc(balanceIdr: number, usdIdrRate: number): number {
  const rate = Math.max(1000, usdIdrRate || DEFAULT_USD_IDR_RATE);
  return round2((balanceIdr / rate) * 100);
}

/** Converts USC to IDR */
export function uscToIdr(usc: number, usdIdrRate: number): number {
  const rate = Math.max(1000, usdIdrRate || DEFAULT_USD_IDR_RATE);
  return roundIdr((usc / 100) * rate);
}

/** Converts USD to IDR */
export function usdToIdr(usd: number, usdIdrRate: number): number {
  const rate = Math.max(1000, usdIdrRate || DEFAULT_USD_IDR_RATE);
  return roundIdr(usd * rate);
}

/**
 * Generates asymmetric, anti-MC daily defaults directly in the chosen account mode's
 * native currency:
 * - USC (Cent): inputs & defaults in USC (e.g. 500 USC -> risk 18, loss 40, target 125)
 * - IDR (Standard): inputs & defaults in IDR (e.g. Rp 100.000 -> risk 3.500, loss 8.000, target 25.000)
 * - DEMO_USD: inputs & defaults in USD (e.g. $1,000 -> risk $15, loss $35, target $100)
 */
export function buildNativeDailyDefaults(
  mode: AccountMode,
  balanceNative: number
): {
  balanceNative: number;
  riskPerTrade: number;
  dailyLossLimit: number;
  dailyProfitTarget: number;
} {
  if (mode === "USC") {
    const bal = Math.max(50, balanceNative);
    const risk = Math.max(5, Math.round(bal * 0.035));
    const loss = Math.max(risk * 2, Math.round((bal * 0.08) / 5) * 5);
    const target = Math.max(loss * 3, Math.round((bal * 0.25) / 5) * 5);
    return {
      balanceNative: Math.round(bal),
      riskPerTrade: risk,
      dailyLossLimit: loss,
      dailyProfitTarget: target,
    };
  }

  if (mode === "DEMO_USD") {
    const bal = Math.max(100, balanceNative);
    const risk = Math.max(5, Math.round((bal * 0.015) / 5) * 5);
    const loss = Math.max(risk * 2, Math.round((bal * 0.035) / 5) * 5);
    const target = Math.max(loss * 3, Math.round((bal * 0.1) / 5) * 5);
    return {
      balanceNative: round2(bal),
      riskPerTrade: risk,
      dailyLossLimit: loss,
      dailyProfitTarget: target,
    };
  }

  // IDR Standard
  const safeBal = Math.max(10_000, balanceNative);
  const risk = Math.max(1000, Math.round((safeBal * 0.035) / 500) * 500);
  const loss = Math.max(risk * 2, Math.round((safeBal * 0.08) / 1000) * 1000);
  const target = Math.max(loss * 3, Math.round((safeBal * 0.25) / 1000) * 1000);
  return {
    balanceNative: Math.round(safeBal),
    riskPerTrade: risk,
    dailyLossLimit: loss,
    dailyProfitTarget: target,
  };
}

/** Backward-compatible IDR helper */
export function buildAsymmetricDailyDefaults(
  balanceIdr: number,
  usdIdrRate: number = DEFAULT_USD_IDR_RATE
): {
  balanceUsc: number;
  riskPerTradeIdr: number;
  dailyLossLimitIdr: number;
  dailyProfitTargetIdr: number;
} {
  const d = buildNativeDailyDefaults("IDR", balanceIdr);
  return {
    balanceUsc: idrToUsc(d.balanceNative, usdIdrRate),
    riskPerTradeIdr: d.riskPerTrade,
    dailyLossLimitIdr: d.dailyLossLimit,
    dailyProfitTargetIdr: d.dailyProfitTarget,
  };
}

/**
 * USD value moved per $1.00 XAUUSD change per 1.00 lot:
 * - Standard (IDR) & Demo USD: 1.00 lot = 100 troy oz -> $100 USD per $1 move (0.01 lot = $1)
 * - Cent (USC): 1.00 lot = centContractOz (default 1 oz) -> $1 USD = 100 USC per $1 move (0.01 lot = 1 USC)
 */
export function getUsdPerDollarPerLot(
  accountMode: AccountMode,
  centContractOz: number = DEFAULT_CENT_CONTRACT_OZ
): number {
  if (accountMode === "USC") {
    return Math.max(0.1, centContractOz || DEFAULT_CENT_CONTRACT_OZ);
  }
  return 100;
}

export interface LotCalculationInput {
  accountMode: AccountMode;
  /** Balance in IDR (for USC/IDR) or converted IDR equivalent */
  balanceIdr: number;
  /** Optional explicit USD balance (used when accountMode === "DEMO_USD") */
  balanceUsd?: number;
  usdIdrRate: number;
  centContractOz?: number;
  lotMode: LotMode;
  /** Risk budget per 1 trade in IDR (for USC/IDR) */
  riskPerTradeIdr: number;
  /** Optional explicit USD risk budget per 1 trade */
  riskPerTradeUsd?: number;
  /** Optional 1-day profit target in USD — caps any single plan's TP to ~35% of daily target so daily target is achieved across 3-4 disciplined trades, NEVER 1 giant gamble */
  dailyProfitTargetUsd?: number;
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
 * Dynamic MT5 Lot Sizer + Daily-Target Slice Guard + Budget SL Guard.
 */
export function calculateLotSizing(input: LotCalculationInput): LotCalculationResult {
  const rate = Math.max(1000, input.usdIdrRate || DEFAULT_USD_IDR_RATE);
  const contractOz = input.centContractOz ?? DEFAULT_CENT_CONTRACT_OZ;
  const usdPerDollarPerLot = getUsdPerDollarPerLot(input.accountMode, contractOz);
  const slDist = Math.max(0.5, input.slDistanceUsd);
  const tpDist = Math.max(0.5, input.tpDistanceUsd);

  const riskBudgetUsd =
    typeof input.riskPerTradeUsd === "number" && input.riskPerTradeUsd > 0
      ? input.riskPerTradeUsd
      : Math.max(500, input.riskPerTradeIdr) / rate;

  const balanceUsd =
    typeof input.balanceUsd === "number" && input.balanceUsd > 0
      ? input.balanceUsd
      : Math.max(10_000, input.balanceIdr) / rate;

  const minLot = 0.01;
  const maxLot = input.accountMode === "USC" ? 50.0 : 10.0;
  const minLotRiskUsd = slDist * minLot * usdPerDollarPerLot;
  const minLotRiskIdr = roundIdr(minLotRiskUsd * rate);

  let lotSize = minLot;
  if (input.lotMode === "DYNAMIC") {
    let rawLot = riskBudgetUsd / (slDist * usdPerDollarPerLot);

    // Ensure a single trade targets a disciplined slice (~35% max) of the 1-day target,
    // NOT chasing the whole daily profit target in 1 single trade!
    if (
      typeof input.dailyProfitTargetUsd === "number" &&
      input.dailyProfitTargetUsd > 0
    ) {
      const maxSingleTradeRewardUsd = input.dailyProfitTargetUsd * 0.35;
      const maxLotByDailyTarget =
        maxSingleTradeRewardUsd / (tpDist * usdPerDollarPerLot);
      rawLot = Math.min(rawLot, maxLotByDailyTarget);
    }

    const floored = Math.floor(rawLot * 100) / 100;
    lotSize = Math.min(maxLot, Math.max(minLot, floored));
  }

  const estRiskUsd = round2(slDist * lotSize * usdPerDollarPerLot);
  const estRiskUsc = round2(estRiskUsd * 100);
  const estRiskIdr = roundIdr(estRiskUsd * rate);

  const estRewardUsd = round2(tpDist * lotSize * usdPerDollarPerLot);
  const estRewardUsc = round2(estRewardUsd * 100);
  const estRewardIdr = roundIdr(estRewardUsd * rate);

  const hardBudgetCapUsd = Math.min(riskBudgetUsd * 1.35, balanceUsd * 0.15);
  const blockedByBudget = estRiskUsd > hardBudgetCapUsd;

  let budgetBlockReason: string | null = null;
  if (blockedByBudget) {
    if (input.accountMode === "IDR") {
      budgetBlockReason = `SL $${slDist.toFixed(2)} pada 0,01 lot Standard berisiko ${formatIdr(estRiskIdr)} — melebihi batas risiko ${formatIdr(input.riskPerTradeIdr)}. Pertimbangkan akun USC (Cent).`;
    } else if (input.accountMode === "DEMO_USD") {
      budgetBlockReason = `SL $${slDist.toFixed(2)} pada 0,01 lot berisiko ${formatUsd(estRiskUsd)} — melebihi batas risiko ${formatUsd(riskBudgetUsd)}.`;
    } else {
      budgetBlockReason = `SL $${slDist.toFixed(2)} pada 0,01 lot (${formatUsc(estRiskUsc)}) melebihi batas risiko ${formatUsc(riskBudgetUsd * 100)}. Tunggu volatilitas lebih tenang.`;
    }
  }

  const standardAccountWarning =
    input.accountMode === "IDR" && input.balanceIdr < 1_000_000
      ? `Catatan: Di akun Standard, 0,01 lot XAU/USD bergerak sekitar ${formatIdr(rate)} per $1. Untuk modal di bawah Rp 1 juta, mode USC (Cent) jauh lebih aman.`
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
 * Calm, clear 3-stage SL+ Assistant (Breakeven+ & Trailing Stop):
 * - Stage 1 (< +0.8R): Tahan posisi.
 * - Stage 2 (+0.8R .. < +1.4R): Geser SL ke BE+ (impas).
 * - Stage 3 (>= +1.4R): Pasang SL+ mengunci +0.65R (atau +1.0R saat >= +1.85R).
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
    hitAlertMessage = "Harga menyentuh area TP. Sudah tertutup profit di MT5?";
  } else if (slPlusHit) {
    hitAlert = "SL_PLUS";
    hitAlertMessage = "Harga menyentuh area SL+. Sudah tertutup aman di MT5?";
  } else if (initialSlHit) {
    hitAlert = "SL";
    hitAlertMessage = "Harga menyentuh batas SL. Catat hasil agar bisa lanjut.";
  }

  const lockedLabel = formatNativeAmount(
    params.accountMode,
    { idr: slPlusPnl.pnlIdr, usc: slPlusPnl.pnlUsc, usd: slPlusPnl.pnlUsd },
    true
  );

  if (currentR >= 1.4 || (params.slPlusAlreadyReached && currentR >= 0.9)) {
    return {
      stage: "SL_PLUS",
      currentR,
      floatingPnlIdr: floating.pnlIdr,
      floatingPnlUsc: floating.pnlUsc,
      badgeText: "PASANG SL+",
      headline: `Geser SL ke ${slPlusPrice.toFixed(2)}`,
      detail: `Mengunci minimal ${lockedLabel} sambil tetap mengejar target TP penuh.`,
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
      badgeText: "GESER SL KE BE+",
      headline: `Geser SL ke ${bePrice.toFixed(2)}`,
      detail: "Pindahkan SL sedikit di atas harga masuk agar posisi bebas risiko.",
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
    headline: "Biarkan harga berjalan",
    detail: "Belum mencapai +0,8R. Tahan dulu dan jangan geser SL terlalu cepat.",
    recommendedSl: null,
    lockedProfitIdr: null,
    lockedProfitUsc: null,
    hitAlert,
    hitAlertMessage,
  };
}
