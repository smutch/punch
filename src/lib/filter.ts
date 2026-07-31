import type { SegmentRow } from "./types.ts";

/** Number of pages for `rows` at the given page `size`. At least 1. */
export function pageCount(rows: number, size: number): number {
  return Math.max(1, Math.ceil(rows / size));
}

/** Slice `rows` to page `page` (1-indexed), clamped to the last page. */
export function paginate<T>(rows: T[], page: number, size: number): T[] {
  if (rows.length === 0) return rows;
  const last = pageCount(rows.length, size);
  const p = Math.min(Math.max(page, 1), last);
  return rows.slice((p - 1) * size, p * size);
}

export type SegmentFilterSet = {
  projects: Set<number>;
  tags: Set<string>;
  projectTags: Set<string>;
};

export function filterSegments(
  segments: SegmentRow[],
  projectTagsById: Map<number, string[]>,
  filters: SegmentFilterSet,
): SegmentRow[] {
  return segments.filter(
    (e) =>
      (filters.projects.size === 0 || filters.projects.has(e.project_id)) &&
      (filters.tags.size === 0 || e.tags.some((t) => filters.tags.has(t))) &&
      (filters.projectTags.size === 0 ||
        (projectTagsById.get(e.project_id) ?? []).some((t) =>
          filters.projectTags.has(t),
        )),
  );
}
