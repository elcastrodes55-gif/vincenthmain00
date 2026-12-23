import { NextRequest, NextResponse } from "next/server";
import { getOrBootstrapLearningState } from "@/lib/learningServer";
import {
  calculateLotSizing,
  DEFAULT_CENT_CONTRACT_OZ,
  evaluateSlPlusGuidance,
  formatNativeAmount,
} from "@/lib/lotSizing";
import { fetchLiveSpotQuote, fetchSpotCandles } from "@/lib/marketData";
import {
  broadcastDeduplicatedPush,
  buildSignalCardImageUrl,
  isPushConfigured,
} from "@/lib/pushServer";
import {
  analyzeXAUUSD,
  evaluateQuickBias,
  getMaxAllowedLiveSpread,
} from "@/lib/signalEngine";
import { callAurumDb, isSupabaseConfigured } from "@/lib/supabaseServer";
import type {
  Candle,
  DailySessionRecord,
  MtfBiasItem,
  StoredTradePlan,
  Timeframe,
} from "@/lib/types";
import { getWibDateString } from "@/lib/wibTime";

export const dynamic = "force-dynamic";

const SCAN_TFS: Timeframe[] = ["5m", "15m", "1H", "4H"];

function syncLastBar(candles: Candle[], price: number): Candle[] {
  if (candles.length === 0 || price <= 0) return candles;
  const copy = [...candles];
  const last = { ...copy[copy.length - 1] };
  if (Math.abs(price - last.close) / last.close < 0.02) {
    last.close = price;
    if (price > last.high) last.high = price;
    if (price < last.low) last.low = price;
    copy[copy.length - 1] = last;
  }
  return copy;
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";

  if (cronSecret && !isVercelCron && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isSupabaseConfigured() || !isPushConfigured()) {
    return NextResponse.json({ ok: true, skipped: "not_configured" });
  }

  try {
    // 1. Short-circuit immediately if no device has subscribed (zero wasted API calls!)
    const { subscriptions } = await callAurumDb<{ subscriptions: unknown[] }>(
      "list_push_subscriptions"
    );
    if (!subscriptions || subscriptions.length === 0) {
      return NextResponse.json({ ok: true, skipped: "no_subscribers" });
    }

    const origin =
      req.nextUrl.origin ||
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "https://aurum-xauusd-pi.vercel.app");

    const todayWib = getWibDateString();
    const [sessionDb, quote] = await Promise.all([
      callAurumDb<{
        session: DailySessionRecord | null;
        last_config: DailySessionRecord | null;
        plans: StoredTradePlan[];
      }>("get_session_state", { session_date_wib: todayWib }),
      fetchLiveSpotQuote(),
    ]);

    const notificationsDispatched: string[] = [];

    // 2. Check active EXECUTING plan for BE+ / SL+ / TP alerts!
    const executingPlan = (sessionDb.plans ?? []).find(
      (p) => p.status === "EXECUTING"
    );
    if (executingPlan && sessionDb.session && quote.price > 0) {
      const entry = Number(
        executingPlan.actual_mt5_entry ?? executingPlan.signal_entry
      );
      const guidance = evaluateSlPlusGuidance({
        direction: executingPlan.action === "BUY" ? 1 : -1,
        entryPrice: entry,
        stopLoss: Number(executingPlan.stop_loss),
        takeProfit: Number(executingPlan.take_profit),
        slDistanceUsd: Number(executingPlan.sl_distance_usd),
        livePrice: quote.price,
        spreadUsd: quote.spreadUsd,
        lotSize: Number(executingPlan.lot_size),
        accountMode: sessionDb.session.account_mode,
        usdIdrRate: Number(sessionDb.session.usd_idr_rate),
        centContractOz:
          Number(sessionDb.session.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
        slPlusAlreadyReached: executingPlan.sl_plus_reached,
      });

      if (guidance.hitAlert === "TP") {
        const res = await broadcastDeduplicatedPush(`HIT_TP:${executingPlan.id}`, {
          title: `Target TP Tercapai · XAU/USD`,
          body: `Harga menyentuh ${Number(executingPlan.take_profit).toFixed(2)}. Buka aplikasi untuk mencatat hasil.`,
          kind: "HIT",
          url: "/trade",
          tag: `aurum-tp-${executingPlan.id}`,
        });
        if (res.sent > 0) notificationsDispatched.push(`HIT_TP:${executingPlan.id}`);
      } else if (guidance.stage === "SL_PLUS" && guidance.recommendedSl) {
        const locked = formatNativeAmount(
          sessionDb.session.account_mode,
          {
            idr: guidance.lockedProfitIdr ?? 0,
            usc: guidance.lockedProfitUsc ?? 0,
            usd: (guidance.lockedProfitUsc ?? 0) / 100,
          },
          true
        );
        const res = await broadcastDeduplicatedPush(
          `SL_PLUS:${executingPlan.id}:${guidance.recommendedSl.toFixed(1)}`,
          {
            title: "Pasang SL+ Sekarang · XAU/USD",
            body: `Geser SL ke ${guidance.recommendedSl.toFixed(2)} (kunci ${locked}).`,
            kind: "SL_PLUS",
            url: "/trade",
            tag: `aurum-slplus-${executingPlan.id}`,
          }
        );
        if (res.sent > 0) notificationsDispatched.push(`SL_PLUS:${executingPlan.id}`);
      } else if (guidance.stage === "BE_PLUS" && guidance.recommendedSl) {
        const res = await broadcastDeduplicatedPush(`BE_PLUS:${executingPlan.id}`, {
          title: "Geser SL ke BE+ · XAU/USD",
          body: `Geser SL ke ${guidance.recommendedSl.toFixed(2)} agar posisi bebas risiko.`,
          kind: "BE_PLUS",
          url: "/trade",
          tag: `aurum-be-${executingPlan.id}`,
        });
        if (res.sent > 0) notificationsDispatched.push(`BE_PLUS:${executingPlan.id}`);
      }
    }

    // 3. Scan 5m/15m/1H/4H for fresh valid signal if spread & session are healthy
    const maxNormalSpread = getMaxAllowedLiveSpread("15m");
    const spreadWide = quote.spreadUsd > maxNormalSpread;
    const isRollover = quote.session.name === "ROLLOVER";

    if (!spreadWide && !isRollover && !executingPlan) {
      const [learningBundle, c5m, c15m, c1h, c4h, c1d] = await Promise.all([
        getOrBootstrapLearningState().catch(() => null),
        fetchSpotCandles("5m", 240).catch(() => null),
        fetchSpotCandles("15m", 280).catch(() => null),
        fetchSpotCandles("1H", 260).catch(() => null),
        fetchSpotCandles("4H", 240).catch(() => null),
        fetchSpotCandles("1D", 140).catch(() => null),
      ]);

      const candleMap: Partial<Record<Timeframe, Candle[]>> = {
        "5m": c5m ? syncLastBar(c5m.candles, quote.price) : undefined,
        "15m": c15m ? syncLastBar(c15m.candles, quote.price) : undefined,
        "1H": c1h ? syncLastBar(c1h.candles, quote.price) : undefined,
        "4H": c4h ? syncLastBar(c4h.candles, quote.price) : undefined,
        "1D": c1d ? syncLastBar(c1d.candles, quote.price) : undefined,
      };

      const mtfConfluence: MtfBiasItem[] = (["15m", "1H", "4H", "1D"] as Timeframe[]).map(
        (tf) => {
          const bars = candleMap[tf];
          return bars && bars.length >= 60
            ? { timeframe: tf, ...evaluateQuickBias(bars) }
            : { timeframe: tf, bias: "SIDEWAYS", adx: 0, rsi: 50, priceVsEma50Pct: 0 };
        }
      );

      let best: {
        tf: Timeframe;
        action: "BUY" | "SELL";
        grade: string;
        score: number;
        entry: number;
        sl: number;
        tp: number;
        slDist: number;
        signalTime: number;
      } | null = null;

      for (const tf of SCAN_TFS) {
        const bars = candleMap[tf];
        if (!bars || bars.length < 210) continue;
        const analysis = analyzeXAUUSD(bars, tf, quote.price, {
          mtfConfluence,
          dxyGoldImpact: quote.macro.dxyGoldImpact,
          us10yChangePct: quote.macro.us10yChangePct,
          liveSpreadUsd: quote.spreadUsd,
          learningState: learningBundle?.state ?? null,
        });
        const plan = analysis.tradePlan;
        if (
          plan.status === "ACTIVE_SIGNAL" &&
          (plan.action === "BUY" || plan.action === "SELL") &&
          !plan.spreadBlocked
        ) {
          const d = plan.action === "BUY" ? 1 : -1;
          const moved = (quote.price - plan.entry) * d;
          const slHit = (quote.price - plan.stopLoss) * d <= 0;
          if (slHit || moved > plan.slDistanceUsd * 0.65) continue;

          const score =
            plan.confidence + (plan.grade === "A+" ? 14 : plan.grade === "A" ? 7 : 0);
          if (!best || score > best.score) {
            best = {
              tf,
              action: plan.action,
              grade: plan.grade,
              score,
              entry: plan.entry,
              sl: plan.stopLoss,
              tp: plan.singleTp,
              slDist: plan.slDistanceUsd,
              signalTime: plan.signalTime,
            };
          }
        }
      }

      if (best) {
        const cfg = sessionDb.session ?? sessionDb.last_config;
        let lot = 0.01;
        if (cfg) {
          const dailyTargetUsd =
            cfg.account_mode === "DEMO_USD"
              ? Number(cfg.daily_profit_target_native ?? 0)
              : cfg.account_mode === "USC"
                ? Number(cfg.daily_profit_target_native ?? 0) / 100
                : Number(cfg.daily_profit_target_idr) / Math.max(1000, Number(cfg.usd_idr_rate) || 16500);
          const riskPerTradeUsd =
            cfg.account_mode === "DEMO_USD"
              ? Number(cfg.risk_per_trade_native ?? 0)
              : cfg.account_mode === "USC"
                ? Number(cfg.risk_per_trade_native ?? 0) / 100
                : undefined;
          const sizing = calculateLotSizing({
            accountMode: cfg.account_mode,
            balanceIdr: Number(cfg.starting_balance_idr),
            balanceUsd: Number(cfg.starting_balance_usd ?? Number(cfg.starting_balance_usc) / 100),
            usdIdrRate: Number(cfg.usd_idr_rate),
            centContractOz: Number(cfg.cent_contract_oz) || DEFAULT_CENT_CONTRACT_OZ,
            lotMode: cfg.lot_mode,
            riskPerTradeIdr: Number(cfg.risk_per_trade_idr),
            riskPerTradeUsd,
            dailyProfitTargetUsd: dailyTargetUsd > 0 ? dailyTargetUsd : undefined,
            slDistanceUsd: best.slDist,
            tpDistanceUsd: Math.abs(best.tp - best.entry),
          });
          lot = sizing.lotSize;
        }

        const eventKey = `SIGNAL:${best.tf}:${best.action}:${best.signalTime}`;
        const res = await broadcastDeduplicatedPush(eventKey, {
          title: `Sinyal ${best.action} XAU/USD · ${best.tf} (Grade ${best.grade})`,
          body: `Entry ${best.entry.toFixed(2)} · SL ${best.sl.toFixed(2)} · TP ${best.tp.toFixed(2)} · Lot ${lot.toFixed(2)}`,
          kind: "SIGNAL",
          url: "/trade",
          tag: `aurum-signal-${best.tf}`,
          image: buildSignalCardImageUrl(origin, {
            action: best.action,
            tf: best.tf,
            grade: best.grade,
            entry: best.entry,
            sl: best.sl,
            tp: best.tp,
            lot,
          }),
        });
        if (res.sent > 0) notificationsDispatched.push(eventKey);
      }
    }

    return NextResponse.json({
      ok: true,
      dispatched: notificationsDispatched,
      subscribers: subscriptions.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Watcher error" },
      { status: 500 }
    );
  }
}
