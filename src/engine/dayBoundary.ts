import { DAY_RESET_HOUR } from './constants';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Returns the effective day key (YYYY-MM-DD) shifted back one day when
 * local hour < resetHour (default 04:00 AM), preventing midnight binge loopholes.
 */
export function getEffectiveDayKey(
  nowWallMs: number,
  resetHour: number = DAY_RESET_HOUR
): string {
  const d = new Date(nowWallMs);
  if (d.getHours() < resetHour) {
    d.setDate(d.getDate() - 1);
  }
  return formatLocalDateKey(d);
}

/**
 * Returns epoch ms of the start of the current effective day boundary.
 */
export function getEffectiveDayStartMs(
  nowWallMs: number,
  resetHour: number = DAY_RESET_HOUR
): number {
  const d = new Date(nowWallMs);
  if (d.getHours() < resetHour) {
    d.setDate(d.getDate() - 1);
  }
  d.setHours(resetHour, 0, 0, 0);
  return d.getTime();
}

/**
 * Returns epoch ms of the upcoming daily reset boundary.
 */
export function getNextDayResetMs(
  nowWallMs: number,
  resetHour: number = DAY_RESET_HOUR
): number {
  const d = new Date(nowWallMs);
  if (d.getHours() >= resetHour) {
    d.setDate(d.getDate() + 1);
  }
  d.setHours(resetHour, 0, 0, 0);
  return d.getTime();
}

export function formatDurationShort(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}
