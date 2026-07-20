import { useMemo, useState } from "react";
import { filterSegments } from "./filter.ts";
import type { Project, SegmentRow } from "./types.ts";

export function useSegmentFilters(segments: SegmentRow[], projects: Project[]) {
  const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
  const [filterTags, setFilterTags] = useState<Set<string>>(new Set());
  const [filterProjectTags, setFilterProjectTags] = useState<Set<string>>(
    new Set(),
  );

  const projectTagsById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.tags])),
    [projects],
  );

  const availableProjectTags = useMemo(
    () => [...new Set(projects.flatMap((p) => p.tags))].sort(),
    [projects],
  );

  const availableSegmentTags = useMemo(() => {
    const set = new Set<string>();
    for (const e of segments) {
      for (const t of e.tags) set.add(t);
    }
    return [...set].sort();
  }, [segments]);

  const filtered = useMemo(
    () =>
      filterSegments(segments, projectTagsById, {
        projects: filterProjects,
        tags: filterTags,
        projectTags: filterProjectTags,
      }),
    [segments, projectTagsById, filterProjects, filterTags, filterProjectTags],
  );

  const anyActive =
    filterProjects.size > 0 ||
    filterTags.size > 0 ||
    filterProjectTags.size > 0;

  return {
    filterProjects,
    setFilterProjects,
    filterTags,
    setFilterTags,
    filterProjectTags,
    setFilterProjectTags,
    availableProjectTags,
    availableSegmentTags,
    filtered,
    anyActive,
  };
}
