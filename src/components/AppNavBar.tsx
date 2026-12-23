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
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#080B10]/90 pt-[env(safe-area-inset-top)] shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        <div
          className={`mx-auto flex h-14 w-full items-center justify-between gap-3 px-3 sm:px-5 ${
            fullWidth ? "max-w-none" : "max-w-6xl"
          }`}
        >
          {/* Left: Brand Emblem + Live XAU/USD Ticker */}
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <Link href="/" className="group flex shrink-0 items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#D4A853]/45 bg-gradient-to-br from-[#D4A853]/20 via-[#D4A853]/10 to-transparent font-mono text-xs font-bold text-[#F5D08A] shadow-[0_0_20px_rgba(212,168,83,0.12)] transition-all group-hover:border-[#D4A853]/75">
                Au
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold tracking-[0.12em] text-[#F8FAFC]">
                  AURUM
                </span>
                <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#64748B]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      streamLive
                        ? "bg-[#10B981] shadow-[0_0_8px_#10B981]"
                        : "animate-pulse bg-[#D4A853]"
                    }`}
                  />
                  <span className="tabular-nums">{wibTime || "WIB"}</span>
                </span>
              </div>
            </Link>

            {typeof livePrice === "number" && livePrice > 0 && (
              <>
                <div className="h-6 w-px shrink-0 bg-white/[0.08]" />
                <div className="flex min-w-0 items-baseline gap-2.5">
                  <div className="flex flex-col leading-none">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                      XAU/USD
                    </span>
                    <span
                      key={`${livePrice}-${tickDir}`}
                      data-testid="live-spot-price"
                      className={`mt-0.5 font-mono text-base font-bold tabular-nums tracking-tight sm:text-lg ${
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
                      className={`hidden whitespace-nowrap rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums sm:inline-block ${
                        isPositive
                          ? "border-[#10B981]/25 bg-[#10B981]/10 text-[#34D399]"
                          : "border-[#EF4444]/25 bg-[#EF4444]/10 text-[#F87171]"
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

          {/* Center: Elevated 3-Tab Segmented Nav (Desktop) */}
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0E121A] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] md:flex"
          >
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/" ? pathname === "/" : pathname?.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all ${
                    active
                      ? "bg-gradient-to-b from-[#1E2636] to-[#151B27] text-[#F8FAFC] shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)]"
                      : "text-[#8F9AA9] hover:text-[#E6EAF0]"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active ? "text-[#D4A853]" : "text-[#64748B]"
                    }`}
                  />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right Slot + Global Notification Settings Bell */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              data-testid="open-notif-settings-btn"
              aria-label="Pengaturan notifikasi dan suara"
              title="Notifikasi Push & Suara"
              className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-all ${
                soundOn
                  ? "border-[#D4A853]/35 bg-[#D4A853]/10 text-[#F5D08A] hover:border-[#D4A853]/60"
                  : "border-white/[0.08] bg-[#10141D] text-[#8F9AA9] hover:text-[#E6EAF0]"
              }`}
            >
              {soundOn ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
              <span className="hidden lg:inline">Notif</span>
            </button>
            {rightSlot}
          </div>
        </div>
      </header>

      {/* Mobile Bottom 3-Tab Navigation (Glass Dock) */}
      <nav
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#080B10]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  active ? "text-[#F5D08A]" : "text-[#8F9AA9]"
                }`}
              >
                {active && (
                  <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#D4A853]" />
                )}
                <Icon className="h-4 w-4" />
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
