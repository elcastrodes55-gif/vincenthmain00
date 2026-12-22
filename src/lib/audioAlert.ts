"use client";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, startOffset: number, duration: number, gainPeak = 0.08) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Synthesizes clean, non-intrusive institutional notification chimes via Web Audio API */
export function playAurumAlert(kind: "SIGNAL" | "SL_PLUS" | "HIT") {
  try {
    if (kind === "SIGNAL") {
      playTone(587.33, 0, 0.16, 0.07); // D5
      playTone(880.0, 0.14, 0.24, 0.08); // A5
    } else if (kind === "SL_PLUS") {
      playTone(523.25, 0, 0.12, 0.06); // C5
      playTone(659.25, 0.11, 0.12, 0.07); // E5
      playTone(783.99, 0.22, 0.24, 0.08); // G5
    } else {
      playTone(783.99, 0, 0.14, 0.08); // G5
      playTone(1046.5, 0.13, 0.28, 0.09); // C6
    }
  } catch {
    // Ignore autoplay restriction errors before user gesture
  }
}
