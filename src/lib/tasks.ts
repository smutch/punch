import type { Task } from "./types.ts";

export function findTaskByName(tasks: Task[], name: string): Task | null {
  const norm = name.trim().toLowerCase();
  if (!norm) return null;
  return tasks.find((t) => t.name.toLowerCase() === norm) ?? null;
}

export function uniqueTasksByName(tasks: Task[]): Task[] {
  const seen = new Set<string>();
  return tasks.filter((t) => {
    const norm = t.name.trim().toLowerCase();
    if (seen.has(norm)) return false;
    seen.add(norm);
    return true;
  });
}
