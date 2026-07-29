/// <reference lib="deno.ns" />
import { assert, assertFalse } from "jsr:@std/assert";
import { shouldRemind } from "./reminders.ts";

const NOW = 1_700_000_000_000;
const base = {
  remindersEnabled: true,
  permissionGranted: true,
  hasOpenSegment: false,
  idleSince: NOW - 11 * 60_000,
  reminderShown: false,
  now: NOW,
  thresholdMs: 10 * 60_000,
};

Deno.test("shouldRemind fires after threshold idle", () => {
  assert(shouldRemind(base));
});

Deno.test("shouldRemind blocked when disabled", () => {
  assertFalse(shouldRemind({ ...base, remindersEnabled: false }));
});

Deno.test("shouldRemind blocked without permission", () => {
  assertFalse(shouldRemind({ ...base, permissionGranted: false }));
});

Deno.test("shouldRemind blocked with an open segment", () => {
  assertFalse(shouldRemind({ ...base, hasOpenSegment: true }));
});

Deno.test("shouldRemind blocked when not idle (idleSince null)", () => {
  assertFalse(shouldRemind({ ...base, idleSince: null }));
});

Deno.test("shouldRemind blocked before threshold", () => {
  assertFalse(shouldRemind({ ...base, idleSince: NOW - 5 * 60_000 }));
});

Deno.test("shouldRemind blocked when already shown", () => {
  assertFalse(shouldRemind({ ...base, reminderShown: true }));
});
