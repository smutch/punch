# Segment History View — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "History" view to the time tracker showing the entire segment history (flat chronological, default one-week range) with live post-filter statistics, multi-dimensional chip filtering (projects / segment tags / project tags), an archived-projects toggle, inline editing of existing entries, and manual creation of new entries on arbitrary dates.

**Architecture:** Approach A from the spec — the History view fetches all finished segments in the selected date range with a single SQL query (`getSegmentsByRange`), holds them in local component state, and performs chip filtering plus per-project / per-tag aggregation client-side using pure helpers in `src/lib/time.ts`. Stats recompute from the post-filter set. This mirrors the Today view's "fetch once, filter in JS" pattern and leaves `StoreProvider` untouched. Both views stay mounted; the inactive one is hidden via `[hidden]` so per-view filter/range state survives tab switches.

**Tech Stack:** React 19, TypeScript 5.8 (strict, `noUnusedLocals`/`noUnusedParameters`), `@tauri-apps/plugin-sql` (SQLite), plain CSS, Vite 7, Deno tests for pure helpers.

## Global Constraints

- TypeScript strict mode with `noUnusedLocals` and `noUnusedParameters` — every declared local/param must be used or the build fails. `*.test.ts` files are excluded from the `tsc` build.
- Tabs for indent, double quotes for strings (Biome config). No semicolons at line ends — match surrounding code.
- Frontend talks to SQLite only via typed functions in `src/lib/db.ts`; no new Rust commands. No new SQL migration. No new npm dependencies.
- One component `.tsx` + one `.css` per component; design tokens are CSS custom properties on `:root` in `App.css`.
- At most one open segment exists at a time (existing invariant; untouched here — History only shows finished segments and `createSegment` always sets `end_timestamp`).
- Pure helper logic (non-trivial) in `src/lib/time.ts` MUST be covered by Deno tests in `src/lib/time.test.ts`. Components are not unit-tested (no component test runner); verified by `npm run build` + manual `npm run tauri dev`.
- Verification command after each task: `npm run build` (runs `tsc && vite build`). For tasks touching `time.ts`, also run `deno test src/lib/time.test.ts`.
- Final verification task runs `npm run build`, `deno test src/`, then manual smoke in `npm run tauri dev`.

## Spec additions / interpretations (locked)

- The spec lists only `monthBounds`, `aggregateByProject`, `aggregateByTag` for `time.ts`. Two small date-string helpers — `toLocalDateInput(unixSec)` → `"YYYY-MM-DD"` and `fromLocalDateInput("YYYY-MM-DD")` → epoch seconds at local midnight — are added in Task 1 because the new `<input type="date">` fields (EntryEditForm, DateRangeBar) need timezone-correct conversion. Tests cover both; they are the regression net for the most bug-prone part of the feature.
- Preset semantics: **Today** → [today, today]; **Week** → [this week's Monday, today] (week-to-date, matches the spec's first-open default); **Month** → [1st of this month, last day of this month] (full current month, uses `monthBounds`); **All** → empty/empty (`start = 0`, `end = null`).
- `<input type="date">` mapping: a **From** date `D` → `start = localMidnight(D)` (inclusive); a **To** date `D` → `end = localMidnight(D) + 86400` (exclusive upper bound, so To=today includes all of today). Empty field → unbounded on that side.
- After any local mutation (create/edit/delete) inside History, call BOTH `useStore().refresh()` (updates Today view + sidebar totals) and History's own `refreshHistory()`. No live cross-view sync while History is hidden; the "refetch-on-tab-return" rule (History's `useEffect` depends on `view`) covers staleness.
- `FilterBar`'s existing "Project" chip group hardcodes `activeProjects` from the store. To let archived chips appear when the toggle is on (spec §6), Task 8 adds an optional `projects?: Project[]` prop to `FilterBar` that overrides the store list for the Project group only.

---

## File Structure

| File | Role |
|------|------|
| `src/lib/time.ts` | Add `monthBounds`, `aggregateByProject`, `aggregateByTag`, `toLocalDateInput`, `fromLocalDateInput` |
| `src/lib/time.test.ts` | Add Deno tests for the above |
| `src/lib/db.ts` | Add `getSegmentsByRange`, `createSegment` |
| `src/components/EntryEditForm.tsx` | Add `<input type="date">`; optional `entry: SegmentRow \| null` (create mode); optional `defaultProjectId`, `defaultDate`, `onMutated` props; calls `createSegment` in create mode |
| `src/components/EntryEditForm.css` | Style the new date input |
| `src/components/ViewTabs.tsx` + `.css` (new) | Segmented control `Today \| History` |
| `src/components/DateRangeBar.tsx` + `.css` (new) | From/To date inputs + preset buttons |
| `src/components/StatsBar.tsx` + `.css` (new) | Total/Entries line + per-project bars + top-8 tag lines |
| `src/components/HistoryRow.tsx` + `.css` (new) | Single-line history row; in-place swap to `EntryEditForm` |
| `src/components/FilterBar.tsx` | Add optional `projects?: Project[]` prop (Project group override) |
| `src/components/History.tsx` + `.css` (new) | Owns ranged fetch + chip filter state + archived toggle + refresh rules; assembles DateRangeBar / StatsBar / FilterBar / toolbar / list |
| `src/App.tsx` | Add `view` state; render `ViewTabs` + both views (hidden toggle); pass `view` to `History` |
| `src/App.css` | `.view[hidden]` rule |

Unchanged: `StoreProvider`, SQL migrations, Rust (`lib.rs`), `capabilities/`, `package.json`, `biome.json`.

---

### Task 1: Pure helpers in `src/lib/time.ts` (+ date-string helpers) with Deno tests (TDD)

**Files:**
- Modify: `src/lib/time.ts` (append)
- Test: `src/lib/time.test.ts` (extend imports + add tests)

**Interfaces:**
- Consumes: `SegmentRow` from `./types.ts` (for aggregation input).
- Produces (exact signatures used by later tasks):
  - `monthBounds(date: Date): { start: number; end: number }`
  - `toLocalDateInput(unixSec: number): string`
  - `fromLocalDateInput(value: string): number`
  - `aggregateByProject(segments: SegmentRow[]): Array<{ projectId: number; projectName: string; color: string; mins: number }>` — sums `(end-start)/60` per `project_id`, sorted **desc** by mins.
  - `aggregateByTag(segments: SegmentRow[]): Array<{ tag: string; mins: number }>` — each segment's duration is attributed to **every** tag on it; sorted **desc** by mins.

- [ ] **Step 1: Write the failing tests**

Add to the import block at the top of `src/lib/time.test.ts` (replace the existing import line):

```ts
/// <reference lib="deno.ns" />
import { assert, assertEquals } from "jsr:@std/assert";
import {
	aggregateByProject,
	aggregateByTag,
	fmtDuration,
	fromLocalDateInput,
	fromLocalHHMM,
	minsToLabel,
	monthBounds,
	toLocalDateInput,
	toLocalHHMM,
	todayBounds,
	weekBounds,
} from "./time.ts";
import type { SegmentRow } from "./types.ts";
```

Append this helper + tests at the bottom of `src/lib/time.test.ts`:

```ts
function seg(
	id: number,
	projectId: number,
	projectName: string,
	color: string,
	start: number,
	end: number,
	tags: string[],
): SegmentRow {
	return {
		id,
		project_id: projectId,
		task_id: null,
		start_timestamp: start,
		end_timestamp: end,
		project_name: projectName,
		project_color: color,
		task_name: null,
		tags,
	};
}

Deno.test("monthBounds spans first-of-month to first-of-next-month", () => {
	const { start, end } = monthBounds(new Date(2026, 6, 16, 9, 30));
	assertEquals(start, Math.floor(new Date(2026, 6, 1).getTime() / 1000));
	assertEquals(end, Math.floor(new Date(2026, 7, 1).getTime() / 1000));
	// July 2026 has 31 days.
	assertEquals(end - start, 31 * 86400);
});

Deno.test("monthBounds rolls December into next January", () => {
	const { start, end } = monthBounds(new Date(2026, 11, 5));
	assertEquals(start, Math.floor(new Date(2026, 11, 1).getTime() / 1000));
	assertEquals(end, Math.floor(new Date(2027, 0, 1).getTime() / 1000));
});

Deno.test("toLocalDateInput and fromLocalDateInput round-trip", () => {
	const s = fromLocalDateInput("2026-07-16");
	assertEquals(toLocalDateInput(s), "2026-07-16");
	assertEquals(s, Math.floor(new Date(2026, 6, 16).getTime() / 1000));
});

Deno.test("aggregateByProject sums per project and sorts desc", () => {
	const rows = [
		seg(1, 10, "A", "#aaa", 0, 3600, []),
		seg(2, 11, "B", "#bbb", 0, 3600, []),
		seg(3, 10, "A", "#aaa", 0, 1800, []),
	];
	const agg = aggregateByProject(rows);
	assertEquals(agg.length, 2);
	assertEquals(agg[0].projectId, 10);
	assertEquals(agg[0].mins, 90);
	assertEquals(agg[0].projectName, "A");
	assertEquals(agg[0].color, "#aaa");
	assertEquals(agg[1].projectId, 11);
	assertEquals(agg[1].mins, 60);
});

Deno.test("aggregateByTag attributes duration to every tag on a segment", () => {
	const rows = [seg(1, 1, "P", "#000", 0, 1200, ["a", "b"])];
	assertEquals(aggregateByTag(rows), [
		{ tag: "a", mins: 20 },
		{ tag: "b", mins: 20 },
	]);
});

Deno.test("aggregateByTag ignores segments with no tags", () => {
	const rows = [seg(1, 1, "P", "#000", 0, 3600, [])];
	assertEquals(aggregateByTag(rows), []);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `deno test src/lib/time.test.ts`
Expected: FAIL — the imported functions do not exist yet (ImportError / not exported).

- [ ] **Step 3: Add the helpers to `src/lib/time.ts`**

Append to the end of `src/lib/time.ts`:

```ts
export function monthBounds(date: Date): { start: number; end: number } {
	const start = Math.floor(
		new Date(date.getFullYear(), date.getMonth(), 1).getTime() / 1000,
	);
	const end = Math.floor(
		new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime() / 1000,
	);
	return { start, end };
}

export function toLocalDateInput(unixSec: number): string {
	const d = new Date(unixSec * 1000);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromLocalDateInput(value: string): number {
	const [y, m, d] = value.split("-").map((x) => Number(x));
	return Math.floor(new Date(y, m - 1, d, 0, 0, 0, 0).getTime() / 1000);
}

export function aggregateByProject(
	segments: SegmentRow[],
): Array<{ projectId: number; projectName: string; color: string; mins: number }> {
	const map = new Map<
		number,
		{ projectId: number; projectName: string; color: string; mins: number }
	>();
	for (const s of segments) {
		const mins = Math.max(0, (s.end_timestamp - s.start_timestamp) / 60);
		const cur = map.get(s.project_id);
		if (cur) cur.mins += mins;
		else
			map.set(s.project_id, {
				projectId: s.project_id,
				projectName: s.project_name,
				color: s.project_color,
				mins,
			});
	}
	return [...map.values()].sort((a, b) => b.mins - a.mins);
}

export function aggregateByTag(
	segments: SegmentRow[],
): Array<{ tag: string; mins: number }> {
	const map = new Map<string, number>();
	for (const s of segments) {
		const mins = Math.max(0, (s.end_timestamp - s.start_timestamp) / 60);
		for (const t of s.tags) map.set(t, (map.get(t) ?? 0) + mins);
	}
	return [...map.entries()]
		.map(([tag, mins]) => ({ tag, mins }))
		.sort((a, b) => b.mins - a.mins);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `deno test src/lib/time.test.ts`
Expected: PASS (all tests, old + new).

- [ ] **Step 5: Verify the build**

Run: `npm run build`
Expected: `tsc && vite build` passes (no unused-locals errors — the new helpers are exported so they are not "unused").

- [ ] **Step 6: Commit**

```bash
git add src/lib/time.ts src/lib/time.test.ts
git commit -m "feat(history): pure time helpers for date-range + aggregation"
```

---

### Task 2: Data layer — `getSegmentsByRange` and `createSegment` in `src/lib/db.ts`

**Files:**
- Modify: `src/lib/db.ts` (append after the existing `getProjectTotals` / `setSegmentTags` regions; import `SegmentRow` already imported)

**Interfaces:**
- Consumes: existing `SEG_SQL`, `RawSeg`, `mapSegRow`, `setSegmentTags`.
- Produces (exact signatures):
  - `getSegmentsByRange(start: number, end: number | null): Promise<SegmentRow[]>` — all finished segments with `start_timestamp >= start` (and `< end` when `end != null`), ordered `start_timestamp DESC`. `end == null` → no upper bound.
  - `createSegment(input: { projectId: number; taskId: number | null; start: number; end: number; tags: string[] }): Promise<number>` — inserts a finished segment with explicit timestamps, then `setSegmentTags`. Throws if `end <= start`. Returns the new id.

- [ ] **Step 1: Add `getSegmentsByRange`**

Insert after the existing `getTodaySegments` function in `src/lib/db.ts`:

```ts
export async function getSegmentsByRange(
	start: number,
	end: number | null,
): Promise<SegmentRow[]> {
	const conn = await db();
	const sql =
		SEG_SQL +
		" WHERE s.end_timestamp IS NOT NULL AND s.start_timestamp >= ?" +
		(end == null ? "" : " AND s.start_timestamp < ?") +
		" ORDER BY s.start_timestamp DESC;";
	const rows = await conn.select<RawSeg[]>(
		end == null ? [start] : [start, end],
	);
	return rows.map(mapSegRow);
}
```

- [ ] **Step 2: Add `createSegment`**

Insert after `getSegmentsByRange` (or after `setSegmentTags` — place it near the other segment mutators):

```ts
export async function createSegment(input: {
	projectId: number;
	taskId: number | null;
	start: number;
	end: number;
	tags: string[];
}): Promise<number> {
	if (!(input.end > input.start)) {
		throw new Error("createSegment: end must be after start");
	}
	const conn = await db();
	const res = await conn.execute(
		"INSERT INTO segment (project_id, task_id, start_timestamp, end_timestamp) VALUES (?, ?, ?, ?);",
		[input.projectId, input.taskId, input.start, input.end],
	);
	if (res.lastInsertId == null) throw new Error("createSegment: no insert id");
	const id = res.lastInsertId;
	await setSegmentTags(id, input.tags);
	return id;
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes. (No test runner for `db.ts`; the SQL is exercised manually in the final task against the `0001_test_data.sql` fixture.)

- [ ] **Step 4: Commit**

```bash
git add src/lib/db.ts
git commit -m "feat(history): getSegmentsByRange + createSegment"
```

---

### Task 3: `EntryEditForm` — date input + optional create mode

This is shared by both views. The Today view passes a real `entry`; the new date input is harmless there (same date, editable). History passes `entry={null}` for manual creation.

**Files:**
- Modify: `src/components/EntryEditForm.tsx` (full rewrite of body — props + state + save)
- Modify: `src/components/EntryEditForm.css` (style the date input)

**Interfaces:**
- Consumes: `createSegment` (Task 2), `updateSegment`, `deleteSegment`, `createTask`, `listTasksForProject`; `fromLocalDateInput`, `toLocalDateInput`, `fromLocalHHMM`, `toLocalHHMM` from `time.ts`; `useStore`.
- Produces: an `EntryEditForm` accepting:
  ```ts
  {
    entry: SegmentRow | null;
    defaultProjectId?: number;
    defaultDate?: number;   // epoch seconds for the create-mode date default
    onMutated?: () => void; // run after save/delete (History passes refreshHistory)
    onCancel: () => void;
  }
  ```
  In edit mode (`entry != null`): identical behaviour to today, plus the editable date input driving `baselineDate`. Delete button shown. Save → `updateSegment`.
  In create mode (`entry == null`): no delete button; project = `entry?.project_id ?? defaultProjectId ?? activeProjects[0]?.id`; date = `defaultDate ?? now`; start/end default `09:00` / `17:00`; tags empty; Save → `createSegment`. After success: `await refresh(); await onMutated?.(); onCancel();`.

- [ ] **Step 1: Rewrite `src/components/EntryEditForm.tsx`**

Replace the entire file contents with:

```tsx
import { useEffect, useState, type CSSProperties } from "react";
import {
	createSegment,
	createTask,
	deleteSegment,
	listTasksForProject,
	updateSegment,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import {
	fromLocalDateInput,
	fromLocalHHMM,
	toLocalDateInput,
	toLocalHHMM,
} from "../lib/time.ts";
import type { SegmentRow, Task } from "../lib/types.ts";
import "./EntryEditForm.css";

export function EntryEditForm({
	entry,
	defaultProjectId,
	defaultDate,
	onMutated,
	onCancel,
}: {
	entry: SegmentRow | null;
	defaultProjectId?: number;
	defaultDate?: number;
	onMutated?: () => void;
	onCancel: () => void;
}) {
	const { activeProjects, refresh } = useStore();
	const [projectId, setProjectId] = useState<number>(
		entry?.project_id ?? defaultProjectId ?? activeProjects[0]?.id ?? -1,
	);
	const [tasks, setTasks] = useState<Task[]>([]);
	const [taskText, setTaskText] = useState(entry?.task_name ?? "");
	const [dateStr, setDateStr] = useState(
		toLocalDateInput(
			entry ? entry.start_timestamp : defaultDate ?? Math.floor(Date.now() / 1000),
		),
	);
	const [start, setStart] = useState(
		entry ? toLocalHHMM(entry.start_timestamp) : "09:00",
	);
	const [end, setEnd] = useState(
		entry ? toLocalHHMM(entry.end_timestamp) : "17:00",
	);
	const [tags, setTags] = useState<string[]>(entry?.tags ?? []);
	const [tagDraft, setTagDraft] = useState("");
	const [err, setErr] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			const t = await listTasksForProject(projectId);
			if (!cancelled) setTasks(t);
		})();
		return () => {
			cancelled = true;
		};
	}, [projectId]);

	function addTag(t: string) {
		const norm = t.trim();
		if (!norm) return;
		if (!tags.includes(norm)) setTags((prev) => [...prev, norm]);
		setTagDraft("");
	}

	async function save() {
		if (!start || !end || !dateStr) {
			setErr("Enter date, start and end times.");
			return;
		}
		const baselineDate = new Date(fromLocalDateInput(dateStr) * 1000);
		const startSec = fromLocalHHMM(start, baselineDate);
		const endSec = fromLocalHHMM(end, baselineDate);
		if (!(startSec > 0) || !(endSec > 0)) {
			setErr("Invalid time value.");
			return;
		}
		if (endSec <= startSec) {
			setErr("End time must be after start time.");
			return;
		}
		setErr(null);
		const exact = tasks.find(
			(t) => t.name.toLowerCase() === taskText.trim().toLowerCase(),
		);
		let taskId: number | null = exact?.id ?? null;
		if (!taskId && taskText.trim()) {
			taskId = await createTask(projectId, taskText.trim());
		}
		if (entry) {
			await updateSegment(entry.id, {
				projectId,
				taskId,
				start: startSec,
				end: endSec,
				tags,
			});
		} else {
			await createSegment({ projectId, taskId, start: startSec, end: endSec, tags });
		}
		await refresh();
		await onMutated?.();
		onCancel();
	}

	const color = entry
		? entry.project_color
		: (activeProjects.find((p) => p.id === projectId)?.color ?? "#c79a44");

	return (
		<div
			className="stub stub-edit"
			style={{ "--proj-color": color } as CSSProperties}
		>
			<div className="edit-row">
				<select
					value={projectId}
					onChange={(e) => setProjectId(Number(e.currentTarget.value))}
				>
					{activeProjects.map((p) => (
						<option key={p.id} value={p.id}>
							{p.name}
						</option>
					))}
				</select>
				<input
					className="task-input"
					type="text"
					list="edit-task-options"
					placeholder="What were you working on?"
					value={taskText}
					onChange={(e) => setTaskText(e.currentTarget.value)}
				/>
				<datalist id="edit-task-options">
					{tasks.map((t) => (
						<option key={t.id} value={t.name} />
					))}
				</datalist>
			</div>
			<div className="edit-row">
				<input
					className="date-input"
					type="date"
					value={dateStr}
					onChange={(e) => setDateStr(e.currentTarget.value)}
				/>
				<div className="edit-times">
					<input
						type="time"
						value={start}
						onChange={(e) => setStart(e.currentTarget.value)}
					/>
					<span>–</span>
					<input
						type="time"
						value={end}
						onChange={(e) => setEnd(e.currentTarget.value)}
					/>
				</div>
				<div className="edit-tag-row">
					{tags.map((t, i) => (
						<span className="tag" key={`${t}-${i}`}>
							{t}
							<button
								type="button"
								onClick={() =>
									setTags((prev) => prev.filter((_, idx) => idx !== i))
								}
							>
								×
							</button>
						</span>
					))}
					<input
						className="tag-input"
						type="text"
						placeholder="+ add tag, press Enter"
						value={tagDraft}
						onChange={(e) => setTagDraft(e.currentTarget.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								addTag(tagDraft);
							}
						}}
					/>
				</div>
			</div>
			<div className="edit-actions">
				{entry && (
					<button
						type="button"
						className="btn-delete"
						onClick={async () => {
							await deleteSegment(entry.id);
							await refresh();
							await onMutated?.();
							onCancel();
						}}
					>
						Delete entry
					</button>
				)}
				{err && <span className="edit-error">{err}</span>}
				<div className="edit-actions-right">
					<button type="button" className="btn-cancel" onClick={onCancel}>
						Cancel
					</button>
					<button
						type="button"
						className="btn-save"
						onClick={() => void save()}
					>
						Save
					</button>
				</div>
			</div>
		</div>
	);
}
```

- [ ] **Step 2: Add date-input styling to `src/components/EntryEditForm.css`**

Append to `src/components/EntryEditForm.css`:

```css
.edit-row .date-input {
	font-family: "IBM Plex Mono", monospace;
	font-size: 13px;
	padding: 7px 8px;
	border-radius: 6px;
	border: 1px solid var(--panel-edge);
	background: #fff;
	color: var(--ink);
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes. The Today view still imports `EntryEditForm` with a real `entry` prop and no new props — `entry` is now `SegmentRow | null` so a `SegmentRow` argument is still assignable; `onMutated` / `defaultProjectId` / `defaultDate` are optional. No call-site changes required in `EntryList.tsx`.

- [ ] **Step 4: Commit**

```bash
git add src/components/EntryEditForm.tsx src/components/EntryEditForm.css
git commit -m "feat(history): EntryEditForm gains date input + create mode"
```

---

### Task 4: `ViewTabs` segmented control (no wiring yet)

**Files:**
- Create: `src/components/ViewTabs.tsx`
- Create: `src/components/ViewTabs.css`

**Interfaces:**
- Produces: `ViewTabs({ view: "today" | "history"; onView: (v: "today" | "history") => void })`.

- [ ] **Step 1: Create `src/components/ViewTabs.tsx`**

```tsx
import "./ViewTabs.css";

export function ViewTabs({
	view,
	onView,
}: {
	view: "today" | "history";
	onView: (v: "today" | "history") => void;
}) {
	return (
		<div className="view-tabs" role="tablist">
			<button
				type="button"
				role="tab"
				aria-selected={view === "today"}
				className={view === "today" ? "active" : ""}
				onClick={() => onView("today")}
			>
				Today
			</button>
			<button
				type="button"
				role="tab"
				aria-selected={view === "history"}
				className={view === "history" ? "active" : ""}
				onClick={() => onView("history")}
			>
				History
			</button>
		</div>
	);
}
```

- [ ] **Step 2: Create `src/components/ViewTabs.css`**

```css
.view-tabs {
	display: inline-flex;
	gap: 2px;
	background: var(--graphite-light);
	border-radius: 8px;
	padding: 3px;
	margin-bottom: 16px;
}

.view-tabs button {
	border: none;
	background: transparent;
	color: var(--text-dim);
	font-family: "Inter", sans-serif;
	font-size: 12.5px;
	font-weight: 600;
	padding: 6px 16px;
	border-radius: 6px;
	cursor: pointer;
	transition: all 0.12s ease;
}

.view-tabs button:hover {
	color: var(--text-hi);
}

.view-tabs button.active {
	background: var(--brass);
	color: var(--ink);
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes (no consumer yet; component is exported).

- [ ] **Step 4: Commit**

```bash
git add src/components/ViewTabs.tsx src/components/ViewTabs.css
git commit -m "feat(history): add ViewTabs segmented control"
```

---

### Task 5: `DateRangeBar` (From/To inputs + presets)

**Files:**
- Create: `src/components/DateRangeBar.tsx`
- Create: `src/components/DateRangeBar.css`

**Interfaces:**
- Consumes: `weekBounds`, `monthBounds`, `toLocalDateInput` from `time.ts`.
- Produces:
  ```ts
  DateRangeBar({
    fromStr: string; toStr: string;
    onFrom: (s: string) => void;
    onTo: (s: string) => void;
    onPreset: (from: string, to: string) => void;
  })
  ```
  Preset mapping (date strings; empty string = unbounded):
  - Today → `(today, today)`
  - Week → `(weekBounds(today).start as date, today)`
  - Month → `(monthBounds(today).start as date, (monthBounds.end - 86400) as date)` (full current month)
  - All → `("", "")`

- [ ] **Step 1: Create `src/components/DateRangeBar.tsx`**

```tsx
import { monthBounds, toLocalDateInput, weekBounds } from "../lib/time.ts";
import "./DateRangeBar.css";

export function DateRangeBar({
	fromStr,
	toStr,
	onFrom,
	onTo,
	onPreset,
}: {
	fromStr: string;
	toStr: string;
	onFrom: (s: string) => void;
	onTo: (s: string) => void;
	onPreset: (from: string, to: string) => void;
}) {
	const now = new Date();
	const today = toLocalDateInput(Math.floor(now.getTime() / 1000));
	const wb = weekBounds(now);
	const mb = monthBounds(now);
	return (
		<div className="date-range-bar">
			<label className="dr-field">
				From
				<input
					type="date"
					value={fromStr}
					onChange={(e) => onFrom(e.currentTarget.value)}
				/>
			</label>
			<label className="dr-field">
				To
				<input
					type="date"
					value={toStr}
					onChange={(e) => onTo(e.currentTarget.value)}
				/>
			</label>
			<div className="preset-group">
				<button type="button" onClick={() => onPreset(today, today)}>
					Today
				</button>
				<button
					type="button"
					onClick={() => onPreset(toLocalDateInput(wb.start), today)}
				>
					Week
				</button>
				<button
					type="button"
					onClick={() =>
						onPreset(
							toLocalDateInput(mb.start),
							toLocalDateInput(mb.end - 86400),
						)
					}
				>
					Month
				</button>
				<button type="button" onClick={() => onPreset("", "")}>
					All
				</button>
			</div>
		</div>
	);
}
```

- [ ] **Step 2: Create `src/components/DateRangeBar.css`**

```css
.date-range-bar {
	display: flex;
	flex-wrap: wrap;
	gap: 12px;
	align-items: center;
	margin-bottom: 14px;
}

.dr-field {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-family: "IBM Plex Mono", monospace;
	font-size: 11px;
	text-transform: uppercase;
	letter-spacing: 1px;
	color: var(--slate);
}

.dr-field input[type="date"] {
	font-family: "IBM Plex Mono", monospace;
	font-size: 12.5px;
	padding: 6px 8px;
	border-radius: 6px;
	border: 1px solid var(--graphite-light);
	background: var(--graphite);
	color: var(--text-hi);
}

.preset-group {
	display: inline-flex;
	gap: 6px;
	margin-left: auto;
}

.preset-group button {
	background: transparent;
	border: 1px solid var(--graphite-light);
	color: var(--text-dim);
	font-family: "IBM Plex Mono", monospace;
	font-size: 11.5px;
	padding: 5px 10px;
	border-radius: 20px;
	cursor: pointer;
}

.preset-group button:hover {
	border-color: var(--brass-dim);
	color: var(--text-hi);
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/components/DateRangeBar.tsx src/components/DateRangeBar.css
git commit -m "feat(history): add DateRangeBar with presets"
```

---

### Task 6: `StatsBar` (total/entries + per-project bars + top-8 tags)

**Files:**
- Create: `src/components/StatsBar.tsx`
- Create: `src/components/StatsBar.css`

**Interfaces:**
- Consumes: `minsToLabel` from `time.ts`.
- Produces:
  ```ts
  StatsBar({
    totalMins: number;
    entries: number;
    projectAgg: Array<{ projectId: number; projectName: string; color: string; mins: number }>;
    tagAgg: Array<{ tag: string; mins: number }>;
  })
  ```
  Bars reuse the `.bar-row` / `.bar-track` / `.bar-fill` / `.bar-mins` pattern from `WeekSummary.css` (styles duplicated here, scoped to `.stats-bar`, because `WeekSummary.css` is component-local).

- [ ] **Step 1: Create `src/components/StatsBar.tsx`**

```tsx
import { minsToLabel } from "../lib/time.ts";
import "./StatsBar.css";

export function StatsBar({
	totalMins,
	entries,
	projectAgg,
	tagAgg,
}: {
	totalMins: number;
	entries: number;
	projectAgg: Array<{
		projectId: number;
		projectName: string;
		color: string;
		mins: number;
	}>;
	tagAgg: Array<{ tag: string; mins: number }>;
}) {
	const max = projectAgg.length ? projectAgg[0].mins : 0;
	return (
		<div className="stats-bar">
			<div className="stats-head">
				<span>
					Total <strong>{minsToLabel(totalMins)}</strong>
				</span>
				<span>
					Entries <strong>{entries}</strong>
				</span>
			</div>
			<div className="stats-bars">
				{projectAgg.map((p) => {
					const pct = max > 0 ? Math.min(100, (p.mins / max) * 100) : 0;
					return (
						<div className="bar-row" key={p.projectId}>
							<span className="lbl">{p.projectName.slice(0, 4)}</span>
							<div className="bar-track">
								<div
									className="bar-fill"
									style={{ width: `${pct}%`, background: p.color }}
								/>
							</div>
							<span className="bar-mins">{minsToLabel(p.mins)}</span>
						</div>
					);
				})}
			</div>
			<div className="stats-tags">
				{tagAgg.slice(0, 8).map((t) => (
					<span className="stat-tag" key={t.tag}>
						#{t.tag} {minsToLabel(t.mins)}
					</span>
				))}
			</div>
		</div>
	);
}
```

- [ ] **Step 2: Create `src/components/StatsBar.css`**

```css
.stats-bar {
	background: var(--graphite);
	border: 1px solid var(--graphite-light);
	border-radius: 8px;
	padding: 12px 14px;
	margin-bottom: 16px;
}

.stats-head {
	display: flex;
	gap: 18px;
	font-family: "IBM Plex Mono", monospace;
	font-size: 11px;
	text-transform: uppercase;
	letter-spacing: 1px;
	color: var(--slate);
	margin-bottom: 10px;
}

.stats-head strong {
	color: var(--text-hi);
	font-size: 13px;
	text-transform: none;
	letter-spacing: 0;
}

.stats-bars {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.stats-bar .bar-row {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 12px;
}

.stats-bar .bar-row .lbl {
	width: 40px;
	color: var(--text-dim);
	font-family: "IBM Plex Mono", monospace;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.stats-bar .bar-track {
	flex: 1;
	height: 7px;
	background: var(--graphite-light);
	border-radius: 4px;
	overflow: hidden;
}

.stats-bar .bar-fill {
	height: 100%;
	border-radius: 4px;
}

.stats-bar .bar-mins {
	width: 40px;
	text-align: right;
	font-family: "IBM Plex Mono", monospace;
	color: var(--text-dim);
}

.stats-tags {
	display: flex;
	flex-wrap: wrap;
	gap: 6px 14px;
	margin-top: 10px;
	padding-top: 10px;
	border-top: 1px dashed var(--graphite-light);
}

.stat-tag {
	font-family: "IBM Plex Mono", monospace;
	font-size: 11px;
	color: var(--text-dim);
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/components/StatsBar.tsx src/components/StatsBar.css
git commit -m "feat(history): add StatsBar"
```

---

### Task 7: `HistoryRow` (single-line row + in-place edit hook)

**Files:**
- Create: `src/components/HistoryRow.tsx`
- Create: `src/components/HistoryRow.css`

**Interfaces:**
- Consumes: `SegmentRow` type, `minsToLabel`, `toLocalHHMM`.
- Produces: `HistoryRow({ entry: SegmentRow; onEdit: () => void })`.
- Format: `Mon DD   HH:MM–HH:MM   project · task   #tag #tag +N   Xh Ym`. Tags capped at 3 visible; overflow as `+N` with `title` = full tag list.

- [ ] **Step 1: Create `src/components/HistoryRow.tsx`**

```tsx
import type { CSSProperties } from "react";
import { minsToLabel, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import "./HistoryRow.css";

const MON = [
	"Jan", "Feb", "Mar", "Apr", "May", "Jun",
	"Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function HistoryRow({
	entry,
	onEdit,
}: {
	entry: SegmentRow;
	onEdit: () => void;
}) {
	const d = new Date(entry.start_timestamp * 1000);
	const dateStr = `${MON[d.getMonth()]} ${d.getDate()}`;
	const mins = Math.max(
		0,
		Math.round((entry.end_timestamp - entry.start_timestamp) / 60),
	);
	const shown = entry.tags.slice(0, 3);
	const extra = entry.tags.length - shown.length;
	return (
		<div
			className="hrow"
			style={{ "--proj-color": entry.project_color } as CSSProperties}
			onClick={onEdit}
		>
			<span className="hrow-date">{dateStr}</span>
			<span className="hrow-time">
				{toLocalHHMM(entry.start_timestamp)}–{toLocalHHMM(entry.end_timestamp)}
			</span>
			<span className="hrow-pt">
				{entry.project_name}
				{entry.task_name ? ` · ${entry.task_name}` : ""}
			</span>
			<span className="hrow-tags">
				{shown.map((t) => (
					<span className="tag" key={t}>
						{t}
					</span>
				))}
				{extra > 0 && (
					<span className="tag tag-more" title={entry.tags.join(", ")}>
						+{extra}
					</span>
				)}
			</span>
			<span className="hrow-dur">{minsToLabel(mins)}</span>
		</div>
	);
}
```

- [ ] **Step 2: Create `src/components/HistoryRow.css`**

```css
.hrow {
	display: flex;
	align-items: center;
	gap: 12px;
	background: var(--panel);
	color: var(--ink);
	border-radius: 7px;
	padding: 8px 12px;
	margin-bottom: 6px;
	position: relative;
	cursor: pointer;
	transition: box-shadow 0.12s ease;
}

.hrow::before {
	content: "";
	position: absolute;
	left: -1px;
	top: 0;
	bottom: 0;
	width: 5px;
	background: var(--proj-color, var(--brass));
	border-radius: 7px 0 0 7px;
}

.hrow:hover {
	box-shadow: 0 0 0 1.5px var(--proj-color, var(--brass));
}

.hrow-date {
	font-family: "IBM Plex Mono", monospace;
	font-size: 11.5px;
	color: #6b6455;
	width: 52px;
	flex-shrink: 0;
}

.hrow-time {
	font-family: "IBM Plex Mono", monospace;
	font-size: 12px;
	color: #6b6455;
	width: 100px;
	flex-shrink: 0;
}

.hrow-pt {
	flex: 1;
	min-width: 0;
	font-size: 13px;
	font-weight: 500;
	white-space: nowrap;
	text-overflow: ellipsis;
	overflow: hidden;
}

.hrow-tags {
	display: flex;
	gap: 5px;
	flex-shrink: 0;
}

.hrow-tags .tag {
	background: #e4ddc9;
	color: #514b3e;
	font-family: "IBM Plex Mono", monospace;
	font-size: 10.5px;
	padding: 3px 8px;
	border-radius: 20px;
}

.hrow-tags .tag-more {
	background: #d6cdb6;
	color: #6b6455;
}

.hrow-dur {
	font-family: "Roboto Slab", serif;
	font-weight: 600;
	font-size: 14px;
	color: var(--ink);
	text-align: right;
	width: 56px;
	flex-shrink: 0;
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/components/HistoryRow.tsx src/components/HistoryRow.css
git commit -m "feat(history): add HistoryRow"
```

---

### Task 8: `FilterBar` — optional `projects` prop (Project group override)

`FilterBar` currently hardcodes `activeProjects` from the store for the Project chip group. To let archived chips appear in History when `showArchived` is on (spec §6), add an optional `projects` prop that overrides the store list **for the Project group only**; the Segment-tag / Project-tag groups are unaffected.

**Files:**
- Modify: `src/components/FilterBar.tsx`

**Interfaces:**
- Consumes: `Project` type (import), `useStore`.
- Produces: `FilterBar` gains optional `projects?: Project[]`; Project group uses `projects ?? activeProjects`.

- [ ] **Step 1: Add the import and prop**

In `src/components/FilterBar.tsx`, change the top import block from:

```ts
import { useStore } from "../lib/store.tsx";
import "./FilterBar.css";
```

to:

```ts
import { useStore } from "../lib/store.tsx";
import type { Project } from "../lib/types.ts";
import "./FilterBar.css";
```

- [ ] **Step 2: Accept the prop and use it for the Project group**

Change the `export function FilterBar({ ... }) {` signature to add `projects`:

```ts
export function FilterBar({
	projects,
	filterProjects,
	setFilterProjects,
	filterTags,
	setFilterTags,
	availableTags,
	filterProjectTags,
	setFilterProjectTags,
	availableProjectTags,
}: {
	projects?: Project[];
	filterProjects: Set<number>;
	setFilterProjects: (s: Set<number>) => void;
	filterTags: Set<string>;
	setFilterTags: (s: Set<string>) => void;
	availableTags: string[];
	filterProjectTags: Set<string>;
	setFilterProjectTags: (s: Set<string>) => void;
	availableProjectTags: string[];
}) {
	const { activeProjects } = useStore();
	const projectItems = (projects ?? activeProjects).map((p) => ({
		value: p.id,
		label: p.name,
		color: p.color,
	}));
```

Then in the same file, replace the `FilterChipGroup` Project invocation:

```tsx
			<FilterChipGroup
				label="Project"
				items={activeProjects.map((p) => ({
					value: p.id,
					label: p.name,
					color: p.color,
				}))}
				selected={filterProjects}
				onToggle={setFilterProjects}
			/>
```

with:

```tsx
			<FilterChipGroup
				label="Project"
				items={projectItems}
				selected={filterProjects}
				onToggle={setFilterProjects}
			/>
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes. `Main.tsx` calls `FilterBar` without `projects`, so it falls back to `activeProjects` — Today view unchanged.

- [ ] **Step 4: Commit**

```bash
git add src/components/FilterBar.tsx
git commit -m "feat(history): allow FilterBar Project group override"
```

---

### Task 9: `History` view — ranged fetch, chip filter state, archived toggle, refresh rules

**Files:**
- Create: `src/components/History.tsx`
- Create: `src/components/History.css`

**Interfaces:**
- Consumes: `getSegmentsByRange` (Task 2), `useStore`, `aggregateByProject` / `aggregateByTag` / `fromLocalDateInput` / `toLocalDateInput` / `weekBounds` (Task 1), `FilterBar` (Task 8), `DateRangeBar` (Task 5), `StatsBar` (Task 6), `HistoryRow` (Task 7), `EntryEditForm` (Task 3).
- Produces: `History({ view: "today" | "history" })`.
  - Holds `fromStr` / `toStr` (date strings, `""` = unbounded), `rangeSegments: SegmentRow[]`, three chip-filter sets, `showArchived` (default false), `editingId: number | "new" | null`.
  - Default first open: `fromStr = toLocalDateInput(weekBounds(now).start)`, `toStr = toLocalDateInput(now)` (one week → today, matching spec).
  - `refreshHistory = useCallback(async () => { if (view !== "history") return; query; setRangeSegments; }, [view, fromStr, toStr])`; `useEffect(() => { void refreshHistory(); }, [refreshHistory])` — so it runs on mount, on range change, and on tab-return (view toggled back to `"history"`).
  - Chip project list: `showArchived ? [...active, ...archived] : active`. Same set feeds `projectTagsById` and `availableProjectTags`. Archived-suppression predicate drops segments whose `project_id` is in `archivedIds` when `showArchived` is false.
  - Predicates (AND across groups, OR within): project group; segment-tag group; project-tag group (project's tags). Plus the archived suppression.
  - Stats from the **post-filter** set: `aggregateByProject`, `aggregateByTag`, `totalMins = sum((end-start)/60)`.
  - After a mutation the `EntryEditForm` calls `onMutated = () => refreshHistory()` (and internally `refresh()`); `onCancel = () => setEditingId(null)`.
  - `+ Add entry` sets `editingId = "new"`; the create form is rendered at the bottom of the list with `entry={null}`, `defaultProjectId = (filterProjects.size === 1 ? the sole filtered id : activeProjects[0]?.id)` and `defaultDate = fromStr ? fromLocalDateInput(fromStr) : now`.

- [ ] **Step 1: Create `src/components/History.tsx`**

```tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSegmentsByRange } from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import {
	aggregateByProject,
	aggregateByTag,
	fromLocalDateInput,
	toLocalDateInput,
	weekBounds,
} from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import { DateRangeBar } from "./DateRangeBar.tsx";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { HistoryRow } from "./HistoryRow.tsx";
import { StatsBar } from "./StatsBar.tsx";
import "./History.css";

const DAY = 86400;

export function History({ view }: { view: "today" | "history" }) {
	const { activeProjects, archivedProjects } = useStore();
	const [fromStr, setFromStr] = useState(() =>
		toLocalDateInput(weekBounds(new Date()).start),
	);
	const [toStr, setToStr] = useState(() =>
		toLocalDateInput(Math.floor(Date.now() / 1000)),
	);
	const [rangeSegments, setRangeSegments] = useState<SegmentRow[]>([]);
	const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
	const [filterTags, setFilterTags] = useState<Set<string>>(new Set());
	const [filterProjectTags, setFilterProjectTags] = useState<Set<string>>(
		new Set(),
	);
	const [showArchived, setShowArchived] = useState(false);
	const [editingId, setEditingId] = useState<number | "new" | null>(null);

	const refreshHistory = useCallback(async () => {
		if (view !== "history") return;
		const start = fromStr ? fromLocalDateInput(fromStr) : 0;
		const end = toStr ? fromLocalDateInput(toStr) + DAY : null;
		const rows = await getSegmentsByRange(start, end);
		setRangeSegments(rows);
	}, [view, fromStr, toStr]);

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

	const projectTagsById = useMemo(() => {
		const m = new Map<number, string[]>();
		for (const p of chipProjects) m.set(p.id, p.tags);
		return m;
	}, [chipProjects]);

	const availableProjectTags = useMemo(
		() => [...new Set(chipProjects.flatMap((p) => p.tags))].sort(),
		[chipProjects],
	);

	const availableSegmentTags = useMemo(() => {
		const s = new Set<string>();
		for (const e of rangeSegments) for (const t of e.tags) s.add(t);
		return [...s].sort();
	}, [rangeSegments]);

	const filtered = useMemo(() => {
		const archivedIds = new Set(archivedProjects.map((p) => p.id));
		return rangeSegments.filter(
			(e) =>
				(filterProjects.size === 0 || filterProjects.has(e.project_id)) &&
				(filterTags.size === 0 || e.tags.some((t) => filterTags.has(t))) &&
				(filterProjectTags.size === 0 ||
					(projectTagsById.get(e.project_id) ?? []).some((t) =>
						filterProjectTags.has(t),
					)) &&
				(showArchived || !archivedIds.has(e.project_id)),
		);
	}, [
		rangeSegments,
		filterProjects,
		filterTags,
		filterProjectTags,
		projectTagsById,
		showArchived,
		archivedProjects,
	]);

	const totalMins = filtered.reduce(
		(a, e) => a + (e.end_timestamp - e.start_timestamp) / 60,
		0,
	);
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
		void refreshHistory();
	}, [refreshHistory]);

	return (
		<div className="history">
			<DateRangeBar
				fromStr={fromStr}
				toStr={toStr}
				onFrom={setFromStr}
				onTo={setToStr}
				onPreset={(f, t) => {
					setFromStr(f);
					setToStr(t);
				}}
			/>
			<StatsBar
				totalMins={totalMins}
				entries={filtered.length}
				projectAgg={projectAgg}
				tagAgg={tagAgg}
			/>
			<div className="history-archived-toggle">
				<label>
					<input
						type="checkbox"
						checked={showArchived}
						onChange={(e) => setShowArchived(e.currentTarget.checked)}
					/>
					Show archived projects
				</label>
			</div>
			<FilterBar
				projects={chipProjects}
				filterProjects={filterProjects}
				setFilterProjects={setFilterProjects}
				filterTags={filterTags}
				setFilterTags={setFilterTags}
				availableTags={availableSegmentTags}
				filterProjectTags={filterProjectTags}
				setFilterProjectTags={setFilterProjectTags}
				availableProjectTags={availableProjectTags}
			/>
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
				{filterProjects.size === 0 &&
					filterTags.size === 0 &&
					filterProjectTags.size === 0 &&
					filtered.length === 0 &&
					editingId !== "new" && (
						<div className="empty-hint">No entries in this range.</div>
					)}
				{filtered.map((e) =>
					editingId === e.id ? (
						<EntryEditForm
							key={e.id}
							entry={e}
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
						onMutated={onMutated}
						onCancel={() => setEditingId(null)}
					/>
				)}
			</div>
		</div>
	);
}
```

- [ ] **Step 2: Create `src/components/History.css`**

```css
.history {
	display: flex;
	flex-direction: column;
}

.history-archived-toggle {
	margin-bottom: 12px;
	font-family: "IBM Plex Mono", monospace;
	font-size: 11.5px;
	color: var(--text-dim);
}

.history-archived-toggle label {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	cursor: pointer;
}

.history-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 10px;
}

.btn-add {
	background: var(--brass);
	color: var(--ink);
	border: none;
	padding: 6px 14px;
	border-radius: 6px;
	font-family: "Inter", sans-serif;
	font-weight: 600;
	font-size: 12.5px;
	cursor: pointer;
}

.btn-add:hover {
	background: var(--brass-dim);
	color: var(--text-hi);
}

.history-count {
	font-family: "IBM Plex Mono", monospace;
	font-size: 11px;
	color: var(--slate);
	text-transform: uppercase;
	letter-spacing: 1px;
}

.history-list .empty-hint {
	color: var(--text-dim);
	font-family: "IBM Plex Mono", monospace;
	font-size: 12px;
	padding: 10px 0;
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/components/History.tsx src/components/History.css
git commit -m "feat(history): add History view (range fetch, filter, stats, edit, create)"
```

---

### Task 10: Wire views into `App.tsx` + `App.css` hidden rule

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.css`

**Interfaces:**
- Produces: `Layout` holds `view: "today" | "history"` (default `"today"`), renders `ViewTabs` at the top of `.main`, then both view containers hidden-toggled; passes `view` to `History`.

- [ ] **Step 1: Update `src/App.tsx`**

Replace the contents of `src/App.tsx` with:

```tsx
import { useEffect, useState } from "react";
import "./App.css";
import { Header } from "./components/Header.tsx";
import { History } from "./components/History.tsx";
import { Main } from "./components/Main.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { ViewTabs } from "./components/ViewTabs.tsx";
import { StoreProvider, useStore } from "./lib/store.tsx";

function Layout() {
	const { activeProjects, openSegment, loading, error } = useStore();
	const [draftProjectId, setDraftProjectId] = useState<number | null>(null);
	const [view, setView] = useState<"today" | "history">("today");

	useEffect(() => {
		if (draftProjectId == null && activeProjects.length > 0) {
			setDraftProjectId(activeProjects[0].id);
		}
	}, [activeProjects, draftProjectId]);

	const selectedId = openSegment ? openSegment.project_id : draftProjectId;

	if (loading) {
		return (
			<div className="app">
				<div className="loading-banner">Loading…</div>
			</div>
		);
	}

	return (
		<div className="app">
			{error && <div className="error-banner">{error}</div>}
			<Header />
			<div className="layout">
				<Sidebar
					selectedProjectId={selectedId}
					onSelectProject={(id) => {
						if (!openSegment) setDraftProjectId(id);
					}}
				/>
				<div className="main">
					<ViewTabs view={view} onView={setView} />
					<div className="view view-today" hidden={view !== "today"}>
						<Main
							draftProjectId={draftProjectId}
							setDraftProjectId={setDraftProjectId}
						/>
					</div>
					<div className="view view-history" hidden={view !== "history"}>
						<History view={view} />
					</div>
				</div>
			</div>
		</div>
	);
}

export default function App() {
	return (
		<StoreProvider>
			<Layout />
		</StoreProvider>
	);
}
```

- [ ] **Step 2: Add the hidden rule to `src/App.css`**

Append to `src/App.css`:

```css
.view[hidden] {
	display: none !important;
}
```

- [ ] **Step 3: Verify the build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/App.tsx src/App.css
git commit -m "feat(history): mount Today + History views behind ViewTabs"
```

---

### Task 11: Final verification (build + Deno tests + manual smoke)

- [ ] **Step 1: Type-check + production build**

Run: `npm run build`
Expected: `tsc` reports no errors (no unused locals/params), `vite build` emits the bundle.

- [ ] **Step 2: Pure-helper tests**

Run: `deno test src/`
Expected: all `time.test.ts` tests pass (existing + the new `monthBounds`, date round-trip, `aggregateByProject`, `aggregateByTag` cases).

- [ ] **Step 3: Manual smoke against the test fixture**

Run: `npm run tauri dev` (requires the preloaded `0001_test_data.sql` fixture, which spans the last ~5 days).

Verify against the spec:
- On first open, the History tab is inactive; Today view unchanged (ActiveCard, today log, filters).
- Click **History**: default range = this week's Monday → today; rows appear (yesterday / 2 / 3 / 5 days ago) in descending order; the open segment (id 8, `end IS NULL`) is **not** shown.
- `StatsBar` shows `Total`, `Entries`, per-project bars scaled to the top project, and up to 8 `#tag` lines.
- Presets:
  - **Today** → only segments whose start is within today (may be empty if fixture's "today" has none — confirm the range, not the emptiness).
  - **Week** → back to Monday.
  - **Month** → spans 1st → last day of current month.
  - **All** → all fixture segments (the `-5 days` open one excluded; finished ones back to `-2/-3` days).
- Clicking a row swaps it in place to `EntryEditForm`; the **date** field shows the segment's date; editing start/end/project/task/tags and Save updates the row + sidebar + Today totals; the row reappears on Save.
- Delete (edit mode) removes the segment; row count + stats update.
- **+ Add entry** opens a create form with project = first active (or the sole filtered project if exactly one Project chip is selected), date = current `From` (or today if "All"), times `09:00`/`17:00`; creating a segment on an arbitrary past date inserts it, the list re-sorts, stats update, and the Today sidebar totals change accordingly.
- **Show archived projects** toggle: off by default → archived chips absent from the Project group and archived-project segments hidden; on → archived chips appear and those segments show.
- Switch to **Today** and back to **History**: filter + range state persists, and History re-fetches (tab-return rule) — confirm by mutating in Today (punch in/out) then returning to History and seeing the new segment.
- Chip filtering: OR within a group, AND across groups; an empty group passes all; "Clear filters ×" resets all three chip sets (but not the archived toggle or the range).

- [ ] **Step 4: Commit (if any small fixes were needed during smoke)**

Only if the smoke step surfaced fixes:

```bash
git add -A
git commit -m "fix(history): verification touch-ups"
```

---

## Self-review notes

- **Spec §1 (nav/mount):** Task 4 (ViewTabs) + Task 10 (App wiring, both views mounted, hidden toggle). ✓
- **Spec §2 (data layer):** Task 2 (`getSegmentsByRange`, `createSegment`); Task 1 helpers (`monthBounds`, `aggregateByProject`, `aggregateByTag` + the two date helpers needed by the date inputs). No store changes. ✓
- **Spec §3 (layout):** Task 9 assembles the five sections top→bottom (DateRangeBar, StatsBar, archived toggle + FilterBar, toolbar, list). The archived toggle is rendered as a small checkbox row above the FilterBar (spec groups it with FilterBar's "plus a showArchived toggle" — functionally equivalent; kept as its own row for clarity rather than mutating `FilterBar` further). ✓
- **Spec §4 (single-row + edit):** Task 7 (HistoryRow) + Task 9 (in-place `EntryEditForm` swap). ✓
- **Spec §5 (EntryEditForm changes):** Task 3 — date input always visible, optional `entry`, `defaultProjectId`, `defaultDate`, `onMutated`; `save()` builds `baselineDate` from the date input; create mode calls `createSegment`; Today view passes a real `entry` and is unaffected. ✓
- **Spec §6 (filtering):** Task 9 predicates mirror `Main.tsx`; archived suppression + `FilterBar` override (Task 8). ✓
- **Spec §7 (statistics):** Task 6 + Task 9 (post-filter aggregations). ✓
- **Spec §8 (files):** every new/modified file in the spec's table is covered; `FilterBar.tsx` modification is the one addition the spec implied ("if duplication … extract … default: keep inline") and is required for the archived-chips requirement. ✓
- **Testing:** pure helpers Deno-tested (Task 1); components build-verified + manually smoke-tested (Task 11). No new framework. ✓

Skipped : a shared `src/lib/filter.ts` (spec says extract only if duplication bites — Today and History predicates look similar but differ on the archived clause; not worth the indirection yet). Add when a third caller of the same predicate appears.