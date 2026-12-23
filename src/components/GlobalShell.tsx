"use client";

import Link from "next/link";
import { ArrowUpRight, Download, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { playAurumAlert } from "@/lib/audioAlert";
import {
  emitInAppNotification,
  subscribeInAppNotifications,
  type InAppNotificationEvent,
} from "@/lib/notificationBus";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const INSTALL_DISMISSED_KEY = "aurum_pwa_install_dismissed";

export default function GlobalShell() {
  const [activePill, setActivePill] = useState<InAppNotificationEvent | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(true);

  // Register Service Worker & listen to foreground push relays
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});

      const onSwMessage = (event: MessageEvent) => {
        const data = event.data as {
          type?: string;
          payload?: {
            title?: string;
            body?: string;
            kind?: "SIGNAL" | "SL_PLUS" | "BE_PLUS" | "HIT";
            url?: string;
          };
        };
        if (data?.type === "AURUM_PUSH_RECEIVED" && data.payload) {
          emitInAppNotification({
            kind: data.payload.kind ?? "SIGNAL",
            title: data.payload.title ?? "Pembaruan XAU/USD",
            subtitle: data.payload.body,
            actionHref: data.payload.url ?? "/trade",
            actionLabel: "Buka",
            playSound: true,
          });
        }
      };

      navigator.serviceWorker.addEventListener("message", onSwMessage);
      return () => navigator.serviceWorker.removeEventListener("message", onSwMessage);
    }
  }, []);

  // Subscribe to In-App Apple-style Floating Pill notifications
  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeInAppNotifications((ev) => {
      setActivePill(ev);
      if (ev.playSound !== false && ev.kind !== "INFO") {
        playAurumAlert(ev.kind);
      }
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        setActivePill((cur) => (cur?.id === ev.id ? null : cur));
      }, 9000);
    });
    return () => {
      unsub();
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  // Subtle PWA Install Banner detection (Android/Chrome/Desktop + iOS Safari)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const dismissed = localStorage.getItem(INSTALL_DISMISSED_KEY) === "1";

    if (isStandalone || dismissed) {
      setInstallDismissed(true);
      return;
    }

    const ua = window.navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|Chrome/i.test(ua);
    if (isIos && isSafari) {
      setShowIosGuide(true);
      setInstallDismissed(false);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
      setInstallDismissed(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const dismissInstall = () => {
    setInstallDismissed(true);
    setInstallEvent(null);
    setShowIosGuide(false);
    localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
  };

  const triggerInstall = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const res = await installEvent.userChoice;
    if (res.outcome === "accepted") {
      dismissInstall();
    }
  };

  const dotColor =
    activePill?.kind === "SIGNAL"
      ? "#10B981"
      : activePill?.kind === "SL_PLUS" || activePill?.kind === "BE_PLUS"
        ? "#D4A853"
        : activePill?.kind === "HIT"
          ? "#34D399"
          : "#94A3B8";

  const borderTone =
    activePill?.kind === "SIGNAL"
      ? "border-[#10B981]/40"
      : activePill?.kind === "SL_PLUS" || activePill?.kind === "BE_PLUS"
        ? "border-[#D4A853]/45"
        : "border-white/15";

  return (
    <>
      {/* === LAYER 2: APPLE-STYLE FROSTED DARK GLASS FLOATING PILL === */}
      {activePill && (
        <div
          role="status"
          aria-live="polite"
          data-testid="floating-notification-pill"
          className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-3 pt-[env(safe-area-inset-top)]"
        >
          <div
            className={`pill-spring-in pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-2xl border bg-[#0E121B]/92 px-3.5 py-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl ${borderTone}`}
          >
            {/* Subtle glowing status dot */}
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span
                className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-50"
                style={{ backgroundColor: dotColor }}
              />
              <span
                className="relative inline-flex h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: dotColor }}
              />
            </span>

            {/* Concise 2-line content */}
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[#F8FAFC]">
                {activePill.title}
              </div>
              {activePill.subtitle && (
                <div className="mt-0.5 truncate font-mono text-[11px] text-[#94A3B8] tabular-nums">
                  {activePill.subtitle}
                </div>
              )}
            </div>

            {activePill.actionHref && (
              <Link
                href={activePill.actionHref}
                onClick={() => setActivePill(null)}
                className="flex shrink-0 items-center gap-1 rounded-full bg-[#D4A853] px-3 py-1.5 text-[11px] font-semibold text-[#090B0E] transition-colors hover:bg-[#E7C374]"
              >
                <span>{activePill.actionLabel ?? "Buka"}</span>
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            )}

            <button
              type="button"
              onClick={() => setActivePill(null)}
              aria-label="Tutup notifikasi"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#64748B] transition-colors hover:bg-white/5 hover:text-[#E6EAF0]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* === SUBTLE, DISMISSIBLE PWA INSTALL PROMPT === */}
      {!installDismissed && (installEvent || showIosGuide) && (
        <div
          data-testid="pwa-install-banner"
          className="fixed right-3 bottom-[68px] left-3 z-40 mx-auto max-w-md rounded-2xl border border-[#D4A853]/30 bg-[#10141E]/95 px-4 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl md:right-5 md:bottom-5 md:left-auto md:w-80"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4A853]/45 bg-[#D4A853]/12 font-mono text-xs font-bold text-[#D4A853]">
              Au
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#F8FAFC]">
                Pasang AURUM di Layar Utama
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#8F9AA9]">
                {showIosGuide ? (
                  <>
                    Ketuk ikon <Share className="inline h-3 w-3 text-[#D4A853]" /> lalu pilih{" "}
                    <strong className="text-[#CBD5E1]">Tambah ke Layar Utama</strong> agar notifikasi push & tampilan penuh aktif.
                  </>
                ) : (
                  "Tampil layar penuh seperti aplikasi asli dengan notifikasi sinyal latar belakang."
                )}
              </p>
              {installEvent && (
                <button
                  type="button"
                  onClick={triggerInstall}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#D4A853] px-3 py-1.5 text-[11px] font-semibold text-[#090B0E] transition-colors hover:bg-[#E7C374]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Install Aplikasi</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={dismissInstall}
              aria-label="Tutup ajakan install"
              className="rounded-lg p-1 text-[#64748B] hover:text-[#E6EAF0]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
