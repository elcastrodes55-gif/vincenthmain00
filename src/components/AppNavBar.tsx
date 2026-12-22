"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Clock, Crosshair } from "lucide-react";
import { useEffect, useState } from "react";
import { formatWibClock } from "@/lib/wibTime";

interface AppNavBarProps {
  livePrice?: number | null;
  changeUsd?: number | null;
  changePct?: number | null;
  tickDir?: "up" | "down" | "flat";
  streamLive?: boolean;
  fullWidth?: boolean;
  rightSlot?: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Chart", icon: BarChart3 },
  { href: "/trade", label: "Trading", icon: Crosshair },
  { href: "/history", label: "Riwayat", icon: Clock },
] as const;

export default function AppNavBar({
  livePrice,
  changeUsd,
  changePct,
  tickDir = "flat",
  streamLive = true,
  fullWidth = false,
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

  const hasChange =
    typeof changeUsd === "number" &&
    typeof changePct === "number" &&
    Number.isFinite(changeUsd) &&
    Number.isFinite(changePct);
  const isPositive = (changeUsd ?? 0) >= 0;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#1C222C] bg-[#0B0D10]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div
          className={`mx-auto flex h-14 w-full items-center justify-between gap-3 px-3 sm:px-5 ${
            fullWidth ? "max-w-none" : "max-w-5xl"
          }`}
        >
          {/* Left: Brand + Live XAU/USD Ticker */}
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <Link href="/" className="flex shrink-0 items-center gap-2.5 group">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/10 font-mono text-xs font-bold text-[#D4A853] transition-colors group-hover:border-[#D4A853]/70">
                Au
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold tracking-wider text-[#F1F5F9]">
                  AURUM
                </span>
                <span className="flex items-center gap-1.5 text-[10px] font-mono text-[#64748B]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      streamLive ? "bg-[#10B981]" : "animate-pulse bg-[#D4A853]"
                    }`}
                  />
                  <span className="tabular-nums">{wibTime || "WIB"}</span>
                </span>
              </div>
            </Link>

            {typeof livePrice === "number" && livePrice > 0 && (
              <>
                <div className="h-6 w-px shrink-0 bg-[#1E242E]" />
                <div className="flex min-w-0 items-baseline gap-2.5">
                  <div className="flex flex-col leading-none">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                      XAU/USD
                    </span>
                    <span
                      key={`${livePrice}-${tickDir}`}
                      data-testid="live-spot-price"
                      className={`mt-0.5 font-mono text-base font-semibold tabular-nums sm:text-lg ${
                        tickDir === "up"
                          ? "flash-up text-[#F8FAFC]"
                          : tickDir === "down"
                            ? "flash-down text-[#F8FAFC]"
                            : "text-[#F8FAFC]"
                      }`}
                    >
                      {livePrice.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>

                  {hasChange && (
                    <span
                      className={`hidden whitespace-nowrap font-mono text-xs font-medium tabular-nums sm:inline ${
                        isPositive ? "text-[#10B981]" : "text-[#EF4444]"
                      }`}
                    >
                      {isPositive ? "+" : ""}
                      {changeUsd!.toFixed(2)} ({isPositive ? "+" : ""}
                      {changePct!.toFixed(2)}%)
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Center: Clean 3-Tab Navigation (Desktop) */}
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-0.5 rounded-lg border border-[#1E242E] bg-[#101318] p-1 md:flex"
          >
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/" ? pathname === "/" : pathname?.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#1A212D] text-[#F8FAFC]"
                      : "text-[#8F9AA9] hover:text-[#E6EAF0]"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active ? "text-[#D4A853]" : "text-[#5C6777]"
                    }`}
                  />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right Slot */}
          <div className="flex shrink-0 items-center gap-2">
            {rightSlot}
          </div>
        </div>
      </header>

      {/* Mobile Bottom 3-Tab Navigation */}
      <nav
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1C222C] bg-[#0B0D10]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  active ? "text-[#D4A853]" : "text-[#8F9AA9]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
