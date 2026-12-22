import type { Metadata } from "next";
import TradingTerminal from "@/components/TradingTerminal";

export const metadata: Metadata = {
  title: "Chart Pro — AURUM QUANT V4 Terminal",
  description:
    "Tampilan terminal lengkap XAUUSD dengan chart candlestick multi-indikator, zona S/R otomatis, dan audit backtest walk-forward.",
};

export default function ProPage() {
  return <TradingTerminal />;
}
