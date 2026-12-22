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
  title: "AURUM QUANT V4 — Asisten Trading XAUUSD & MT5",
  description:
    "Asisten trading pribadi XAUUSD dengan mesin QUANT V4, rencana 1-entry 1-TP, pengawal SL+ otomatis, jurnal WIB harian, dan Self-Learning 2-lapis.",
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
