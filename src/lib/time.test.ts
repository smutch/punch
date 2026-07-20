/// <reference lib="deno.ns" />
import { assert, assertEquals } from "jsr:@std/assert";
import {
  aggregateByProject,
  aggregateByTag,
  fmtDuration,
  fromLocalDateInput,
  fromLocalHHMM,
  minsToLabel,
  monthBounds,
  todayBounds,
  toLocalDateInput,
  toLocalHHMM,
  totalMins,
  weekBounds,
} from "./time.ts";
import type { SegmentRow } from "./types.ts";

Deno.test("fmtDuration pads and rolls hours past 24", () => {
  assertEquals(fmtDuration(0), "00:00:00");
  assertEquals(fmtDuration(5), "00:00:05");
  assertEquals(fmtDuration(65), "00:01:05");
  assertEquals(fmtDuration(3661), "01:01:01");
  assertEquals(fmtDuration(90000), "25:00:00");
});

Deno.test("minsToLabel formats", () => {
  assertEquals(minsToLabel(0), "0m");
  assertEquals(minsToLabel(5), "5m");
  assertEquals(minsToLabel(60), "1h 0m");
  assertEquals(minsToLabel(90), "1h 30m");
});

Deno.test("todayBounds returns exactly 24h apart and starts at local midnight", () => {
  const now = new Date(2026, 6, 14, 13, 30);
  const { start, end } = todayBounds(now);
  assertEquals(end - start, 86400);
  const s = new Date(start * 1000);
  assertEquals(s.getHours(), 0);
  assertEquals(s.getMinutes(), 0);
  assertEquals(s.getSeconds(), 0);
  assertEquals(s.getDate(), now.getDate());
  assert(start <= Math.floor(now.getTime() / 1000));
  assert(end > Math.floor(now.getTime() / 1000));
});

Deno.test("weekBounds is 7 days and starts Monday", () => {
  const wed = new Date(2026, 6, 15, 9, 0);
  const { start, end } = weekBounds(wed);
  assertEquals(end - start, 7 * 86400);
  const dow = new Date(start * 1000).getDay();
  assertEquals(dow, 1);
});

Deno.test("toLocalHHMM and fromLocalHHMM round-trip", () => {
  const d = new Date(2026, 6, 14, 0, 0);
  const sec = fromLocalHHMM("09:05", d);
  assertEquals(toLocalHHMM(sec), "09:05");
});

Deno.test("fromLocalHHMM rolls minute parsing", () => {
  const d = new Date(2026, 6, 14, 0, 0);
  assertEquals(fromLocalHHMM("00:00", d), todayBounds(d).start);
});

function seg(
  id: number,
  projectId: number,
  projectName: string,
  color: string,
  start: number,
  end: number,
  tags: string[],
): SegmentRow {
  return {
    id,
    project_id: projectId,
    task_id: null,
    start_timestamp: start,
    end_timestamp: end,
    project_name: projectName,
    project_color: color,
    task_name: null,
    tags,
  };
}

Deno.test("monthBounds spans first-of-month to first-of-next-month", () => {
  const { start, end } = monthBounds(new Date(2026, 6, 16, 9, 30));
  assertEquals(start, Math.floor(new Date(2026, 6, 1).getTime() / 1000));
  assertEquals(end, Math.floor(new Date(2026, 7, 1).getTime() / 1000));
  // July 2026 has 31 days.
  assertEquals(end - start, 31 * 86400);
});

Deno.test("monthBounds rolls December into next January", () => {
  const { start, end } = monthBounds(new Date(2026, 11, 5));
  assertEquals(start, Math.floor(new Date(2026, 11, 1).getTime() / 1000));
  assertEquals(end, Math.floor(new Date(2027, 0, 1).getTime() / 1000));
});

Deno.test("toLocalDateInput and fromLocalDateInput round-trip", () => {
  const s = fromLocalDateInput("2026-07-16");
  assertEquals(toLocalDateInput(s), "2026-07-16");
  assertEquals(s, Math.floor(new Date(2026, 6, 16).getTime() / 1000));
});

Deno.test("aggregateByProject sums per project and sorts desc", () => {
  const rows = [
    seg(1, 10, "A", "#aaa", 0, 3600, []),
    seg(2, 11, "B", "#bbb", 0, 3600, []),
    seg(3, 10, "A", "#aaa", 0, 1800, []),
  ];
  const agg = aggregateByProject(rows);
  assertEquals(agg.length, 2);
  assertEquals(agg[0].projectId, 10);
  assertEquals(agg[0].mins, 90);
  assertEquals(agg[0].projectName, "A");
  assertEquals(agg[0].color, "#aaa");
  assertEquals(agg[1].projectId, 11);
  assertEquals(agg[1].mins, 60);
});

Deno.test("aggregateByTag attributes duration to every tag on a segment", () => {
  const rows = [seg(1, 1, "P", "#000", 0, 1200, ["a", "b"])];
  assertEquals(aggregateByTag(rows), [
    { tag: "a", mins: 20 },
    { tag: "b", mins: 20 },
  ]);
});

Deno.test("aggregateByTag ignores segments with no tags", () => {
  const rows = [seg(1, 1, "P", "#000", 0, 3600, [])];
  assertEquals(aggregateByTag(rows), []);
});

Deno.test("aggregateByProject clamps negative duration to zero via Math.max", () => {
  const rows = [seg(1, 1, "P", "#000", 100, 40, [])];
  assertEquals(aggregateByProject(rows), [
    { projectId: 1, projectName: "P", color: "#000", mins: 0 },
  ]);
});

Deno.test("aggregateByTag clamps negative duration to zero via Math.max", () => {
  const rows = [seg(1, 1, "P", "#000", 100, 40, ["a"])];
  assertEquals(aggregateByTag(rows), [{ tag: "a", mins: 0 }]);
});

Deno.test("totalMins sums durations across segments", () => {
  const rows = [
    seg(1, 1, "A", "#aaa", 0, 3600, []),
    seg(2, 2, "B", "#bbb", 0, 1800, []),
  ];
  assertEquals(totalMins(rows), 90);
});

Deno.test("totalMins returns 0 for an empty list", () => {
  assertEquals(totalMins([]), 0);
});
