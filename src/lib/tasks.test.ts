/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert";
import { findTaskByName } from "./tasks.ts";
import type { Task } from "./types.ts";

function task(id: number, projectId: number, name: string): Task {
  return { id, project_id: projectId, name, created_at: 0 };
}

Deno.test("findTaskByName matches case-insensitively", () => {
  const tasks = [task(1, 1, "Homepage hero"), task(2, 1, "Pricing page")];
  assertEquals(findTaskByName(tasks, "homepage HERO")?.id, 1);
});

Deno.test("findTaskByName trims whitespace before matching", () => {
  const tasks = [task(1, 1, "Login flow")];
  assertEquals(findTaskByName(tasks, "  Login flow  ")?.id, 1);
});

Deno.test("findTaskByName returns null when nothing matches", () => {
  const tasks = [task(1, 1, "Login flow")];
  assertEquals(findTaskByName(tasks, "Nothing here"), null);
});

Deno.test("findTaskByName returns null for blank input", () => {
  const tasks = [task(1, 1, "Login flow")];
  assertEquals(findTaskByName(tasks, "   "), null);
});
