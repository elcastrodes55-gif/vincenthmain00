/**
 * Strict WIB (Asia/Jakarta, UTC+7) Date, Time & Gold Session Countdown Utilities.
 * NEVER uses browser local timezone or raw server UTC date for daily session keys.
 */

const WIB_TZ = "Asia/Jakarta";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getWibDateString(date: Date | number | string = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const day = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getWibIsoTimestamp(date: Date | number = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  const y = wib.getUTCFullYear();
  const mo = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const da = String(wib.getUTCDate()).padStart(2, "0");
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  const ss = String(wib.getUTCSeconds()).padStart(2, "0");
  return `${y}-${mo}-${da}T${hh}:${mm}:${ss}+07:00`;
}

export function getWibHour(date: Date | number = new Date()): number {
  const d = date instanceof Date ? date : new Date(date);
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return wib.getUTCHours();
}

export function formatWibClock(
  date: Date | number | string = new Date(),
  includeSeconds = true
): string {
  const d = date instanceof Date ? date : new Date(date);
  const fmt = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12: false,
    timeZone: WIB_TZ,
  }).format(d);
  return `${fmt.replaceAll(".", ":")} WIB`;
}

export function formatWibDateTime(input: Date | number | string): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "—";
  const datePart = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    timeZone: WIB_TZ,
  }).format(d);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: WIB_TZ,
  })
    .format(d)
    .replaceAll(".", ":");
  return `${datePart}, ${timePart} WIB`;
}

export function formatWibDateLabel(yyyyMmDd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return yyyyMmDd;
  const d = new Date(`${yyyyMmDd}T12:00:00+07:00`);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: WIB_TZ,
  }).format(d);
}

export function msUntilNextWibMidnight(now: Date | number = new Date()): number {
  const ms = now instanceof Date ? now.getTime() : now;
  const wibMs = ms + WIB_OFFSET_MS;
  const dayMs = 24 * 60 * 60 * 1000;
  const elapsedToday = ((wibMs % dayMs) + dayMs) % dayMs;
  return Math.max(1000, dayMs - elapsedToday);
}

export function formatCountdownToWibReset(now: Date | number = new Date()): string {
  const remSec = Math.floor(msUntilNextWibMidnight(now) / 1000);
  const hrs = Math.floor(remSec / 3600);
  const mins = Math.floor((remSec % 3600) / 60);
  const secs = remSec % 60;
  if (hrs > 0) return `${hrs} jam ${String(mins).padStart(2, "0")} mnt`;
  return `${mins} mnt ${String(secs).padStart(2, "0")} dtk`;
}

export interface WibSessionSchedule {
  currentName: string;
  intensity: "SEPI" | "MULAI_RAMAI" | "OPTIMAL";
  intensityLabel: string;
  currentNote: string;
  nextSessionName: string;
  nextOpenWibLabel: string;
  countdownText: string;
  headline: string;
  peakHoursText: string;
}

/**
 * Computes human-friendly WIB Gold market session schedule & countdown.
 * WIB (UTC+7):
 * - 04:00 – 08:00 WIB: Rollover Harian (Sepi, spread rawan melebar)
 * - 08:00 – 14:00 WIB: Sesi Asia (Sepi – moderat, pembentukan range)
 * - 14:00 – 20:00 WIB: Sesi London (Mulai ramai, momentum aktif)
 * - 20:00 – 00:00 WIB: Overlap London–NY (Paling optimal / likuiditas puncak)
 * - 00:00 – 04:00 WIB: Sesi New York Akhir (Mulai melambat)
 */
export function getWibSessionSchedule(now: Date | number = new Date()): WibSessionSchedule {
  const ms = now instanceof Date ? now.getTime() : now;
  const wib = new Date(ms + WIB_OFFSET_MS);
  const totalMins = wib.getUTCHours() * 60 + wib.getUTCMinutes();

  const formatDelta = (deltaMins: number) => {
    const safe = Math.max(1, deltaMins);
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    if (h > 0 && m > 0) return `${h} jam ${m} menit`;
    if (h > 0) return `${h} jam`;
    return `${m} menit`;
  };

  // Determine current block & next milestone
  let currentName = "Sesi Asia";
  let intensity: WibSessionSchedule["intensity"] = "SEPI";
  let intensityLabel = "Tenang / Range";
  let currentNote = "Pergerakan emas cenderung tenang membentuk area awal hari.";
  let nextSessionName = "Sesi London";
  let nextTargetMins = 14 * 60; // 14:00 WIB
  let nextOpenWibLabel = "14:00 WIB";

  if (totalMins >= 4 * 60 && totalMins < 8 * 60) {
    currentName = "Jam Rollover";
    intensity = "SEPI";
    intensityLabel = "Sepi · Rawan Spread";
    currentNote = "Likuiditas tipis saat pergantian hari broker — tunggu sesi Asia/London.";
    nextSessionName = "Sesi Asia";
    nextTargetMins = 8 * 60;
    nextOpenWibLabel = "08:00 WIB";
  } else if (totalMins >= 8 * 60 && totalMins < 14 * 60) {
    currentName = "Sesi Asia";
    intensity = "SEPI";
    intensityLabel = "Tenang";
    currentNote = "Pasar mulai aktif pelan, peluang terbaik biasanya setelah London buka.";
    nextSessionName = "Sesi London";
    nextTargetMins = 14 * 60;
    nextOpenWibLabel = "14:00 WIB";
  } else if (totalMins >= 14 * 60 && totalMins < 20 * 60) {
    currentName = "Sesi London";
    intensity = "MULAI_RAMAI";
    intensityLabel = "Mulai Ramai";
    currentNote = "Likuiditas Eropa aktif — tren emas mulai terlihat jelas.";
    nextSessionName = "Overlap London–NY";
    nextTargetMins = 20 * 60;
    nextOpenWibLabel = "20:00 WIB";
  } else if (totalMins >= 20 * 60) {
    currentName = "Overlap London–NY";
    intensity = "OPTIMAL";
    intensityLabel = "Paling Optimal";
    currentNote = "Jam puncak likuiditas emas dunia — pergerakan cepat dan tegas.";
    nextSessionName = "Sesi NY Akhir";
    nextTargetMins = 24 * 60;
    nextOpenWibLabel = "00:00 WIB";
  } else {
    // 00:00 – 04:00 WIB
    currentName = "Sesi New York";
    intensity = "MULAI_RAMAI";
    intensityLabel = "Aktif Menurun";
    currentNote = "Volatilitas mulai melambat mendekati jam rollover pagi.";
    nextSessionName = "Jam Rollover";
    nextTargetMins = 4 * 60;
    nextOpenWibLabel = "04:00 WIB";
  }

  const deltaMins = nextTargetMins - totalMins;
  const countdownText = formatDelta(deltaMins);

  return {
    currentName,
    intensity,
    intensityLabel,
    currentNote,
    nextSessionName,
    nextOpenWibLabel,
    countdownText,
    headline: `${nextSessionName} buka dalam ${countdownText} (${nextOpenWibLabel})`,
    peakHoursText: "Jam paling ramai: 19:00–23:00 WIB",
  };
}
