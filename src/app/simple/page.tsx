import type { Metadata } from "next";
import TradingTerminal from "@/components/TradingTerminal";

export const metadata: Metadata = {
  title: "AURUM Simple — Sinyal Emas XAU/USD",
  description: "Sinyal beli/jual emas yang mudah dipahami pemula, dengan chart candlestick langsung.",
};

export default function SimplePage() {
  return <TradingTerminal simple />;
}
