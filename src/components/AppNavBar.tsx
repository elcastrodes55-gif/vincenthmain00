"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Bell, BellOff, Clock, Crosshair } from "lucide-react";
import { useEffect, useState } from "react";
import NotificationSettingsModal from "./NotificationSettingsModal";
import { getSoundEnabled } from "@/lib/audioAlert";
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
  const [notifOpen, setNotifOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    setSoundOn(getSoundEnabled());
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
      <header className="sticky top-0 z-30 border-b border-[#27272A] bg-[#09090B] pt-[env(safe-area-inset-top)]">
        <div
          className={`mx-auto flex h-12 w-full items-center justify-between gap-3 px-3 sm:px-4 ${
            fullWidth ? "max-w-none" : "max-w-6xl"
          }`}
        >
          {/* Left: Stark Institutional Wordmark + Live XAU/USD Spot Ticker */}
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" className="group flex shrink-0 items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-[4px] bg-[#FAFAFA] font-mono text-[11px] font-bold tracking-tight text-[#09090B]">
                AU
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-[13px] font-bold tracking-[0.06em] text-[#FAFAFA]">
                  AURUM
                </span>
                <span className="hidden items-center gap-1.5 font-mono text-[10px] text-[#71717A] sm:inline-flex">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      streamLive ? "bg-[#00C087]" : "animate-pulse bg-[#F0B90B]"
                    }`}
                  />
                  <span className="tabular-nums">{wibTime || "WIB"}</span>
                </span>
              </div>
            </Link>

            {typeof livePrice === "number" && livePrice > 0 && (
              <>
                <div className="h-5 w-px shrink-0 bg-[#27272A]" />
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="hidden font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A] sm:inline">
                      XAU/USD
                    </span>
                    <span
                      key={`${livePrice}-${tickDir}`}
                      data-testid="live-spot-price"
                      className={`font-mono text-sm font-semibold tabular-nums tracking-tight sm:text-[15px] ${
                        tickDir === "up"
                          ? "flash-up text-[#FAFAFA]"
                          : tickDir === "down"
                            ? "flash-down text-[#FAFAFA]"
                            : "text-[#FAFAFA]"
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
                      className={`hidden whitespace-nowrap font-mono text-[11px] font-medium tabular-nums sm:inline-block ${
                        isPositive ? "text-[#00C087]" : "text-[#F6465D]"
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

          {/* Center: Crisp TradingView-Style Underline Tabs (Desktop) */}
          <nav
            aria-label="Navigasi utama"
            className="hidden h-full items-stretch gap-1 md:flex"
          >
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/" ? pathname === "/" : pathname?.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? "text-[#FAFAFA]"
                      : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active ? "text-[#2962FF]" : "text-[#71717A]"
                    }`}
                  />
                  <span>{label}</span>
                  {active && (
                    <span className="absolute inset-x-1.5 bottom-0 h-[2px] bg-[#2962FF]" />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right Slot + Quiet Alert Control */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              data-testid="open-notif-settings-btn"
              aria-label="Pengaturan notifikasi dan suara"
              title="Notifikasi Push & Suara"
              className="flex h-8 items-center gap-1.5 rounded-md border border-[#27272A] bg-[#111114] px-2.5 text-xs font-medium text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#FAFAFA]"
            >
              <span className="relative flex items-center">
                {soundOn ? (
                  <Bell className="h-3.5 w-3.5 text-[#FAFAFA]" />
                ) : (
                  <BellOff className="h-3.5 w-3.5 text-[#71717A]" />
                )}
                {soundOn && (
                  <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-[#00C087]" />
                )}
              </span>
              <span className="hidden lg:inline">Notif</span>
            </button>
            {rightSlot}
          </div>
        </div>
      </header>

      {/* Mobile Bottom 3-Tab Bar (Flat Carbon Dock) */}
      <nav
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#27272A] bg-[#09090B] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                  active ? "text-[#FAFAFA]" : "text-[#71717A]"
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-4 h-[2px] bg-[#2962FF]" />
                )}
                <Icon
                  className={`h-4 w-4 ${active ? "text-[#2962FF]" : "text-[#71717A]"}`}
                />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <NotificationSettingsModal
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onSoundChange={setSoundOn}
      />
    </>
  );
}
