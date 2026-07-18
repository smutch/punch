# Code Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the production seed-data bug and remove the duplicated filter/task-resolution/duration-math logic identified in the 2026-07-17 code review.

**Architecture:** Extract the duplicated logic into small pure helpers (tested with `deno test`) plus one thin React hook that wraps them. Existing components become callers of those helpers instead of each re-implementing the same predicate/lookup logic. No new dependencies, no new components, no change to any component's external prop contract except where a task explicitly says so.

**Tech Stack:** React 19 + TypeScript (frontend), Rust + Tauri v2 + `tauri-plugin-sql` (backend), Deno test runner for pure-helper tests (`deno test src/`), `npm run build` (tsc + vite) for full frontend typecheck.

## Global Constraints

- TypeScript strict mode with `noUnusedLocals`/`noUnusedParameters` — every task that removes a code path must also remove now-unused imports/locals, or `npm run build` fails.
- Tabs for indentation, double-quoted strings — match the surrounding file (Biome config in `biome.json`, not currently wired into a script, but existing files are consistent).
- Pure logic gets a Deno test in a matching `src/lib/*.test.ts` file (`*.test.ts` files are excluded from `tsc`, run via `deno test src/`). There is no React component/hook test runner installed in this repo (no `@testing-library/react` or similar) — do not add one. Keep hook logic thin (state + `useMemo` wiring only) and delegate the actual logic to a plain exported function that a test can call directly.
- Do **not** modify `HistorySidebar.tsx` or `HistorySidebar.css`, and do not change their prop contract. This is an approved design decision recorded in `.pi/specs/2026-07-17-per-view-sidebars-design.md`; `History.tsx` continues to pass it the same props it does today.
- After every task: run `npm run build` (must succeed) and, for tasks touching `src/lib/*.ts`, `deno test src/` (all tests must pass).
- Out of scope (explicitly not part of this plan): unifying `ActiveCard.tsx`'s task-autocomplete keyboard handling with `TagCombobox.tsx`'s combobox. Only two instances exist today; per YAGNI this is deferred until a third combobox shows up.

---

### Task 1: Stop shipping fake seed data in production builds

**Files:**
- Modify: `src-tauri/src/lib.rs:6-24`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed by later tasks (fully independent — safe to do first or in parallel with everything else).

**Problem:** `0001_test_data.sql` (fake projects/tasks/segments) is registered as migration version 2 in the permanent migration list, so it runs unconditionally for every install, including release builds. Every real user gets fabricated demo data seeded into their actual database on first launch.

- [ ] **Step 1: Confirm current (buggy) behavior**

Run: `cd src-tauri && cargo check`
Expected: compiles cleanly (baseline — this is just confirming the crate builds before the change).

- [ ] **Step 2: Gate the seed-data migration behind debug builds**

Replace the whole `run()` function body in `src-tauri/src/lib.rs`:

```rust
use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut migrations = vec![Migration {
        version: 1,
        description: "create_initial_tables",
        sql: include_str!("../sql/0000_init.sql"),
        kind: MigrationKind::Up,
    }];

    if cfg!(debug_assertions) {
        migrations.push(Migration {
            version: 2,
            description: "seed_test_data",
            sql: include_str!("../sql/0001_test_data.sql"),
            kind: MigrationKind::Up,
        });
    }

    migrations.push(Migration {
        version: 3,
        description: "project_color_and_archived",
        sql: include_str!("../sql/0002_project_color.sql"),
        kind: MigrationKind::Up,
    });

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:time-tracker.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

This keeps migration version numbers (1, 2, 3) unchanged so existing dev databases that already applied version 2 are unaffected. In a release build (`cfg!(debug_assertions) == false`), migration 2 is simply never pushed onto the list, so a fresh production database goes straight from version 1 to version 3 and never sees the seed data.

- [ ] **Step 3: Verify it compiles in both profiles**

Run: `cd src-tauri && cargo check`
Expected: compiles cleanly (debug profile — seed migration included).

Run: `cd src-tauri && cargo check --release`
Expected: compiles cleanly (release profile — seed migration excluded, but this only proves the code compiles under release cfg; `cargo check` does not prove `cfg!` picked the right branch at runtime, that's inherent to `cfg!` and acceptable here).

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "fix: don't seed fake demo data in production builds"
```

---

### Task 2: Add a `totalMins` pure helper to `time.ts`

**Files:**
- Modify: `src/lib/time.ts`
- Test: `src/lib/time.test.ts`

**Interfaces:**
- Consumes: `SegmentRow` from `./types.ts` (already imported in `time.ts`).
- Produces: `totalMins(segments: SegmentRow[]): number` — used by Task 4 (`Main.tsx`) and Task 5 (`History.tsx`) to replace their duplicated `reduce` one-liners.

- [ ] **Step 1: Write the failing tests**

Add to the bottom of `src/lib/time.test.ts` (and add `totalMins` to the existing `import { ... } from "./time.ts";` list at the top):

```ts
Deno.test("totalMins sums durations across segments", () => {
	const rows = [
		seg(1, 1, "A", "#aaa", 0, 3600, []),
		seg(2, 2, "B", "#bbb", 0, 1800, []),
	];
	assertEquals(totalMins(rows), 90);
});

Deno.test("totalMins returns 0 for an empty list", () => {
	assertEquals(totalMins([]), 0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `deno test src/lib/time.test.ts`
Expected: FAIL — `totalMins is not a function` (or a TS resolution error naming `totalMins`).

- [ ] **Step 3: Implement `totalMins`**

Add to `src/lib/time.ts`, near `aggregateByProject`/`aggregateByTag`:

```ts
export function totalMins(segments: SegmentRow[]): number {
	return segments.reduce(
		(sum, s) => sum + (s.end_timestamp - s.start_timestamp) / 60,
		0,
	);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `deno test src/lib/time.test.ts`
Expected: all tests pass (16 total, up from 14).

- [ ] **Step 5: Commit**

```bash
git add src/lib/time.ts src/lib/time.test.ts
git commit -m "feat: add totalMins helper"
```

---

### Task 3: Extract shared segment-filter predicate and hook into `src/lib/filter.ts`

**Files:**
- Create: `src/lib/filter.ts`
- Test: `src/lib/filter.test.ts`

**Interfaces:**
- Consumes: `Project`, `SegmentRow` from `./types.ts`.
- Produces:
  - `SegmentFilterSet` type: `{ projects: Set<number>; tags: Set<string>; projectTags: Set<string> }`
  - `filterSegments(segments: SegmentRow[], projectTagsById: Map<number, string[]>, filters: SegmentFilterSet): SegmentRow[]`
  - `useSegmentFilters(segments: SegmentRow[], projects: Project[]): { filterProjects: Set<number>; setFilterProjects: (s: Set<number>) => void; filterTags: Set<string>; setFilterTags: (s: Set<string>) => void; filterProjectTags: Set<string>; setFilterProjectTags: (s: Set<string>) => void; availableProjectTags: string[]; availableSegmentTags: string[]; filtered: SegmentRow[]; anyActive: boolean }`
  - Both are consumed by Task 4 (`Main.tsx`) and Task 5 (`History.tsx`).

This directly implements the escape hatch documented in `.pi/specs/2026-07-16-history-view-design.md` ("if duplication with the Today view's filters becomes awkward during implementation, extract a `src/lib/filter.ts` of shared helpers") — the duplication has bitten (identical ~35-line blocks in `Main.tsx` and `History.tsx`), so extract now.

- [ ] **Step 1: Write the failing tests for `filterSegments`**

Create `src/lib/filter.test.ts`:

```ts
/// <reference lib="deno.ns" />
import { assertEquals } from "jsr:@std/assert";
import { filterSegments } from "./filter.ts";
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
	assertEquals(result.map((r) => r.id), [2]);
});

Deno.test("filterSegments narrows by segment tag", () => {
	const rows = [seg(1, 1, ["billable"]), seg(2, 1, ["research"])];
	const result = filterSegments(rows, new Map(), {
		...noFilters,
		tags: new Set(["research"]),
	});
	assertEquals(result.map((r) => r.id), [2]);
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
	assertEquals(result.map((r) => r.id), [2]);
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
	assertEquals(result.map((r) => r.id), [1]);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `deno test src/lib/filter.test.ts`
Expected: FAIL — `./filter.ts` does not exist yet (module not found).

- [ ] **Step 3: Implement `filter.ts`**

Create `src/lib/filter.ts`:

```ts
import { useMemo, useState } from "react";
import type { Project, SegmentRow } from "./types.ts";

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

export function useSegmentFilters(segments: SegmentRow[], projects: Project[]) {
	const [filterProjects, setFilterProjects] = useState<Set<number>>(
		new Set(),
	);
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
		for (const e of segments) for (const t of e.tags) set.add(t);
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `deno test src/lib/filter.test.ts`
Expected: all 5 tests pass.

- [ ] **Step 5: Full typecheck**

Run: `npm run build`
Expected: succeeds (the hook isn't consumed by any component yet, so this only proves `filter.ts` itself typechecks against React's types).

- [ ] **Step 6: Commit**

```bash
git add src/lib/filter.ts src/lib/filter.test.ts
git commit -m "feat: extract shared segment filter predicate and useSegmentFilters hook"
```

---

### Task 4: Refactor `Main.tsx` to use `useSegmentFilters`/`totalMins`

**Files:**
- Modify: `src/components/Main.tsx`

**Interfaces:**
- Consumes: `useSegmentFilters` and `totalMins` from Tasks 2–3.
- Produces: no change to `Main`'s own external props; `FilterBar`, `LogHeader`, `ActiveCard`, `EntryList` all keep receiving exactly the props they do today.

- [ ] **Step 1: Replace the file contents**

Replace all of `src/components/Main.tsx` with:

```tsx
import { useMemo } from "react";
import { useSegmentFilters } from "../lib/filter.ts";
import { useStore } from "../lib/store.tsx";
import { totalMins } from "../lib/time.ts";
import { ActiveCard } from "./ActiveCard.tsx";
import { EntryList } from "./EntryList.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { LogHeader } from "./LogHeader.tsx";
import "./Main.css";

export function Main({
	draftProjectId,
	setDraftProjectId,
}: {
	draftProjectId: number | null;
	setDraftProjectId: (id: number | null) => void;
}) {
	const { activeProjects, archivedProjects, todaySegments, openSegment } =
		useStore();
	const allProjects = useMemo(
		() => [...activeProjects, ...archivedProjects],
		[activeProjects, archivedProjects],
	);
	const {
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
	} = useSegmentFilters(todaySegments, allProjects);

	return (
		<div>
			<ActiveCard
				draftProjectId={openSegment ? openSegment.project_id : draftProjectId}
				setDraftProjectId={setDraftProjectId}
			/>
			<LogHeader totalMins={totalMins(filtered)} filtered={anyActive} />
			<FilterBar
				filterProjects={filterProjects}
				setFilterProjects={setFilterProjects}
				filterTags={filterTags}
				setFilterTags={setFilterTags}
				availableTags={availableSegmentTags}
				filterProjectTags={filterProjectTags}
				setFilterProjectTags={setFilterProjectTags}
				availableProjectTags={availableProjectTags}
			/>
			<EntryList segments={filtered} />
		</div>
	);
}
```

- [ ] **Step 2: Typecheck and build**

Run: `npm run build`
Expected: succeeds with no unused-import/unused-local errors.

- [ ] **Step 3: Manual smoke check**

Run: `npm run tauri dev`, open the app on the "Today" tab, and confirm: the log list still shows today's entries, project/segment-tag/project-tag filter chips in the sidebar-less `FilterBar` still narrow the list, and the "Today's log" total updates and shows "(filtered)" when a chip is active. Stop the dev server after checking.

- [ ] **Step 4: Commit**

```bash
git add src/components/Main.tsx
git commit -m "refactor: Main.tsx uses useSegmentFilters instead of duplicated filter logic"
```

---

### Task 5: Refactor `History.tsx` to use `useSegmentFilters`/`totalMins`

**Files:**
- Modify: `src/components/History.tsx`

**Interfaces:**
- Consumes: `useSegmentFilters` and `totalMins` from Tasks 2–3.
- Produces: no change to `HistorySidebar`'s prop contract — every prop `History.tsx` passes into `<HistorySidebar />` keeps the same name and type it has today.

- [ ] **Step 1: Replace the file contents**

Replace all of `src/components/History.tsx` with:

```tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSegmentsByRange } from "../lib/db.ts";
import { useSegmentFilters } from "../lib/filter.ts";
import { useStore } from "../lib/store.tsx";
import {
	aggregateByProject,
	aggregateByTag,
	DAY,
	fromLocalDateInput,
	toLocalDateInput,
	totalMins,
	weekBounds,
} from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { HistoryRow } from "./HistoryRow.tsx";
import { HistorySidebar } from "./HistorySidebar.tsx";
import "./History.css";

export function History() {
	const { activeProjects, archivedProjects } = useStore();
	const [fromStr, setFromStr] = useState(() =>
		toLocalDateInput(weekBounds(new Date()).start),
	);
	const [toStr, setToStr] = useState(() =>
		toLocalDateInput(Math.floor(Date.now() / 1000)),
	);
	const [rangeSegments, setRangeSegments] = useState<SegmentRow[]>([]);
	const [showArchived, setShowArchived] = useState(false);
	const [editingId, setEditingId] = useState<number | "new" | null>(null);

	const refreshHistory = useCallback(async () => {
		const start = fromStr ? fromLocalDateInput(fromStr) : 0;
		const end = toStr ? fromLocalDateInput(toStr) + DAY : null;
		const rows = await getSegmentsByRange(start, end);
		setRangeSegments(rows);
	}, [fromStr, toStr]);

	useEffect(() => {
		void refreshHistory();
	}, [refreshHistory]);

	const chipProjects = useMemo(
		() =>
			showArchived
				? [...activeProjects, ...archivedProjects]
				: activeProjects,
		[showArchived, activeProjects, archivedProjects],
	);

	const visibleSegments = useMemo(() => {
		if (showArchived) return rangeSegments;
		const archivedIds = new Set(archivedProjects.map((p) => p.id));
		return rangeSegments.filter((e) => !archivedIds.has(e.project_id));
	}, [rangeSegments, showArchived, archivedProjects]);

	const {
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
	} = useSegmentFilters(visibleSegments, chipProjects);

	const projectAgg = useMemo(() => aggregateByProject(filtered), [filtered]);
	const tagAgg = useMemo(() => aggregateByTag(filtered), [filtered]);

	const createDefaultProject =
		filterProjects.size === 1
			? [...filterProjects][0]
			: (activeProjects[0]?.id ?? -1);
	const createDefaultDate = fromStr
		? fromLocalDateInput(fromStr)
		: Math.floor(Date.now() / 1000);

	const onMutated = useCallback(() => {
		return refreshHistory();
	}, [refreshHistory]);

	return (
		<div className="layout">
			<HistorySidebar
				fromStr={fromStr}
				toStr={toStr}
				onFrom={setFromStr}
				onTo={setToStr}
				onPreset={(f, t) => {
					setFromStr(f);
					setToStr(t);
				}}
				showArchived={showArchived}
				setShowArchived={setShowArchived}
				totalMins={totalMins(filtered)}
				entries={filtered.length}
				projectAgg={projectAgg}
				tagAgg={tagAgg}
				chipProjects={chipProjects}
				filterProjects={filterProjects}
				setFilterProjects={setFilterProjects}
				filterTags={filterTags}
				setFilterTags={setFilterTags}
				availableTags={availableSegmentTags}
				filterProjectTags={filterProjectTags}
				setFilterProjectTags={setFilterProjectTags}
				availableProjectTags={availableProjectTags}
			/>
			<div className="main">
				<div className="history">
					<div className="history-toolbar">
						<button
							type="button"
							className="btn-add"
							onClick={() => setEditingId("new")}
						>
							+ Add entry
						</button>
						<span className="history-count">{filtered.length} entries</span>
					</div>
					<div className="history-list">
						{filtered.length === 0 && editingId !== "new" && (
							<div className="empty-hint">
								{anyActive
									? "No entries match the selected filters."
									: "No entries in this range."}
							</div>
						)}
						{filtered.map((e) =>
							editingId === e.id ? (
								<EntryEditForm
									key={e.id}
									entry={e}
									projects={chipProjects}
									onMutated={onMutated}
									onCancel={() => setEditingId(null)}
								/>
							) : (
								<HistoryRow
									key={e.id}
									entry={e}
									onEdit={() => setEditingId(e.id)}
								/>
							),
						)}
						{editingId === "new" && (
							<EntryEditForm
								entry={null}
								defaultProjectId={createDefaultProject}
								defaultDate={createDefaultDate}
								projects={chipProjects}
								onMutated={onMutated}
								onCancel={() => setEditingId(null)}
							/>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
```

- [ ] **Step 2: Typecheck and build**

Run: `npm run build`
Expected: succeeds with no unused-import/unused-local errors.

- [ ] **Step 3: Manual smoke check**

Run: `npm run tauri dev`, switch to the "History" tab, and confirm: date-range presets still work, the "Show archived projects" checkbox still toggles which segments/chips appear, project/segment-tag/project-tag filter chips still narrow the list and stats bars, and the empty-state message correctly distinguishes "no entries in range" vs "no entries match filters". Stop the dev server after checking.

- [ ] **Step 4: Commit**

```bash
git add src/components/History.tsx
git commit -m "refactor: History.tsx uses useSegmentFilters instead of duplicated filter logic"
```

---

### Task 6: Add `findTaskByName` pure helper in `src/lib/tasks.ts`

**Files:**
- Create: `src/lib/tasks.ts`
- Test: `src/lib/tasks.test.ts`

**Interfaces:**
- Consumes: `Task` from `./types.ts`.
- Produces: `findTaskByName(tasks: Task[], name: string): Task | null` — consumed by Task 7 (`resolveOrCreateTask` in `db.ts`).

- [ ] **Step 1: Write the failing tests**

Create `src/lib/tasks.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `deno test src/lib/tasks.test.ts`
Expected: FAIL — `./tasks.ts` does not exist yet.

- [ ] **Step 3: Implement `tasks.ts`**

Create `src/lib/tasks.ts`:

```ts
import type { Task } from "./types.ts";

export function findTaskByName(tasks: Task[], name: string): Task | null {
	const norm = name.trim().toLowerCase();
	if (!norm) return null;
	return tasks.find((t) => t.name.toLowerCase() === norm) ?? null;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `deno test src/lib/tasks.test.ts`
Expected: all 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tasks.ts src/lib/tasks.test.ts
git commit -m "feat: add findTaskByName helper"
```

---

### Task 7: Add `resolveOrCreateTask` to `db.ts`

**Files:**
- Modify: `src/lib/db.ts`

**Interfaces:**
- Consumes: `findTaskByName` from Task 6; existing `createTask` in the same file; `Task` from `./types.ts` (already imported).
- Produces: `resolveOrCreateTask(projectId: number, taskText: string, tasks: Task[]): Promise<number | null>` — consumed by Task 8 (`ActiveCard.tsx`) and Task 9 (`EntryEditForm.tsx`).

- [ ] **Step 1: Add the import**

In `src/lib/db.ts`, add to the top of the file (after the existing `import { todayBounds } from "./time.ts";` line):

```ts
import { findTaskByName } from "./tasks.ts";
```

- [ ] **Step 2: Add the function**

Add directly after the existing `createTask` function in `src/lib/db.ts`:

```ts
export async function resolveOrCreateTask(
	projectId: number,
	taskText: string,
	tasks: Task[],
): Promise<number | null> {
	const trimmed = taskText.trim();
	if (!trimmed) return null;
	const existing = findTaskByName(tasks, trimmed);
	if (existing) return existing.id;
	return createTask(projectId, trimmed);
}
```

- [ ] **Step 3: Typecheck**

Run: `npm run build`
Expected: succeeds (function isn't consumed by any component yet).

- [ ] **Step 4: Commit**

```bash
git add src/lib/db.ts
git commit -m "feat: add resolveOrCreateTask to db.ts"
```

---

### Task 8: Refactor `ActiveCard.tsx` to use `resolveOrCreateTask`

**Files:**
- Modify: `src/components/ActiveCard.tsx`

**Interfaces:**
- Consumes: `resolveOrCreateTask` from Task 7.
- Produces: no change to `ActiveCard`'s own external props.

This removes the `matchingTaskId` "find task by name" duplication and the redundant always-true guard in `commitTask`, and fixes the `openSegment!` non-null assertion in the same pass since it's on an adjacent line being touched anyway.

- [ ] **Step 1: Update the `db.ts` import**

In `src/components/ActiveCard.tsx`, replace:

```ts
import {
	createTask,
	listSegmentTagsForActiveProjects,
	listTasksForProject,
	punchIn,
	punchOut,
	setSegmentTags,
	updateRunningSegment,
} from "../lib/db.ts";
```

with:

```ts
import {
	listSegmentTagsForActiveProjects,
	listTasksForProject,
	punchIn,
	punchOut,
	resolveOrCreateTask,
	setSegmentTags,
	updateRunningSegment,
} from "../lib/db.ts";
```

- [ ] **Step 2: Fix the non-null assertion**

Replace:

```ts
const projectId = running ? openSegment!.project_id : draftProjectId;
```

with:

```ts
const projectId = openSegment ? openSegment.project_id : draftProjectId;
```

- [ ] **Step 3: Remove `matchingTaskId` and simplify `commitTask`/`onPunch`**

Replace:

```ts
	const matchingTaskId = useMemo(() => {
		const exact = tasks.find(
			(t) => t.name.toLowerCase() === taskText.trim().toLowerCase(),
		);
		return exact?.id ?? null;
	}, [tasks, taskText]);

	const filteredTasks = useMemo(() => {
```

with:

```ts
	const filteredTasks = useMemo(() => {
```

Replace:

```ts
	async function commitTask() {
		if (!running || !openSegment || projectId == null) return;
		let taskId = matchingTaskId;
		if (!taskId && taskText.trim()) {
			taskId = await createTask(projectId, taskText.trim());
		}
		if (taskId != null || taskText.trim() === "") {
			await updateRunningSegment(openSegment.id, projectId, taskId);
			await refresh();
		}
	}
```

with:

```ts
	async function commitTask() {
		if (!running || !openSegment || projectId == null) return;
		const taskId = await resolveOrCreateTask(projectId, taskText, tasks);
		await updateRunningSegment(openSegment.id, projectId, taskId);
		await refresh();
	}
```

Replace:

```ts
		if (!draftProjectId) return;
		let resolvedTaskId = matchingTaskId;
		if (!resolvedTaskId && taskText.trim()) {
			resolvedTaskId = await createTask(draftProjectId, taskText.trim());
		}
		const segId = await punchIn(draftProjectId, resolvedTaskId ?? null);
```

with:

```ts
		if (!draftProjectId) return;
		const resolvedTaskId = await resolveOrCreateTask(
			draftProjectId,
			taskText,
			tasks,
		);
		const segId = await punchIn(draftProjectId, resolvedTaskId);
```

- [ ] **Step 4: Typecheck and build**

Run: `npm run build`
Expected: succeeds with no unused-import/unused-local errors (`createTask` and `matchingTaskId` must both be fully gone from this file).

- [ ] **Step 5: Manual smoke check**

Run: `npm run tauri dev`. On the "Today" tab: punch in on a project with a brand-new task name in the task field, confirm the task is created and attached; punch out; punch in again and pick an existing task from the autocomplete dropdown, confirm it attaches the existing task (no duplicate created); while running, edit the task text to an existing task's name and blur the field, confirm it re-attaches to the existing task rather than creating a duplicate. Stop the dev server after checking.

- [ ] **Step 6: Commit**

```bash
git add src/components/ActiveCard.tsx
git commit -m "refactor: ActiveCard.tsx uses resolveOrCreateTask, drop non-null assertion"
```

---

### Task 9: Refactor `EntryEditForm.tsx` to use `resolveOrCreateTask`

**Files:**
- Modify: `src/components/EntryEditForm.tsx`

**Interfaces:**
- Consumes: `resolveOrCreateTask` from Task 7.
- Produces: no change to `EntryEditForm`'s own external props.

- [ ] **Step 1: Update the `db.ts` import**

In `src/components/EntryEditForm.tsx`, replace:

```ts
import {
	createSegment,
	createTask,
	deleteSegment,
	listTasksForProject,
	updateSegment,
} from "../lib/db.ts";
```

with:

```ts
import {
	createSegment,
	deleteSegment,
	listTasksForProject,
	resolveOrCreateTask,
	updateSegment,
} from "../lib/db.ts";
```

- [ ] **Step 2: Simplify `save()`**

Replace:

```ts
		setErr(null);
		const exact = tasks.find(
			(t) => t.name.toLowerCase() === taskText.trim().toLowerCase(),
		);
		let taskId: number | null = exact?.id ?? null;
		if (!taskId && taskText.trim()) {
			taskId = await createTask(projectId, taskText.trim());
		}
```

with:

```ts
		setErr(null);
		const taskId = await resolveOrCreateTask(projectId, taskText, tasks);
```

- [ ] **Step 3: Typecheck and build**

Run: `npm run build`
Expected: succeeds with no unused-import/unused-local errors (`createTask` must be fully gone from this file).

- [ ] **Step 4: Manual smoke check**

Run: `npm run tauri dev`. On the "History" tab, click "+ Add entry", enter a brand-new task name for the selected project, save, and confirm the entry is created with the new task attached. Edit an existing entry, change its task text to match an existing task name for that project, save, and confirm it reuses the existing task rather than creating a duplicate. Stop the dev server after checking.

- [ ] **Step 5: Commit**

```bash
git add src/components/EntryEditForm.tsx
git commit -m "refactor: EntryEditForm.tsx uses resolveOrCreateTask"
```

---

### Task 10: Drop redundant duration rounding in `EntryItem.tsx` and `HistoryRow.tsx`

**Files:**
- Modify: `src/components/EntryItem.tsx`
- Modify: `src/components/HistoryRow.tsx`

**Interfaces:**
- Consumes: existing `minsToLabel` from `../lib/time.ts` (already imported in both files) — `minsToLabel` already does `Math.max(0, Math.round(mins))` internally, so the local `Math.max(0, Math.round(...))` computed before calling it is dead work.
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Simplify `EntryItem.tsx`**

Replace:

```ts
export function EntryItem({
	entry,
	onEdit,
}: {
	entry: SegmentRow;
	onEdit: () => void;
}) {
	const mins = Math.max(
		0,
		Math.round((entry.end_timestamp - entry.start_timestamp) / 60),
	);
	return (
```

with:

```ts
export function EntryItem({
	entry,
	onEdit,
}: {
	entry: SegmentRow;
	onEdit: () => void;
}) {
	return (
```

Replace:

```ts
			<div className="stub-dur">{minsToLabel(mins)}</div>
```

with:

```ts
			<div className="stub-dur">
				{minsToLabel((entry.end_timestamp - entry.start_timestamp) / 60)}
			</div>
```

- [ ] **Step 2: Simplify `HistoryRow.tsx`**

Replace:

```ts
	const d = new Date(entry.start_timestamp * 1000);
	const dateStr = `${MON[d.getMonth()]} ${d.getDate()}`;
	const mins = Math.max(
		0,
		Math.round((entry.end_timestamp - entry.start_timestamp) / 60),
	);
	const shown = entry.tags.slice(0, 3);
```

with:

```ts
	const d = new Date(entry.start_timestamp * 1000);
	const dateStr = `${MON[d.getMonth()]} ${d.getDate()}`;
	const shown = entry.tags.slice(0, 3);
```

Replace:

```ts
			<span className="hrow-dur">{minsToLabel(mins)}</span>
```

with:

```ts
			<span className="hrow-dur">
				{minsToLabel((entry.end_timestamp - entry.start_timestamp) / 60)}
			</span>
```

- [ ] **Step 3: Typecheck and build**

Run: `npm run build`
Expected: succeeds with no unused-local errors.

- [ ] **Step 4: Manual smoke check**

Run: `npm run tauri dev`. On both "Today" and "History" tabs, confirm entry durations display identically to before this change (e.g. a 90-minute entry still reads "1h 30m").

- [ ] **Step 5: Commit**

```bash
git add src/components/EntryItem.tsx src/components/HistoryRow.tsx
git commit -m "refactor: drop redundant duration rounding, let minsToLabel handle it"
```

---

## Final Verification

- [ ] Run `deno test src/` — all tests pass (baseline 14 + 2 new in `time.test.ts` + 5 new in `filter.test.ts` + 4 new in `tasks.test.ts` = 25 total).
- [ ] Run `npm run build` — succeeds with no TypeScript errors.
- [ ] Run `cd src-tauri && cargo check` — succeeds.
- [ ] Run `npm run tauri dev` and click through both tabs once more end-to-end (punch in/out, add/edit/delete a history entry, toggle filters, toggle archived projects) to confirm nothing regressed.
