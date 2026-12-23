import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import type { OverlayVisibility, SRZone, TradePlan } from "@/lib/types";

export interface ChartOverlayData {
  supportZones: SRZone[];
  resistanceZones: SRZone[];
  tradePlan: TradePlan | null;
  visibility: OverlayVisibility;
  focusedZoneId: string | null;
  lastBarTime: number | null;
  /** Exact candle interval in seconds (used to snap signalTime cleanly to a real bar) */
  barStepSeconds?: number;
  /** When true (Guided Trading), render only 1 ENTRY, 1 SL, and 1 single TP line (plus optional SL+) */
  singleTpOnly?: boolean;
  recommendedSlPlus?: number | null;
}

interface PlanBoxGeometry {
  boxLeft: number;
  boxRight: number;
  yEntry: number;
  ySl: number;
  yTp1: number | null;
  yTp2: number;
  yTp3: number | null;
}

/**
 * Anchors the Entry/SL/TP position box STRICTLY to the candlestick's true time coordinate
 * on the chart's timeScale (just like TradingView's Long/Short Position tool).
 * When the user pans or zooms the chart, the box and its labels stay glued to their
 * candles and naturally scroll off-screen — NEVER floating with the viewport!
 */
function computePlanGeometry(
  chart: IChartApi | null,
  series: ISeriesApi<SeriesType, Time>,
  data: ChartOverlayData,
  W: number
): PlanBoxGeometry | null {
  const plan = data.tradePlan;
  if (!chart || !data.visibility.tradePlan || !plan || plan.direction === 0) return null;

  const yEntry = series.priceToCoordinate(plan.entry);
  const ySl = series.priceToCoordinate(plan.stopLoss);
  const yTp2 = series.priceToCoordinate(plan.tp2);
  if (yEntry === null || ySl === null || yTp2 === null) return null;

  const yTp1 = series.priceToCoordinate(plan.tp1);
  const yTp3 = series.priceToCoordinate(plan.tp3);

  const timeScale = chart.timeScale();
  const stepSec = Math.max(60, data.barStepSeconds ?? 900);
  const rawRefTime =
    plan.status === "ACTIVE_SIGNAL"
      ? plan.signalTime
      : (data.lastBarTime ?? plan.signalTime);

  // Snap timestamp to the exact candle bar open time so timeToCoordinate hits the real bar
  const snappedRefTime = Math.floor(rawRefTime / stepSec) * stepSec;

  // Estimate current pixel spacing per bar from the chart's live zoom level
  const barSpacing = Math.max(3, timeScale.options().barSpacing || 8);

  let anchorX: number | null = null;
  const directCoord = timeScale.timeToCoordinate(snappedRefTime as UTCTimestamp);
  if (directCoord !== null) {
    anchorX =
      plan.status === "ACTIVE_SIGNAL"
        ? Math.round(directCoord)
        : Math.round(directCoord + barSpacing * 1.2);
  } else if (data.lastBarTime !== null) {
    // Fallback strictly relative to the last candle's true coordinate (still moves 1:1 on pan/zoom!)
    const lastSnapped = Math.floor(data.lastBarTime / stepSec) * stepSec;
    const lastCoord = timeScale.timeToCoordinate(lastSnapped as UTCTimestamp);
    if (lastCoord !== null) {
      const barOffset = (snappedRefTime - lastSnapped) / stepSec;
      anchorX = Math.round(lastCoord + barOffset * barSpacing);
    }
  }

  if (anchorX === null || !Number.isFinite(anchorX)) return null;

  // Fixed bar-relative width that scales cleanly on zoom and moves 1:1 on horizontal pan
  const barsWide = plan.status === "ACTIVE_SIGNAL" ? 18 : 14;
  const boxWidth = Math.max(88, Math.min(260, Math.round(barSpacing * barsWide)));
  const boxLeft = anchorX;
  const boxRight = anchorX + boxWidth;

  // If the entire anchored box has been scrolled off-screen left or right, hide it cleanly!
  if (boxRight < -4 || boxLeft > W + 4) return null;

  return { boxLeft, boxRight, yEntry, ySl, yTp1, yTp2, yTp3 };
}

/**
 * Layer 1 (zOrder: "bottom"): renders translucent S/R bands and candle-anchored
 * Risk/Reward position boxes BEHIND candlesticks so wicks stay sharp.
 */
class BackgroundShapesRenderer implements IPrimitivePaneRenderer {
  constructor(
    private readonly getChart: () => IChartApi | null,
    private readonly getSeries: () => ISeriesApi<SeriesType, Time> | null,
    private readonly getData: () => ChartOverlayData
  ) {}

  drawBackground(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const series = this.getSeries();
    if (!series) return;
    const data = this.getData();

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const W = mediaSize.width;
      const H = mediaSize.height;
      ctx.save();

      // 1. S/R Zone Shaded Bands
      if (data.visibility.srZones) {
        const allZones = [...data.resistanceZones, ...data.supportZones];
        for (const z of allZones) {
          const yTop = series.priceToCoordinate(z.high);
          const yBot = series.priceToCoordinate(z.low);
          if (yTop === null || yBot === null) continue;
          const top = Math.min(yTop, yBot);
          const height = Math.max(4, Math.abs(yBot - yTop));
          if (top + height < -20 || top > H + 20) continue;

          const isSup = z.type === "SUPPORT";
          const isFocused = data.focusedZoneId === z.id;
          const fillAlpha = isFocused ? 0.2 : z.strengthLabel === "KUAT" ? 0.08 : 0.045;
          const borderAlpha = isFocused ? 0.85 : z.strengthLabel === "KUAT" ? 0.38 : 0.2;

          ctx.fillStyle = isSup
            ? `rgba(0, 192, 135, ${fillAlpha})`
            : `rgba(246, 70, 93, ${fillAlpha})`;
          ctx.fillRect(0, top, W, height);

          ctx.strokeStyle = isSup
            ? `rgba(0, 192, 135, ${borderAlpha})`
            : `rgba(246, 70, 93, ${borderAlpha})`;
          ctx.lineWidth = isFocused ? 1.25 : 0.75;
          ctx.setLineDash(z.strengthLabel === "KUAT" ? [] : [4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, top + 0.5);
          ctx.lineTo(W, top + 0.5);
          ctx.moveTo(0, top + height - 0.5);
          ctx.lineTo(W, top + height - 0.5);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 2. Candle-Anchored Trade Plan Risk/Reward Box
      const plan = data.tradePlan;
      const geom = computePlanGeometry(this.getChart(), series, data, W);
      if (plan && geom) {
        const { boxLeft, boxRight, yEntry, ySl, yTp1, yTp2, yTp3 } = geom;
        const drawLeft = Math.max(0, boxLeft);
        const drawRight = Math.min(W, boxRight);
        const drawWidth = Math.max(0, drawRight - drawLeft);

        if (drawWidth > 1) {
          const ySlPlus =
            data.recommendedSlPlus != null
              ? series.priceToCoordinate(data.recommendedSlPlus)
              : null;

          // Risk region (Entry -> SL)
          ctx.fillStyle =
            plan.status === "ACTIVE_SIGNAL"
              ? "rgba(246, 70, 93, 0.12)"
              : "rgba(246, 70, 93, 0.07)";
          ctx.fillRect(drawLeft, Math.min(yEntry, ySl), drawWidth, Math.abs(ySl - yEntry));

          // Reward region (Entry -> TP)
          ctx.fillStyle =
            plan.status === "ACTIVE_SIGNAL"
              ? "rgba(0, 192, 135, 0.12)"
              : "rgba(0, 192, 135, 0.06)";
          ctx.fillRect(drawLeft, Math.min(yEntry, yTp2), drawWidth, Math.abs(yTp2 - yEntry));

          if (!data.singleTpOnly && yTp3 !== null) {
            ctx.fillStyle = "rgba(0, 192, 135, 0.04)";
            ctx.fillRect(drawLeft, Math.min(yTp2, yTp3), drawWidth, Math.abs(yTp3 - yTp2));
          }

          // Vertical anchor hairline strictly at candle origin (only if visible)
          if (boxLeft >= 0 && boxLeft <= W) {
            const fullTop = Math.min(
              yEntry,
              ySl,
              yTp2,
              !data.singleTpOnly && yTp3 !== null ? yTp3 : yTp2
            );
            const fullBot = Math.max(
              yEntry,
              ySl,
              yTp2,
              !data.singleTpOnly && yTp3 !== null ? yTp3 : yTp2
            );
            ctx.strokeStyle = "rgba(240, 185, 11, 0.5)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(boxLeft + 0.5, fullTop);
            ctx.lineTo(boxLeft + 0.5, fullBot);
            ctx.stroke();
          }

          const strokeLine = (y: number | null, color: string, dashed: boolean) => {
            if (y === null || y < -10 || y > H + 10) return;
            ctx.strokeStyle = color;
            ctx.lineWidth = dashed ? 1 : 1.35;
            ctx.setLineDash(dashed ? [4, 3] : []);
            ctx.beginPath();
            ctx.moveTo(drawLeft, Math.round(y) + 0.5);
            ctx.lineTo(drawRight, Math.round(y) + 0.5);
            ctx.stroke();
            ctx.setLineDash([]);
          };

          strokeLine(yEntry, "rgba(240, 185, 11, 0.9)", false);
          strokeLine(ySl, "rgba(246, 70, 93, 0.9)", false);
          if (data.singleTpOnly) {
            strokeLine(yTp2, "rgba(0, 192, 135, 0.92)", false);
            if (ySlPlus !== null) {
              strokeLine(ySlPlus, "rgba(250, 204, 21, 0.92)", true);
            }
          } else {
            strokeLine(yTp1, "rgba(0, 192, 135, 0.55)", true);
            strokeLine(yTp2, "rgba(0, 192, 135, 0.9)", false);
            strokeLine(yTp3, "rgba(0, 192, 135, 0.45)", true);
          }
        }
      }

      ctx.restore();
    });
  }

  draw(): void {}
}

/**
 * Layer 2 (zOrder: "top"): renders crisp monospace pill tags glued directly
 * to the anchored position box — they pan & zoom 1:1 with the candlesticks!
 */
class TopLabelsRenderer implements IPrimitivePaneRenderer {
  constructor(
    private readonly getChart: () => IChartApi | null,
    private readonly getSeries: () => ISeriesApi<SeriesType, Time> | null,
    private readonly getData: () => ChartOverlayData
  ) {}

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const series = this.getSeries();
    if (!series) return;
    const data = this.getData();

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const W = mediaSize.width;
      const H = mediaSize.height;
      ctx.save();
      ctx.font = '600 10px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textBaseline = "middle";

      // 1. S/R Zone Labels anchored cleanly on left price band edge
      if (data.visibility.srZones) {
        const allZones = [...data.resistanceZones, ...data.supportZones];
        const placedLeftYs: number[] = [];
        for (const z of allZones) {
          const yTop = series.priceToCoordinate(z.high);
          const yBot = series.priceToCoordinate(z.low);
          if (yTop === null || yBot === null) continue;
          const midY = (yTop + yBot) / 2;
          if (midY < 32 || midY > H - 20) continue;
          if (placedLeftYs.some((py) => Math.abs(py - midY) < 18)) continue;
          placedLeftYs.push(midY);

          const isSup = z.type === "SUPPORT";
          const isFocused = data.focusedZoneId === z.id;
          const tag = `${z.label} ${z.low.toFixed(1)}–${z.high.toFixed(1)}${z.isPsychological ? " · PSY" : ""}`;
          const tw = ctx.measureText(tag).width;
          const boxW = tw + 10;
          const boxH = 16;
          const boxX = 10;
          const boxY = Math.round(midY - boxH / 2);

          ctx.fillStyle = isSup
            ? isFocused
              ? "rgba(0, 96, 68, 0.96)"
              : "rgba(9, 9, 11, 0.92)"
            : isFocused
              ? "rgba(136, 19, 55, 0.96)"
              : "rgba(9, 9, 11, 0.92)";
          ctx.fillRect(boxX, boxY, boxW, boxH);
          ctx.strokeStyle = isSup
            ? "rgba(0, 192, 135, 0.5)"
            : "rgba(246, 70, 93, 0.5)";
          ctx.lineWidth = 0.75;
          ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

          ctx.fillStyle = isSup ? "#00C087" : "#F6465D";
          ctx.fillText(tag, boxX + 5, boxY + boxH / 2 + 0.5);
        }
      }

      // 2. Trade Plan Pill Labels strictly glued to the anchored box coordinates!
      const plan = data.tradePlan;
      const geom = computePlanGeometry(this.getChart(), series, data, W);
      if (plan && geom) {
        const { boxLeft, boxRight, yEntry, ySl, yTp1, yTp2, yTp3 } = geom;
        const prefix = plan.status === "ACTIVE_SIGNAL" ? "" : "PLAN ";
        const ySlPlus =
          data.recommendedSlPlus != null
            ? series.priceToCoordinate(data.recommendedSlPlus)
            : null;

        const items: { y: number | null; text: string; fg: string; border: string }[] =
          data.singleTpOnly
            ? [
                {
                  y: yEntry,
                  text: `ENTRY ${plan.entry.toFixed(2)}`,
                  fg: "#F0B90B",
                  border: "rgba(240, 185, 11, 0.75)",
                },
                {
                  y: ySl,
                  text: `SL ${plan.stopLoss.toFixed(2)}`,
                  fg: "#F6465D",
                  border: "rgba(246, 70, 93, 0.75)",
                },
                ...(ySlPlus !== null && data.recommendedSlPlus != null
                  ? [
                      {
                        y: ySlPlus,
                        text: `SL+ ${data.recommendedSlPlus.toFixed(2)}`,
                        fg: "#FDE047",
                        border: "rgba(250, 204, 21, 0.8)",
                      },
                    ]
                  : []),
                {
                  y: yTp2,
                  text: `TP ${plan.tp2.toFixed(2)} (${plan.rrTp2}R)`,
                  fg: "#00C087",
                  border: "rgba(0, 192, 135, 0.78)",
                },
              ]
            : [
                {
                  y: yEntry,
                  text: `${prefix}ENTRY ${plan.entry.toFixed(2)}`,
                  fg: "#F0B90B",
                  border: "rgba(240, 185, 11, 0.7)",
                },
                {
                  y: ySl,
                  text: `SL ${plan.stopLoss.toFixed(2)}`,
                  fg: "#F6465D",
                  border: "rgba(246, 70, 93, 0.7)",
                },
                {
                  y: yTp1,
                  text: `TP1 ${plan.tp1.toFixed(2)} (${plan.rrTp1}R)`,
                  fg: "#5EEAD4",
                  border: "rgba(0, 192, 135, 0.45)",
                },
                {
                  y: yTp2,
                  text: `TP2 ${plan.tp2.toFixed(2)} (${plan.rrTp2}R)`,
                  fg: "#00C087",
                  border: "rgba(0, 192, 135, 0.75)",
                },
                {
                  y: yTp3,
                  text: `TP3 ${plan.tp3.toFixed(2)} (${plan.rrTp3}R)`,
                  fg: "#99F6E4",
                  border: "rgba(0, 192, 135, 0.4)",
                },
              ];

        const placedYs: number[] = [];
        for (const it of items) {
          if (it.y === null || it.y < 14 || it.y > H - 14) continue;
          if (placedYs.some((py) => Math.abs(py - it.y!) < 17)) continue;
          placedYs.push(it.y);

          const tw = ctx.measureText(it.text).width;
          const boxW = tw + 10;
          const boxH = 16;
          // Anchor directly at the box's candle origin (boxLeft + 4), moving 1:1 on pan/zoom!
          const boxX = Math.round(boxLeft + 4);
          // Skip drawing pill if scrolled out of horizontal viewport
          if (boxX + boxW < 0 || boxX > W) continue;
          // Keep pill inside boxRight when box is narrower than pill only gracefully
          const clampedX = boxRight - boxLeft > boxW + 8 ? boxX : Math.round(boxLeft + 2);
          const boxY = Math.round(it.y - boxH / 2);

          ctx.fillStyle = "rgba(9, 9, 11, 0.94)";
          ctx.fillRect(clampedX, boxY, boxW, boxH);
          ctx.strokeStyle = it.border;
          ctx.lineWidth = 0.75;
          ctx.strokeRect(clampedX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

          ctx.fillStyle = it.fg;
          ctx.fillText(it.text, clampedX + 5, boxY + boxH / 2 + 0.5);
        }
      }

      ctx.restore();
    });
  }
}

class BottomPaneView implements IPrimitivePaneView {
  constructor(private readonly r: IPrimitivePaneRenderer) {}
  zOrder(): PrimitivePaneViewZOrder {
    return "bottom";
  }
  renderer(): IPrimitivePaneRenderer {
    return this.r;
  }
}

class TopPaneView implements IPrimitivePaneView {
  constructor(private readonly r: IPrimitivePaneRenderer) {}
  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }
  renderer(): IPrimitivePaneRenderer {
    return this.r;
  }
}

export class ChartOverlayPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate?: () => void;
  private data: ChartOverlayData = {
    supportZones: [],
    resistanceZones: [],
    tradePlan: null,
    visibility: { srZones: true, tradePlan: true, signals: true, emas: true },
    focusedZoneId: null,
    lastBarTime: null,
    barStepSeconds: 900,
  };
  private readonly views: readonly IPrimitivePaneView[];

  constructor() {
    const getChart = () => this.chart;
    const getSeries = () => this.series;
    const getData = () => this.data;
    this.views = [
      new BottomPaneView(new BackgroundShapesRenderer(getChart, getSeries, getData)),
      new TopPaneView(new TopLabelsRenderer(getChart, getSeries, getData)),
    ];
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = undefined;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  setData(next: ChartOverlayData): void {
    this.data = next;
    this.requestUpdate?.();
  }
}
