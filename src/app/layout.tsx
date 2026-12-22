import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AURUM // XAUUSD Quant Terminal — Live Chart & Signal Bot",
  description:
    "Terminal analisa teknikal dan bot sinyal XAUUSD real-time dengan deteksi area Support & Resistance otomatis, rencana Entry/SL/TP1-TP3, dan audit backtest walk-forward.",
};

export const viewport: Viewport = {
  themeColor: "#0B0D10",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="bg-[#0B0D10] text-[#E6EAF0] antialiased selection:bg-[#D4A853]/25 selection:text-[#F5D08A]">
        {children}
      </body>
    </html>
  );
}
