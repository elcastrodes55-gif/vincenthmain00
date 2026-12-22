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
  title: "AURUM — XAU/USD Chart & Trading",
  description:
    "Chart candlestick XAU/USD real-time, panduan eksekusi MT5 harian, manajemen risiko otomatis, dan rekap performa trading.",
};

export const viewport: Viewport = {
  themeColor: "#090B0E",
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
      <body className="bg-[#090B0E] text-[#E6EAF0] antialiased selection:bg-[#D4A853]/25 selection:text-[#F5D08A]">
        {children}
      </body>
    </html>
  );
}
