/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert";
import { findTaskByName, uniqueTasksByName } from "./tasks.ts";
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

Deno.test("uniqueTasksByName keeps first occurrence of duplicate names", () => {
  const tasks = [
    task(1, 1, "Homepage hero"),
    task(2, 1, "Homepage hero"),
    task(3, 1, "Pricing page"),
  ];
  assertEquals(
    uniqueTasksByName(tasks).map((t) => t.id),
    [1, 3],
  );
});

Deno.test("uniqueTasksByName deduplicates case-insensitively", () => {
  const tasks = [task(1, 1, "Homepage hero"), task(2, 1, "homepage HERO")];
  assertEquals(uniqueTasksByName(tasks).length, 1);
  assertEquals(uniqueTasksByName(tasks)[0].id, 1);
});

Deno.test("uniqueTasksByName trims whitespace before deduplicating", () => {
  const tasks = [task(1, 1, "Login flow"), task(2, 1, "  Login flow  ")];
  assertEquals(uniqueTasksByName(tasks).length, 1);
});
