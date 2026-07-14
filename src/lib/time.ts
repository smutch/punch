const DAY = 86400;

export function fmtDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function minsToLabel(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${rem}m`;
}

function atLocalMidnight(d: Date): number {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  return Math.floor(x.getTime() / 1000);
}

export function todayBounds(date: Date): { start: number; end: number } {
  const start = atLocalMidnight(date);
  return { start, end: start + DAY };
}

export function weekBounds(date: Date): { start: number; end: number } {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const dow = midnight.getDay();
  const offset = dow === 0 ? 6 : dow - 1;
  const monday = new Date(midnight);
  monday.setDate(midnight.getDate() - offset);
  const start = Math.floor(monday.getTime() / 1000);
  return { start, end: start + 7 * DAY };
}

export function toLocalHHMM(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalHHMM(hhmm: string, baselineDate: Date): number {
  const [h, m] = hhmm.split(":").map((x) => Number(x));
  const d = new Date(
    baselineDate.getFullYear(),
    baselineDate.getMonth(),
    baselineDate.getDate(),
    h,
    m,
    0,
    0,
  );
  return Math.floor(d.getTime() / 1000);
}
