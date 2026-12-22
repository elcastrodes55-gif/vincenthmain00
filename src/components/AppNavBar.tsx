"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, BookOpen, Crosshair } from "lucide-react";
import { useEffect, useState } from "react";
import { formatWibClock } from "@/lib/wibTime";

interface AppNavBarProps {
  livePrice?: number | null;
  tickDir?: "up" | "down" | "flat";
  streamLive?: boolean;
  rightSlot?: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Mulai Trading", shortLabel: "Trading", icon: Crosshair },
  { href: "/history", label: "Riwayat & Belajar", shortLabel: "Riwayat", icon: BookOpen },
  { href: "/pro", label: "Chart Pro", shortLabel: "Chart Pro", icon: BarChart3 },
] as const;

export default function AppNavBar({
  livePrice,
  tickDir = "flat",
  streamLive = true,
  rightSlot,
}: AppNavBarProps) {
  const pathname = usePathname();
  const [wibTime, setWibTime] = useState<string>("");

  useEffect(() => {
    const update = () => setWibTime(formatWibClock(new Date(), false));
    update();
    const id = setInterval(update, 15_000);
    return () => clearInterval(id);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#1E242E] bg-[#0B0D10]/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:px-4">
          {/* Left: Brand + Live XAUUSD Price */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
            <Link href="/" className="flex shrink-0 items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center border border-[#D4A853]/50 bg-[#D4A853]/10 font-mono text-xs font-bold text-[#D4A853]">
                Au
              </div>
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="whitespace-nowrap text-xs font-semibold tracking-wider text-[#E6EAF0] sm:text-sm">
                    AURUM
                  </span>
                  <span className="rounded-sm border border-[#D4A853]/35 bg-[#D4A853]/10 px-1 py-0.5 font-mono text-[9px] font-semibold text-[#D4A853]">
                    V4
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-[#5C6777]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      streamLive ? "bg-[#10B981]" : "animate-pulse bg-[#D4A853]"
                    }`}
                  />
                  <span className="whitespace-nowrap font-mono tabular-nums">
                    {wibTime || "WIB"}
                  </span>
                </div>
              </div>
            </Link>

            {typeof livePrice === "number" && livePrice > 0 && (
              <>
                <div className="h-6 w-px bg-[#1E242E]" />
                <div className="flex flex-col leading-none">
                  <span className="text-[9px] font-mono uppercase tracking-wider text-[#5C6777]">
                    XAU/USD
                  </span>
                  <span
                    key={`${livePrice}-${tickDir}`}
                    data-testid="guided-live-price"
                    className={`mt-0.5 font-mono text-base font-semibold tabular-nums sm:text-lg ${
                      tickDir === "up"
                        ? "flash-up text-[#E6EAF0]"
                        : tickDir === "down"
                          ? "flash-down text-[#E6EAF0]"
                          : "text-[#E6EAF0]"
                    }`}
                  >
                    {livePrice.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Center/Right: Desktop 3-menu navigation */}
          <div className="flex items-center gap-2">
            <nav
              aria-label="Navigasi utama"
              className="hidden items-center rounded-md border border-[#1E242E] bg-[#101318] p-0.5 text-xs font-medium md:flex"
            >
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active =
                  href === "/" ? pathname === "/" : pathname?.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`flex items-center gap-1.5 rounded px-3 py-1.5 transition-colors ${
                      active
                        ? "bg-[#19202B] text-[#E6EAF0]"
                        : "text-[#8F9AA9] hover:text-[#E6EAF0]"
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${active ? "text-[#D4A853]" : "text-[#5C6777]"}`}
                    />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </nav>

            {rightSlot}
          </div>
        </div>
      </header>

      {/* Mobile Bottom 3-Menu Navigation Bar (Thumb-friendly >= 48px touch targets) */}
      <nav
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1E242E] bg-[#0B0D10]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map(({ href, shortLabel, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex min-h-[54px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  active ? "text-[#D4A853]" : "text-[#8F9AA9]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
