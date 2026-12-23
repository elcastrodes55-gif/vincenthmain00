"use client";

import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Send,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  getSoundEnabled,
  playAurumAlert,
  setSoundEnabled,
} from "@/lib/audioAlert";
import { emitInAppNotification } from "@/lib/notificationBus";

interface NotificationSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSoundChange?: (enabled: boolean) => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function NotificationSettingsModal({
  open,
  onClose,
  onSoundChange,
}: NotificationSettingsModalProps) {
  const [soundOn, setSoundOn] = useState(true);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSoundOn(getSoundEnabled());
    setStatusNote(null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);

    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);

    if (supported) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => setPushSubscribed(false));
    }

    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    onSoundChange?.(next);
    if (next) playAurumAlert("SL_PLUS", true);
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    setStatusNote(null);
    try {
      if (!pushSupported) {
        setStatusNote(
          "Browser ini belum mendukung notifikasi latar belakang. Untuk iPhone, pasang dulu ke Layar Utama (Add to Home Screen)."
        );
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setStatusNote(
          "Izin notifikasi belum diberikan. Aktifkan izin notifikasi di pengaturan browser Anda."
        );
        return;
      }

      const cfgRes = await fetch("/api/push/subscribe", { cache: "no-store" });
      const cfg = (await cfgRes.json()) as { enabled?: boolean; publicKey?: string | null };
      if (!cfg.enabled || !cfg.publicKey) {
        setStatusNote("Layanan notifikasi latar belakang sedang disiapkan.");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyBytes = urlBase64ToUint8Array(cfg.publicKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer as ArrayBuffer,
        });
      }

      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          notify_signals: true,
          notify_sl_plus: true,
        }),
      });
      if (!saveRes.ok) throw new Error("Gagal menyimpan perangkat");

      setPushSubscribed(true);
      setStatusNote("Notifikasi latar belakang aktif — sinyal tetap masuk walau web ditutup.");
      playAurumAlert("SIGNAL", true);
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : "Gagal mengaktifkan notifikasi latar belakang."
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setStatusNote(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe();
      }
      setPushSubscribed(false);
      setStatusNote("Notifikasi latar belakang dinonaktifkan di perangkat ini.");
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setTestingPush(true);
    setStatusNote(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) {
        setStatusNote("Aktifkan notifikasi latar belakang terlebih dahulu.");
        return;
      }
      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "SIGNAL", subscription: sub.toJSON() }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error ?? "Gagal mengirim push uji coba");
      }
      setStatusNote("Notifikasi uji coba berhasil dikirim ke perangkat Anda.");
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : "Gagal mengirim notifikasi uji coba."
      );
    } finally {
      setTestingPush(false);
    }
  };

  const handleTestPillPreview = () => {
    emitInAppNotification({
      kind: "SIGNAL",
      title: "Sinyal BUY XAU/USD · 15m (Grade A+)",
      subtitle: "Entry 3605.50 · SL 3600.20 · TP 3618.40 · Lot 0.06",
      actionHref: "/trade",
      actionLabel: "Buka",
      playSound: true,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Notifikasi & Suara"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg border border-[#27272A] bg-[#111114] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#27272A] pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#FAFAFA]">
              Notifikasi & Suara
            </h2>
            <p className="mt-0.5 text-[11px] text-[#71717A]">
              Peringatan sinyal baru & penjaga posisi SL+
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan notifikasi"
            className="rounded-md border border-[#27272A] p-1.5 text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {/* 1. Background Push Notification Toggle */}
          <div className="rounded-md border border-[#27272A] bg-[#09090B] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FAFAFA]">
              <span>Notifikasi Push Latar Belakang</span>
              {pushSubscribed && (
                <span className="inline-flex items-center gap-1 rounded bg-[#00C087]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#00C087]">
                  <CheckCircle2 className="h-3 w-3" />
                  Aktif
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1AA]">
              Notifikasi sinyal BUY/SELL dan instruksi SL+ tetap masuk ke HP/desktop walau web sedang ditutup.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              {!pushSubscribed ? (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={handleEnablePush}
                  data-testid="enable-push-btn"
                  className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#FAFAFA] px-3 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>{pushBusy ? "Mengaktifkan..." : "Aktifkan Notifikasi Push"}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={testingPush}
                    onClick={handleSendTestPush}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#FAFAFA] px-3 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E4E4E7] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{testingPush ? "Mengirim..." : "Kirim Push Tes"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={handleDisablePush}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-3 text-xs font-medium text-[#A1A1AA] hover:text-[#F6465D]"
                  >
                    <BellOff className="h-3.5 w-3.5" />
                    <span>Matikan</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 2. Sound Switch */}
          <div className="flex items-center justify-between rounded-md border border-[#27272A] bg-[#09090B] px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              {soundOn ? (
                <Volume2 className="h-4 w-4 text-[#00C087]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#71717A]" />
              )}
              <div>
                <div className="text-xs font-semibold text-[#FAFAFA]">
                  Suara Notifikasi Dalam Aplikasi
                </div>
                <div className="text-[11px] text-[#71717A]">
                  Nada berbeda untuk sinyal baru vs update SL+
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={soundOn}
              onClick={toggleSound}
              className={`relative h-5 w-9 rounded-full transition-colors ${
                soundOn ? "bg-[#2962FF]" : "bg-[#27272A]"
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                  soundOn ? "translate-x-4.5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          {/* 3. Interactive Sound & Pill Test Buttons */}
          <div className="rounded-md border border-[#27272A] bg-[#09090B] p-3.5">
            <div className="mb-2.5 text-[11px] font-medium text-[#A1A1AA]">
              Uji Suara & Tampilan Sebelum Trading
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="test-sound-signal-btn"
                onClick={() => playAurumAlert("SIGNAL", true)}
                className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#00C087]/35 bg-[#00C087]/10 px-3 text-xs font-semibold text-[#00C087] transition-colors hover:bg-[#00C087]/20"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Tes Suara Sinyal</span>
              </button>
              <button
                type="button"
                data-testid="test-sound-slplus-btn"
                onClick={() => playAurumAlert("SL_PLUS", true)}
                className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#F0B90B]/35 bg-[#F0B90B]/10 px-3 text-xs font-semibold text-[#F0B90B] transition-colors hover:bg-[#F0B90B]/20"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Tes Suara SL+</span>
              </button>
            </div>
            <button
              type="button"
              data-testid="test-pill-btn"
              onClick={handleTestPillPreview}
              className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-3 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#3F3F46]"
            >
              <BellRing className="h-3.5 w-3.5 text-[#2962FF]" />
              <span>Tes Tampilan Notif</span>
            </button>
          </div>

          {statusNote && (
            <div className="rounded-md border border-[#27272A] bg-[#18181B] px-3 py-2.5 text-[11px] leading-relaxed text-[#FAFAFA]">
              {statusNote}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
