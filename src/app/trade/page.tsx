import type { Metadata } from "next";
import GuidedTradingWorkspace from "@/components/GuidedTradingWorkspace";

export const metadata: Metadata = {
  title: "Trading — AURUM",
  description:
    "Panduan eksekusi trading XAU/USD harian untuk MetaTrader 5 dengan lot dinamis, 1 target TP, dan penjaga SL+.",
};

export default function TradePage() {
  return <GuidedTradingWorkspace />;
}
