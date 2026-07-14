/// <reference lib="deno.ns" />
import { assert, assertEquals } from "jsr:@std/assert";
import { fmtDuration, minsToLabel, todayBounds, weekBounds, toLocalHHMM, fromLocalHHMM } from "./time.ts";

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
