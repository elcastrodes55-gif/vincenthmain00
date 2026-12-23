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

const INSTALL_DISSED_KEY = "aurum_pwa_install_dismissed";

export default function GlobalShell() {
  const [activePill, setActivePill] = useState<InAppNotificationEvent | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(true);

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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const dismissed = localStorage.getItem(INSTALL_DISSED_KEY) === "1";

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
    localStorage.setItem(INSTALL_DISSED_KEY, "1");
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
      ? "#00C087"
      : activePill?.kind === "SL_PLUS" || activePill?.kind === "BE_PLUS"
        ? "#F0B90B"
        : activePill?.kind === "HIT"
          ? "#00C087"
          : "#2962FF";

  const borderTone =
    activePill?.kind === "SIGNAL"
      ? "border-[#00C087]/50"
      : activePill?.kind === "SL_PLUS" || activePill?.kind === "BE_PLUS"
        ? "border-[#F0B90B]/50"
        : "border-[#3F3F46]";

  return (
    <>
      {/* === FLOATING NOTIFICATION PILL (Carbon Institutional Style) === */}
      {activePill && (
        <div
          role="status"
          aria-live="polite"
          data-testid="floating-notification-pill"
          className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-3 pt-[env(safe-area-inset-top)]"
        >
          <div
            className={`pill-spring-in pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-lg border bg-[#111114]/95 px-3.5 py-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.75)] backdrop-blur-md ${borderTone}`}
          >
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span
                className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-45"
                style={{ backgroundColor: dotColor }}
              />
              <span
                className="relative inline-flex h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: dotColor }}
              />
            </span>

            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[#FAFAFA]">
                {activePill.title}
              </div>
              {activePill.subtitle && (
                <div className="mt-0.5 truncate font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                  {activePill.subtitle}
                </div>
              )}
            </div>

            {activePill.actionHref && (
              <Link
                href={activePill.actionHref}
                onClick={() => setActivePill(null)}
                className="flex shrink-0 items-center gap-1 rounded-md bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
              >
                <span>{activePill.actionLabel ?? "Buka"}</span>
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            )}

            <button
              type="button"
              onClick={() => setActivePill(null)}
              aria-label="Tutup notifikasi"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-[#18181B] hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* === SUBTLE PWA INSTALL BANNER === */}
      {!installDismissed && (installEvent || showIosGuide) && (
        <div
          data-testid="pwa-install-banner"
          className="fixed right-3 bottom-[68px] left-3 z-40 mx-auto max-w-md rounded-lg border border-[#27272A] bg-[#111114] px-4 py-3 shadow-[0_14px_36px_rgba(0,0,0,0.7)] md:right-5 md:bottom-5 md:left-auto md:w-80"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#FAFAFA] font-mono text-[11px] font-bold text-[#09090B]">
              AU
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#FAFAFA]">
                Pasang AURUM di Layar Utama
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                {showIosGuide ? (
                  <>
                    Ketuk ikon <Share className="inline h-3 w-3 text-[#2962FF]" /> lalu pilih{" "}
                    <strong className="text-[#FAFAFA]">Tambah ke Layar Utama</strong> agar notifikasi push & layar penuh aktif.
                  </>
                ) : (
                  "Tampil layar penuh dengan notifikasi sinyal latar belakang."
                )}
              </p>
              {installEvent && (
                <button
                  type="button"
                  onClick={triggerInstall}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-[#FAFAFA] px-3 py-1.5 text-[11px] font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7]"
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
              className="rounded p-1 text-[#71717A] hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
