"use client";

const SOUND_PREF_KEY = "aurum_sound_enabled";
let audioCtx: AudioContext | null = null;

export function getSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const raw = localStorage.getItem(SOUND_PREF_KEY);
  return raw === null ? true : raw === "1";
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SOUND_PREF_KEY, enabled ? "1" : "0");
}

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Plays a warm, resonant fintech-grade bell note using fundamental + soft overtone
 * through a warm low-pass filter so it sounds smooth and luxurious (never harsh beep).
 */
function playHarmonicNote(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  overtoneRatio = 2.0
) {
  const now = ctx.currentTime + startOffset;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(Math.min(4200, freq * 4.2), now);
  filter.Q.setValueAtTime(0.8, now);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(peakGain, now + 0.025);
  master.gain.exponentialRampToValueAtTime(peakGain * 0.45, now + duration * 0.35);
  master.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  // Warm fundamental sine
  const osc1 = ctx.createOscillator();
  osc1.type = "sine";
  osc1.frequency.setValueAtTime(freq, now);

  // Subtle harmonic shimmer (soft triangle at low level)
  const osc2 = ctx.createOscillator();
  const g2 = ctx.createGain();
  osc2.type = "triangle";
  osc2.frequency.setValueAtTime(freq * overtoneRatio, now);
  g2.gain.setValueAtTime(0.16, now);

  osc1.connect(filter);
  osc2.connect(g2);
  g2.connect(filter);
  filter.connect(master);
  master.connect(ctx.destination);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + duration + 0.05);
  osc2.stop(now + duration + 0.05);
}

/**
 * Distinct premium audio profiles:
 * - SIGNAL (~2.25s): Rich ascending 4-note golden major chord arpeggio (D5 -> F#5 -> A5 -> D6)
 *   with resonant tail so new entry signals are unmistakably recognized by ear.
 * - SL_PLUS / BE_PLUS (~1.55s): Calm, softer 2-note crystalline bell interval (G5 -> B5)
 *   distinctly different from a new signal.
 * - HIT (~1.75s): Resolving warm 3-note chime (C5 -> E5 -> C6) for TP/SL+/outcome hits.
 */
export function playAurumAlert(
  kind: "SIGNAL" | "SL_PLUS" | "BE_PLUS" | "HIT",
  force = false
) {
  if (!force && !getSoundEnabled()) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;

    if (kind === "SIGNAL") {
      // ~2.25s resonant ascending golden motif (D major 9 shimmer)
      playHarmonicNote(ctx, 587.33, 0.0, 0.95, 0.11, 2.0); // D5
      playHarmonicNote(ctx, 739.99, 0.18, 1.05, 0.11, 2.0); // F#5
      playHarmonicNote(ctx, 880.0, 0.36, 1.25, 0.12, 2.0); // A5
      playHarmonicNote(ctx, 1174.66, 0.56, 1.65, 0.13, 1.5); // D6 long warm shimmer
      // Soft underlying harmonic pad note for richness
      playHarmonicNote(ctx, 293.66, 0.02, 1.85, 0.045, 2.0); // D4 warmth
    } else if (kind === "SL_PLUS" || kind === "BE_PLUS") {
      // ~1.55s calm 2-note crystalline bell update (clearly different from SIGNAL!)
      playHarmonicNote(ctx, 783.99, 0.0, 0.85, 0.09, 2.0); // G5
      playHarmonicNote(ctx, 987.77, 0.24, 1.28, 0.095, 2.0); // B5
    } else {
      // ~1.75s warm resolving chime for TP / trade hit
      playHarmonicNote(ctx, 523.25, 0.0, 0.85, 0.09, 2.0); // C5
      playHarmonicNote(ctx, 659.25, 0.18, 0.95, 0.095, 2.0); // E5
      playHarmonicNote(ctx, 1046.5, 0.38, 1.35, 0.11, 1.5); // C6
    }
  } catch {
    // Ignore autoplay restriction before first user gesture
  }
}
