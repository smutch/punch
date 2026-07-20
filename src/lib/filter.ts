import type { SegmentRow } from "./types.ts";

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
