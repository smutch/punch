# Repeat This Entry — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "repeat this entry" button to each Today-log entry that starts a fresh running segment reusing the entry's project, task, and tags.

**Architecture:** UI-only wiring over two existing db functions (`punchIn` + `setSegmentTags`) and the store `refresh()`. No schema migration, no Rust command, no new db helper. The at-most-one-open-segment invariant stays enforced inside `punchIn`; the button is disabled in the UI whenever `openSegment != null`.

**Tech Stack:** React 19, TypeScript 5.8 (strict, `noUnusedLocals`/`noUnusedParameters`), Biome (tabs, double quotes), `@tauri-apps/plugin-sql`.

## Global Constraints

- TypeScript strict; no unused locals/params or `tsc` fails. `*.test.ts` excluded from tsc.
- Tabs for indent, double quotes for strings (Biome).
- One CSS file per component; design tokens are CSS custom properties on `:root` in `App.css`.
- Frontend-direct DB access via `plugin-sql`; no new Rust command.
- Verify with `deno task check` (Biome) and `deno task build` (tsc) after changes.

---

### Task 1: Add the repeat button to `EntryItem`

**Files:**
- Modify: `src/components/EntryItem.tsx`
- Modify: `src/components/EntryItem.css`

**Interfaces:**
- Consumes: `SegmentRow` (from `src/lib/types.ts`).
- Produces: `EntryItem` now accepts two new props: `running: boolean` and `onRepeat: (entry: SegmentRow) => void`.

- [ ] **Step 1: Extend `EntryItem` props and render the button**

Replace `src/components/EntryItem.tsx` with:

```tsx
import type { CSSProperties } from "react";
import { minsToLabel, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import "./EntryItem.css";

export function EntryItem({
	entry,
	onEdit,
	running,
	onRepeat,
}: {
	entry: SegmentRow;
	onEdit: () => void;
	running: boolean;
	onRepeat: (entry: SegmentRow) => void;
}) {
	return (
		<div
			className="stub"
			style={{ "--proj-color": entry.project_color } as CSSProperties}
			onClick={onEdit}
		>
			<div className="stub-notch" />
			<div className="stub-main">
				<div className="stub-task">{entry.task_name || "(no task noted)"}</div>
				<div className="stub-proj">{entry.project_name}</div>
				{entry.tags.length > 0 && (
					<div className="stub-tags">
						{entry.tags.map((t) => (
							<span className="pill pill--seg" key={t}>
								{t}
							</span>
						))}
					</div>
				)}
			</div>
			<button
				type="button"
				className="stub-repeat"
				title="Start a new entry from this one"
				disabled={running}
				onClick={(e) => {
					e.stopPropagation();
					onRepeat(entry);
				}}
			>
				↻
			</button>
			<div className="stub-time">
				{toLocalHHMM(entry.start_timestamp)}–{toLocalHHMM(entry.end_timestamp)}
			</div>
			<div className="stub-dur">
				{minsToLabel((entry.end_timestamp - entry.start_timestamp) / 60)}
			</div>
		</div>
	);
}
```

- [ ] **Step 2: Add the button styles**

Append to `src/components/EntryItem.css`:

```css
.stub-repeat {
	font-family: "Roboto Slab", serif;
	font-size: 16px;
	line-height: 1;
	color: var(--proj-color, var(--brass));
	background: #fff;
	border: 1px solid var(--panel-edge);
	border-radius: 6px;
	padding: 4px 8px;
	cursor: pointer;
	flex-shrink: 0;
	transition: box-shadow 0.12s ease, opacity 0.12s ease;
}

.stub-repeat:hover:not(:disabled) {
	box-shadow: 0 0 0 1.5px var(--proj-color, var(--brass));
}

.stub-repeat:disabled {
	opacity: 0.3;
	cursor: not-allowed;
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/EntryItem.tsx src/components/EntryItem.css
git commit -m "feat: repeat button on Today entry rows"
```

---

### Task 2: Wire the repeat handler in `EntryList`

**Files:**
- Modify: `src/components/EntryList.tsx`

**Interfaces:**
- Consumes: `useStore` for `openSegment` and `refresh`; `punchIn` and `setSegmentTags` from `src/lib/db.ts`; `SegmentRow` from `src/lib/types.ts`.
- Produces: `EntryList` computes `running = openSegment != null` and passes `running` + `onRepeat` to each `EntryItem`. `onEdit` wiring unchanged.

- [ ] **Step 1: Import db functions and read store state**

Replace `src/components/EntryList.tsx` with:

```tsx
import { useState } from "react";
import { punchIn, setSegmentTags } from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import type { SegmentRow } from "../lib/types.ts";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { EntryItem } from "./EntryItem.tsx";
import "./EntryList.css";

export function EntryList({ segments }: { segments: SegmentRow[] }) {
	const { todaySegments, openSegment, refresh } = useStore();
	const [editingId, setEditingId] = useState<number | null>(null);
	const running = openSegment != null;

	async function repeat(entry: SegmentRow) {
		try {
			const id = await punchIn(entry.project_id, entry.task_id);
			if (entry.tags.length) await setSegmentTags(id, entry.tags);
			await refresh();
		} catch {
			await refresh();
		}
	}

	if (todaySegments.length === 0) {
		return (
			<div className="empty-hint">
				No entries yet — punch in above to start your first one.
			</div>
		);
	}

	if (segments.length === 0) {
		return (
			<div className="empty-hint">No entries match the current filters.</div>
		);
	}

	return (
		<div>
			{segments.map((e) =>
				editingId === e.id ? (
					<EntryEditForm
						key={e.id}
						entry={e}
						onCancel={() => setEditingId(null)}
					/>
				) : (
					<EntryItem
						key={e.id}
						entry={e}
						onEdit={() => setEditingId(e.id)}
						running={running}
						onRepeat={repeat}
					/>
				),
			)}
		</div>
	);
}
```

- [ ] **Step 2: Verify lint + build**

Run: `deno task check && deno task build`
Expected: Biome passes, tsc passes (no unused vars).

- [ ] **Step 3: Commit**

```bash
git add src/components/EntryList.tsx
git commit -m "feat: wire repeat handler in Today entry list"
```

---

### Task 3: Manual smoke verification

- [ ] **Start the app:** `just` (alias for `deno task tauri dev`).

- [ ] **With no segment running**, click the `↻` button on a Today entry that has a task and tags.
Expected: `ActiveCard` switches to running state showing the same project, task, and tags.

- [ ] **Punch out**, observe Today list: the new entry appears as a separate row with the same project/task/tags, alongside the original.

- [ ] **While a segment is running**, verify every `↻` button is disabled (greyed out, not clickable).

- [ ] **Stop the dev server** when done.

---

## Self-Review

**Spec coverage:**
- Button in `EntryItem` with `stopPropagation` + `disabled` on running → Task 1.
- `EntryList` reads `openSegment`, computes `running`, adds `repeat` handler → Task 2.
- Reuses `punchIn` + `setSegmentTags` + `refresh`, no new db helper, no migration, no Rust command → confirmed in Task 2 imports.
- Edge cases (deleted task → NULL task_id, archived project, race → catch + refresh) → covered by `punchIn` behavior + the try/catch in `repeat`.
- Manual smoke covering the spec's edge cases → Task 3.

**Placeholder scan:** none. All code blocks complete.

**Type consistency:** `running: boolean` and `onRepeat: (entry: SegmentRow) => void` match between Task 1's `EntryItem` props and Task 2's `EntryList` usage.