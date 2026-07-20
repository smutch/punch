import type { Task } from "./types.ts";

export function findTaskByName(tasks: Task[], name: string): Task | null {
  const norm = name.trim().toLowerCase();
  if (!norm) return null;
  return tasks.find((t) => t.name.toLowerCase() === norm) ?? null;
}
