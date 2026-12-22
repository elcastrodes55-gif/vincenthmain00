import type { Metadata } from "next";
import HistoryLearningView from "@/components/HistoryLearningView";

export const metadata: Metadata = {
  title: "Riwayat — AURUM",
  description:
    "Rekap hasil trading XAU/USD harian WIB, statistik win rate, serta ringkasan performa sesi dan timeframe.",
};

export default function HistoryPage() {
  return <HistoryLearningView />;
}
