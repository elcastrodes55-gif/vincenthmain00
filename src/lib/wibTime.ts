/**
 * Strict WIB (Asia/Jakarta, UTC+7) Date & Time Utilities.
 * NEVER uses browser local timezone or raw server UTC date for daily session keys.
 */

const WIB_TZ = "Asia/Jakarta";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Returns strictly WIB calendar date string: "YYYY-MM-DD" */
export function getWibDateString(date: Date | number | string = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const day = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Returns ISO-8601 timestamp string explicitly tagged with +07:00 WIB offset */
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

/** Returns WIB hour (0..23) */
export function getWibHour(date: Date | number = new Date()): number {
  const d = date instanceof Date ? date : new Date(date);
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  return wib.getUTCHours();
}

/** Formats live clock e.g. "17:42:08 WIB" */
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

/** Formats readable WIB date & time e.g. "22 Des, 17:42 WIB" */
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

/** Formats "YYYY-MM-DD" WIB date key into friendly Indonesian label e.g. "Selasa, 22 Des 2026" */
export function formatWibDateLabel(yyyyMmDd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return yyyyMmDd;
  // Parse at 12:00 WIB so timezone math never shifts day
  const d = new Date(`${yyyyMmDd}T12:00:00+07:00`);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: WIB_TZ,
  }).format(d);
}

/** Exact milliseconds remaining until next 00:00:00 WIB */
export function msUntilNextWibMidnight(now: Date | number = new Date()): number {
  const ms = now instanceof Date ? now.getTime() : now;
  const wibMs = ms + WIB_OFFSET_MS;
  const dayMs = 24 * 60 * 60 * 1000;
  const elapsedToday = ((wibMs % dayMs) + dayMs) % dayMs;
  return Math.max(1000, dayMs - elapsedToday);
}

/** Formats countdown to next 00:00 WIB e.g. "06 jam 17 mnt" */
export function formatCountdownToWibReset(now: Date | number = new Date()): string {
  const remSec = Math.floor(msUntilNextWibMidnight(now) / 1000);
  const hrs = Math.floor(remSec / 3600);
  const mins = Math.floor((remSec % 3600) / 60);
  const secs = remSec % 60;
  if (hrs > 0) return `${hrs} jam ${String(mins).padStart(2, "0")} mnt`;
  return `${mins} mnt ${String(secs).padStart(2, "0")} dtk`;
}
