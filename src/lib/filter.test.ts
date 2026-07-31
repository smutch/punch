/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert";
import { filterSegments, pageCount, paginate } from "./filter.ts";
import type { SegmentRow } from "./types.ts";

function seg(id: number, projectId: number, tags: string[]): SegmentRow {
  return {
    id,
    project_id: projectId,
    task_id: null,
    start_timestamp: 0,
    end_timestamp: 3600,
    project_name: `P${projectId}`,
    project_color: "#000",
    task_name: null,
    tags,
  };
}

const noFilters = {
  projects: new Set<number>(),
  tags: new Set<string>(),
  projectTags: new Set<string>(),
};

Deno.test("filterSegments returns all segments when no filters are set", () => {
  const rows = [seg(1, 1, []), seg(2, 2, [])];
  assertEquals(filterSegments(rows, new Map(), noFilters), rows);
});

Deno.test("filterSegments narrows by project id", () => {
  const rows = [seg(1, 1, []), seg(2, 2, [])];
  const result = filterSegments(rows, new Map(), {
    ...noFilters,
    projects: new Set([2]),
  });
  assertEquals(
    result.map((r) => r.id),
    [2],
  );
});

Deno.test("filterSegments narrows by segment tag", () => {
  const rows = [seg(1, 1, ["billable"]), seg(2, 1, ["research"])];
  const result = filterSegments(rows, new Map(), {
    ...noFilters,
    tags: new Set(["research"]),
  });
  assertEquals(
    result.map((r) => r.id),
    [2],
  );
});

Deno.test("filterSegments narrows by project tag via the projectTagsById map", () => {
  const rows = [seg(1, 1, []), seg(2, 2, [])];
  const byId = new Map([
    [1, ["client-a"]],
    [2, ["client-b"]],
  ]);
  const result = filterSegments(rows, byId, {
    ...noFilters,
    projectTags: new Set(["client-b"]),
  });
  assertEquals(
    result.map((r) => r.id),
    [2],
  );
});

Deno.test("filterSegments combines project, tag, and project-tag filters with AND", () => {
  const rows = [
    seg(1, 1, ["billable"]),
    seg(2, 1, ["research"]),
    seg(3, 2, ["billable"]),
  ];
  const byId = new Map([
    [1, ["client-a"]],
    [2, ["client-b"]],
  ]);
  const result = filterSegments(rows, byId, {
    projects: new Set([1]),
    tags: new Set(["billable"]),
    projectTags: new Set(["client-a"]),
  });
  assertEquals(
    result.map((r) => r.id),
    [1],
  );
});

Deno.test("pageCount is at least 1 and rounds up", () => {
  assertEquals(pageCount(0, 50), 1);
  assertEquals(pageCount(50, 50), 1);
  assertEquals(pageCount(51, 50), 2);
  assertEquals(pageCount(100, 50), 2);
});

Deno.test("paginate slices to the page, clamping out-of-range", () => {
  const rows = [1, 2, 3, 4, 5].map((n) => seg(n, 1, []));
  assertEquals(
    paginate(rows, 1, 2).map((r) => r.id),
    [1, 2],
  );
  assertEquals(
    paginate(rows, 2, 2).map((r) => r.id),
    [3, 4],
  );
  assertEquals(
    paginate(rows, 3, 2).map((r) => r.id),
    [5],
  );
  assertEquals(
    paginate(rows, 99, 2).map((r) => r.id),
    [5],
  );
  assertEquals(
    paginate(rows, 0, 2).map((r) => r.id),
    [1, 2],
  );
});

Deno.test("paginate returns empty for empty input without clamping", () => {
  assertEquals(paginate([], 5, 10), []);
});
