/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert";
import { pillTextColor } from "./color.ts";

Deno.test("pillTextColor returns light text on dark bg", () => {
  assertEquals(pillTextColor("#BD5240"), "#fff");
  assertEquals(pillTextColor("#000000"), "#fff");
});

Deno.test("pillTextColor returns dark text on light bg", () => {
  assertEquals(pillTextColor("#C79A44"), "#1a1a1a");
  assertEquals(pillTextColor("#ffffff"), "#1a1a1a");
});

Deno.test("pillTextColor handles hex without hash and mixed case", () => {
  assertEquals(pillTextColor("BD5240"), "#fff");
  assertEquals(pillTextColor("c79a44"), "#1a1a1a");
  assertEquals(pillTextColor("#c79a44"), "#1a1a1a");
});
