import type { SegmentRow } from "./types.ts";

export const DAY = 86400;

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
  const dow = date.getDay();
  const offset = dow === 0 ? 6 : dow - 1;
  const monday = new Date(date);
  monday.setDate(monday.getDate() - offset);
  const start = atLocalMidnight(monday);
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

export function monthBounds(date: Date): { start: number; end: number } {
  const start = Math.floor(
    new Date(date.getFullYear(), date.getMonth(), 1).getTime() / 1000,
  );
  const end = Math.floor(
    new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime() / 1000,
  );
  return { start, end };
}

export function toLocalDateInput(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromLocalDateInput(value: string): number {
  const [y, m, d] = value.split("-").map((x) => Number(x));
  return Math.floor(new Date(y, m - 1, d, 0, 0, 0, 0).getTime() / 1000);
}

export function aggregateByProject(segments: SegmentRow[]): Array<{
  projectId: number;
  projectName: string;
  color: string;
  mins: number;
}> {
  const map = new Map<
    number,
    { projectId: number; projectName: string; color: string; mins: number }
  >();
  for (const s of segments) {
    const mins = Math.max(0, (s.end_timestamp - s.start_timestamp) / 60);
    const cur = map.get(s.project_id);
    if (cur) cur.mins += mins;
    else
      map.set(s.project_id, {
        projectId: s.project_id,
        projectName: s.project_name,
        color: s.project_color,
        mins,
      });
  }
  return [...map.values()].sort((a, b) => b.mins - a.mins);
}

export function totalMins(segments: SegmentRow[]): number {
  return segments.reduce(
    (sum, s) => sum + (s.end_timestamp - s.start_timestamp) / 60,
    0,
  );
}

export function aggregateByTag(
  segments: SegmentRow[],
): Array<{ tag: string; mins: number }> {
  const map = new Map<string, number>();
  for (const s of segments) {
    const mins = Math.max(0, (s.end_timestamp - s.start_timestamp) / 60);
    for (const t of s.tags) map.set(t, (map.get(t) ?? 0) + mins);
  }
  return [...map.entries()]
    .map(([tag, mins]) => ({ tag, mins }))
    .sort((a, b) => b.mins - a.mins);
}
