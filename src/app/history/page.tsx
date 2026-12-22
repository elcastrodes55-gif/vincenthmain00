import type { Metadata } from "next";
import HistoryLearningView from "@/components/HistoryLearningView";

export const metadata: Metadata = {
  title: "Riwayat & Belajar — AURUM QUANT V4",
  description:
    "Rekap harian per tanggal WIB, pertumbuhan modal USC/Rp, dan dashboard progres Self-Learning bot QUANT V4.",
};

export default function HistoryPage() {
  return <HistoryLearningView />;
}
