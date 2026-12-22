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

function computePlanGeometry(
  chart: IChartApi | null,
  series: ISeriesApi<SeriesType, Time>,
  data: ChartOverlayData,
  W: number
): PlanBoxGeometry | null {
  const plan = data.tradePlan;
  if (!data.visibility.tradePlan || !plan || plan.direction === 0) return null;

  const yEntry = series.priceToCoordinate(plan.entry);
  const ySl = series.priceToCoordinate(plan.stopLoss);
  const yTp2 = series.priceToCoordinate(plan.tp2);
  if (yEntry === null || ySl === null || yTp2 === null) return null;

  const yTp1 = series.priceToCoordinate(plan.tp1);
  const yTp3 = series.priceToCoordinate(plan.tp3);

  // Anchor box cleanly to signal candle (for active signal) or right after latest bar (for standby plan)
  let anchorX = Math.floor(W * 0.72);
  if (chart) {
    const refTime =
      plan.status === "ACTIVE_SIGNAL"
        ? plan.signalTime
        : (data.lastBarTime ?? plan.signalTime);
    const coord = chart.timeScale().timeToCoordinate(refTime as UTCTimestamp);
    if (coord !== null) {
      anchorX =
        plan.status === "ACTIVE_SIGNAL"
          ? Math.round(coord)
          : Math.round(coord) + 10;
    }
  }

  // Keep box neatly inside right half and leave clear lane on far-right for S/R pills if needed
  const boxRight = W - 8;
  const minWidth = 148;
  const boxLeft = Math.max(
    Math.floor(W * 0.45),
    Math.min(boxRight - minWidth, anchorX)
  );

  return { boxLeft, boxRight, yEntry, ySl, yTp1, yTp2, yTp3 };
}

/**
 * Layer 1 (zOrder: "bottom"): renders translucent S/R bands, Risk/Reward boxes,
 * and horizontal level lines BEHIND candlesticks so wicks stay crystal clear.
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
          const fillAlpha = isFocused
            ? 0.22
            : z.strengthLabel === "KUAT"
              ? 0.1
              : 0.06;
          const borderAlpha = isFocused
            ? 0.85
            : z.strengthLabel === "KUAT"
              ? 0.42
              : 0.22;

          ctx.fillStyle = isSup
            ? `rgba(16, 185, 129, ${fillAlpha})`
            : `rgba(239, 68, 68, ${fillAlpha})`;
          ctx.fillRect(0, top, W, height);

          ctx.strokeStyle = isSup
            ? `rgba(16, 185, 129, ${borderAlpha})`
            : `rgba(239, 68, 68, ${borderAlpha})`;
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

      // 2. Trade Plan Shaded Risk & Reward Boxes + Level Hairlines
      const plan = data.tradePlan;
      const geom = computePlanGeometry(this.getChart(), series, data, W);
      if (plan && geom) {
        const { boxLeft, boxRight, yEntry, ySl, yTp1, yTp2, yTp3 } = geom;
        const boxWidth = Math.max(40, boxRight - boxLeft);
        const ySlPlus =
          data.recommendedSlPlus != null
            ? series.priceToCoordinate(data.recommendedSlPlus)
            : null;

        // Risk region (Entry -> SL)
        ctx.fillStyle =
          plan.status === "ACTIVE_SIGNAL"
            ? "rgba(239, 68, 68, 0.11)"
            : "rgba(239, 68, 68, 0.065)";
        ctx.fillRect(boxLeft, Math.min(yEntry, ySl), boxWidth, Math.abs(ySl - yEntry));

        // Reward region (Entry -> Single TP / TP2)
        ctx.fillStyle =
          plan.status === "ACTIVE_SIGNAL"
            ? "rgba(16, 185, 129, 0.11)"
            : "rgba(16, 185, 129, 0.055)";
        ctx.fillRect(boxLeft, Math.min(yEntry, yTp2), boxWidth, Math.abs(yTp2 - yEntry));

        if (!data.singleTpOnly && yTp3 !== null) {
          ctx.fillStyle = "rgba(16, 185, 129, 0.04)";
          ctx.fillRect(boxLeft, Math.min(yTp2, yTp3), boxWidth, Math.abs(yTp3 - yTp2));
        }

        // Left vertical anchor hairline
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
        ctx.strokeStyle = "rgba(212, 168, 83, 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(boxLeft + 0.5, fullTop);
        ctx.lineTo(boxLeft + 0.5, fullBot);
        ctx.stroke();

        const strokeLine = (y: number | null, color: string, dashed: boolean) => {
          if (y === null || y < -10 || y > H + 10) return;
          ctx.strokeStyle = color;
          ctx.lineWidth = dashed ? 1 : 1.35;
          ctx.setLineDash(dashed ? [4, 3] : []);
          ctx.beginPath();
          ctx.moveTo(boxLeft, Math.round(y) + 0.5);
          ctx.lineTo(boxRight, Math.round(y) + 0.5);
          ctx.stroke();
          ctx.setLineDash([]);
        };

        strokeLine(yEntry, "rgba(212, 168, 83, 0.88)", false);
        strokeLine(ySl, "rgba(239, 68, 68, 0.88)", false);
        if (data.singleTpOnly) {
          strokeLine(yTp2, "rgba(16, 185, 129, 0.92)", false);
          if (ySlPlus !== null) {
            strokeLine(ySlPlus, "rgba(250, 204, 21, 0.92)", true);
          }
        } else {
          strokeLine(yTp1, "rgba(16, 185, 129, 0.6)", true);
          strokeLine(yTp2, "rgba(16, 185, 129, 0.88)", false);
          strokeLine(yTp3, "rgba(16, 185, 129, 0.45)", true);
        }
      }

      ctx.restore();
    });
  }

  draw(): void {}
}

/**
 * Layer 2 (zOrder: "top"): renders crisp non-overlapping monospace pill tags
 * ABOVE candlesticks — S/R labels anchored left-side, Trade Plan tags anchored right-side
 * so labels NEVER collide with candles or with each other!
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
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = "middle";

      // 1. S/R Zone Pill Labels on the clean LEFT margin (x = 10)
      if (data.visibility.srZones) {
        const allZones = [...data.resistanceZones, ...data.supportZones];
        const placedLeftYs: number[] = [];
        for (const z of allZones) {
          const yTop = series.priceToCoordinate(z.high);
          const yBot = series.priceToCoordinate(z.low);
          if (yTop === null || yBot === null) continue;
          const midY = (yTop + yBot) / 2;
          if (midY < 28 || midY > H - 20) continue;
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
              ? "rgba(6, 78, 59, 0.96)"
              : "rgba(11, 13, 16, 0.9)"
            : isFocused
              ? "rgba(127, 29, 29, 0.96)"
              : "rgba(11, 13, 16, 0.9)";
          ctx.fillRect(boxX, boxY, boxW, boxH);
          ctx.strokeStyle = isSup
            ? "rgba(16, 185, 129, 0.5)"
            : "rgba(239, 68, 68, 0.5)";
          ctx.lineWidth = 0.75;
          ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

          ctx.fillStyle = isSup ? "#34D399" : "#F87171";
          ctx.fillText(tag, boxX + 5, boxY + boxH / 2 + 0.5);
        }
      }

      // 2. Trade Plan Pill Labels right-aligned in the open right margin (never crossing candle wicks!)
      const plan = data.tradePlan;
      const geom = computePlanGeometry(this.getChart(), series, data, W);
      if (plan && geom) {
        const { boxRight, yEntry, ySl, yTp1, yTp2, yTp3 } = geom;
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
                  fg: "#F5D08A",
                  border: "rgba(212, 168, 83, 0.7)",
                },
                {
                  y: ySl,
                  text: `SL ${plan.stopLoss.toFixed(2)}`,
                  fg: "#FCA5A5",
                  border: "rgba(239, 68, 68, 0.7)",
                },
                ...(ySlPlus !== null && data.recommendedSlPlus != null
                  ? [
                      {
                        y: ySlPlus,
                        text: `SL+ ${data.recommendedSlPlus.toFixed(2)}`,
                        fg: "#FDE047",
                        border: "rgba(250, 204, 21, 0.75)",
                      },
                    ]
                  : []),
                {
                  y: yTp2,
                  text: `TP ${plan.tp2.toFixed(2)} (${plan.rrTp2}R)`,
                  fg: "#34D399",
                  border: "rgba(16, 185, 129, 0.75)",
                },
              ]
            : [
                {
                  y: yEntry,
                  text: `${prefix}ENTRY ${plan.entry.toFixed(2)}`,
                  fg: "#F5D08A",
                  border: "rgba(212, 168, 83, 0.65)",
                },
                {
                  y: ySl,
                  text: `SL ${plan.stopLoss.toFixed(2)}`,
                  fg: "#FCA5A5",
                  border: "rgba(239, 68, 68, 0.65)",
                },
                {
                  y: yTp1,
                  text: `TP1 ${plan.tp1.toFixed(2)} (${plan.rrTp1}R)`,
                  fg: "#6EE7B7",
                  border: "rgba(16, 185, 129, 0.45)",
                },
                {
                  y: yTp2,
                  text: `TP2 ${plan.tp2.toFixed(2)} (${plan.rrTp2}R)`,
                  fg: "#34D399",
                  border: "rgba(16, 185, 129, 0.7)",
                },
                {
                  y: yTp3,
                  text: `TP3 ${plan.tp3.toFixed(2)} (${plan.rrTp3}R)`,
                  fg: "#A7F3D0",
                  border: "rgba(16, 185, 129, 0.4)",
                },
              ];

        const placedRightYs: number[] = [];
        for (const it of items) {
          if (it.y === null || it.y < 14 || it.y > H - 14) continue;
          if (placedRightYs.some((py) => Math.abs(py - it.y!) < 17)) continue;
          placedRightYs.push(it.y);

          const tw = ctx.measureText(it.text).width;
          const boxW = tw + 10;
          const boxH = 16;
          const boxX = boxRight - boxW - 2;
          const boxY = Math.round(it.y - boxH / 2);

          ctx.fillStyle = "rgba(11, 13, 16, 0.94)";
          ctx.fillRect(boxX, boxY, boxW, boxH);
          ctx.strokeStyle = it.border;
          ctx.lineWidth = 0.75;
          ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

          ctx.fillStyle = it.fg;
          ctx.fillText(it.text, boxX + 5, boxY + boxH / 2 + 0.5);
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
