"use client";

import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Send,
  Sparkles,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Notifikasi & Suara"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-white/12 bg-[#0F131B] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)]"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#D4A853]/35 bg-[#D4A853]/12 text-[#E7C374]">
              <BellRing className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Notifikasi & Suara
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Peringatan sinyal baru & penjaga posisi SL+
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan notifikasi"
            className="rounded-lg border border-white/[0.08] p-1.5 text-[#8F9AA9] transition-colors hover:text-[#F8FAFC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          {/* 1. Background Push Notification Toggle */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0A0D12] p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F8FAFC]">
                  <span>Notifikasi Push Latar Belakang</span>
                  {pushSubscribed && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-medium text-[#34D399]">
                      <CheckCircle2 className="h-3 w-3" />
                      Aktif
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#8F9AA9]">
                  Notifikasi sinyal BUY/SELL dan instruksi SL+ tetap masuk ke HP/desktop walau web sedang ditutup.
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {!pushSubscribed ? (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={handleEnablePush}
                  data-testid="enable-push-btn"
                  className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D4A853] px-3 text-xs font-semibold text-[#090B0E] transition-colors hover:bg-[#E7C374] disabled:opacity-50"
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
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D4A853]/40 bg-[#D4A853]/12 px-3 text-xs font-medium text-[#F5D08A] transition-colors hover:bg-[#D4A853]/20 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{testingPush ? "Mengirim..." : "Kirim Push Tes"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={handleDisablePush}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#141923] px-3 text-xs font-medium text-[#8F9AA9] hover:text-[#F87171]"
                  >
                    <BellOff className="h-3.5 w-3.5" />
                    <span>Matikan</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 2. Sound Switch */}
          <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0A0D12] px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              {soundOn ? (
                <Volume2 className="h-4 w-4 text-[#D4A853]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#64748B]" />
              )}
              <div>
                <div className="text-xs font-medium text-[#F8FAFC]">
                  Suara Notifikasi Dalam Aplikasi
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Melodi berbeda khusus sinyal baru vs update SL+
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={soundOn}
              onClick={toggleSound}
              className={`relative h-6 w-11 rounded-full transition-colors ${
                soundOn ? "bg-[#D4A853]" : "bg-[#232B38]"
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-[#090B0E] transition-transform ${
                  soundOn ? "translate-x-5.5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          {/* 3. Interactive Sound & Pill Test Buttons */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0A0D12] p-3.5">
            <div className="mb-2.5 text-[11px] font-medium text-[#94A3B8]">
              Uji Suara & Tampilan Sebelum Trading
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="test-sound-signal-btn"
                onClick={() => playAurumAlert("SIGNAL", true)}
                className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-3 text-xs font-medium text-[#34D399] transition-colors hover:bg-[#10B981]/20"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Tes Suara Sinyal</span>
              </button>
              <button
                type="button"
                data-testid="test-sound-slplus-btn"
                onClick={() => playAurumAlert("SL_PLUS", true)}
                className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#D4A853]/30 bg-[#D4A853]/10 px-3 text-xs font-medium text-[#F5D08A] transition-colors hover:bg-[#D4A853]/20"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Tes Suara SL+</span>
              </button>
            </div>
            <button
              type="button"
              data-testid="test-pill-btn"
              onClick={handleTestPillPreview}
              className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#141923] px-3 text-xs font-medium text-[#E6EAF0] transition-colors hover:border-[#D4A853]/45 hover:text-[#F5D08A]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#D4A853]" />
              <span>Tes Tampilan Notif</span>
            </button>
          </div>

          {statusNote && (
            <div className="rounded-xl border border-[#D4A853]/25 bg-[#D4A853]/[0.07] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#F5D08A]">
              {statusNote}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
