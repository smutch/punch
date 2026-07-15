# Project Tags: Filter, Edit, Display — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make project tags fully usable — filter today's log by project tag, edit project name/color/tags inline in the sidebar, and display project tags in the narrow sidebar without overflow.

**Architecture:** No schema/migration changes (`tag` + `project_tag` already exist). Two new typed DB functions in `db.ts` mirror the existing segment-tag pattern (`ensureTag`/`normalizeTag`). Filtering is derived client-side from store data already loaded by `listProjects`. Editing is inline-expand in `ProjectList`, reusing the ActiveCard tag-combobox pattern as local state. Tag display becomes a two-line row layout.

**Tech Stack:** React 19, TypeScript 5.8 strict, `@tauri-apps/plugin-sql` (SQLite), plain CSS, Vite 7.

## Global Constraints

- TypeScript strict mode with `noUnusedLocals` and `noUnusedParameters` — every declared local/param must be used or the build fails. `*.test.ts` are excluded from the tsc build.
- Tabs for indent, double quotes for strings (Biome config). No semicolons not already present — match surrounding code (this codebase uses no semicolons at line ends).
- Frontend talks to SQLite only via typed functions in `src/lib/db.ts`; no new Rust commands.
- One component `.tsx` + one `.css` per component; design tokens are CSS custom properties on `:root` in `App.css`.
- At most one open segment exists at a time (existing invariant; untouched here).
- No new npm dependencies.
- Verification command after each task: `npm run build` (runs `tsc && vite build`). There is no component test runner; the project's test convention is Deno tests for pure helpers in `src/lib/*.test.ts`, and this feature follows the existing untested-component convention (per spec). Final task adds a pure, Deno-tested helper as the regression net the spec flagged as optional-but-natural.

---

## File Structure

| File | Role |
|------|------|
| `src/lib/db.ts` | Add `updateProject`, `setProjectTags` (reuse `ensureTag`/`normalizeTag`) |
| `src/lib/project-filter.ts` (new) | Pure `matchProjectTags` predicate — the one Deno-tested helper |
| `src/lib/project-filter.test.ts` (new) | Deno tests for `matchProjectTags` |
| `src/components/Main.tsx` | Derive `availableProjectTags` + `projectTagsById`; new filter state/prop; extended predicate; segment-tag chip source → today's segments |
| `src/components/FilterBar.tsx` | New "Project tag" group; rename "Tag" → "Segment tag"; clear button clears project-tag set |
| `src/components/ProjectList.tsx` | ✎ affordance; `editingId` state; inline editor (name, color, tag combobox reused from ActiveCard); two-line row layout |
| `src/components/ProjectList.css` | `.project-item` column flex; `.project-item-row1`; `.project-tags` wrap row; editor styling (reuse `.add-project-form` + `.tag`) |

---

### Task 1: Data layer — `updateProject` and `setProjectTags`

**Files:**
- Modify: `src/lib/db.ts` (append after `setSegmentTags`)

**Interfaces:**
- Consumes: existing `ensureTag`, `normalizeTag` in `db.ts`.
- Produces:
  - `updateProject(id: number, input: { name: string; color: string }): Promise<void>` — throws if `rowsAffected === 0`.
  - `setProjectTags(projectId: number, tagNames: string[]): Promise<void>` — mirrors `setSegmentTags`.

- [ ] **Step 1: Add `updateProject` and `setProjectTags` to `db.ts`**

Append to the end of `src/lib/db.ts`:

```ts
export async function updateProject(
	id: number,
	input: { name: string; color: string },
): Promise<void> {
	const conn = await db();
	const res = await conn.execute(
		"UPDATE project SET name = ?, color = ? WHERE id = ?;",
		[input.name.trim(), input.color, id],
	);
	if (res.rowsAffected === 0) {
		throw new Error("Project not found.");
	}
}

export async function setProjectTags(
	projectId: number,
	tagNames: string[],
): Promise<void> {
	const conn = await db();
	await conn.execute("DELETE FROM project_tag WHERE project_id = ?;", [
		projectId,
	]);
	for (const raw of tagNames) {
		const norm = normalizeTag(raw);
		if (!norm) continue;
		const tagId = await ensureTag(norm);
		await conn.execute(
			"INSERT OR IGNORE INTO project_tag (project_id, tag_id) VALUES (?, ?);",
			[projectId, tagId],
		);
	}
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `npm run build`
Expected: build succeeds (new exports are unused so far — strict mode does not flag unused exports, only unused locals/params).

- [ ] **Step 3: Commit**

```bash
git add src/lib/db.ts
git commit -m "feat(db): add updateProject and setProjectTags"
```

---

### Task 2: Two-line tag display layout in `ProjectList`

**Files:**
- Modify: `src/components/ProjectList.tsx` (the `item` function)
- Modify: `src/components/ProjectList.css` (`.project-item`, add `.project-item-row1`, `.project-tags`)

**Interfaces:**
- Consumes: existing `Project` shape (`p.tags: string[]`), existing `.tag` CSS class.
- Produces: visual only — no new exports. Row becomes column flex; line 1 = dot·name·hrs·✎·archive (✎ added in Task 3), line 2 = wrapped tag pills. This task removes tags from line 1 and renders them on line 2.

- [ ] **Step 1: Restructure the row JSX in `item`**

In `src/components/ProjectList.tsx`, replace the body of `function item(p: Project)` with a two-line layout. Replace the whole `return (...)` block inside `item`:

```tsx
		return (
			<li
				key={p.id}
				className={`project-item${isActive ? " active" : ""}`}
				onClick={() => onSelectProject(p.id)}
			>
				<div className="project-item-row1">
					<span className="dot" style={{ background: p.color }} />
					<span className="name">{p.name}</span>
					<span className="hrs">{minsToLabel(minsFor(todayTotals, p.id))}</span>
					<button
						className="archive-toggle"
						type="button"
						title={p.archived_at == null ? "Archive project" : "Restore project"}
						onClick={(e) => {
							e.stopPropagation();
							void toggleArchive(p);
						}}
					>
						{p.archived_at == null ? "×" : "↺"}
					</button>
				</div>
				{p.tags.length > 0 && (
					<div className="project-tags">
						{p.tags.map((tag) => (
							<span className="tag" key={`${p.id}-${tag}`}>
								#{tag}
							</span>
						))}
					</div>
				)}
			</li>
		);
```

Note: tags are removed from line 1 (previously between `.name` and `.hrs`); the ✎ button is added in Task 3.

- [ ] **Step 2: Update `ProjectList.css`**

In `src/components/ProjectList.css`, replace the existing `.project-item` block:

```css
.project-item {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 11px 12px;
	cursor: pointer;
	border-bottom: 1px solid var(--graphite-light);
	font-size: 14px;
	transition: background 0.15s ease;
}
```

with:

```css
.project-item {
	display: flex;
	flex-direction: column;
	gap: 0;
	padding: 11px 12px;
	cursor: pointer;
	border-bottom: 1px solid var(--graphite-light);
	font-size: 14px;
	transition: background 0.15s ease;
}

.project-item-row1 {
	display: flex;
	align-items: center;
	gap: 10px;
	width: 100%;
}

.project-tags {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
	margin-top: 6px;
}
```

The existing `.dot`, `.name`, `.hrs`, `.tag`, `.archive-toggle` rules stay unchanged. `.project-item .name { flex: 1; }` still applies (line 1 now owns `.name`). `.project-item .tag` rule stays; the pills wrap on line 2.

- [ ] **Step 3: Verify build**

Run: `npm run build`
Expected: success.

- [ ] **Step 4: Commit**

```bash
git add src/components/ProjectList.tsx src/components/ProjectList.css
git commit -m "feat(project-list): two-line row with wrapping tag pills"
```

---

### Task 3: Inline project editor scaffold (name + color + Save/Cancel)

**Files:**
- Modify: `src/components/ProjectList.tsx`

**Interfaces:**
- Consumes: `updateProject` from `db.ts` (Task 1), existing `SWATCHES`, `refresh` from store.
- Produces: `editingId` state + ✎ button + editor block (without tag combobox yet — added in Task 4). The editor block replaces both row lines when `editingId === p.id`.

- [ ] **Step 1: Add `editingId` state and import**

In `src/components/ProjectList.tsx`, update the import from `db.ts`:

```ts
import { archiveProject, createProject, updateProject } from "../lib/db.ts";
```

Add state inside `ProjectList` (after the `const [color, setColor] = useState(SWATCHES[0]);` line):

```ts
	const [editingId, setEditingId] = useState<number | null>(null);
	const [editName, setEditName] = useState("");
	const [editColor, setEditColor] = useState(SWATCHES[0]);
```

- [ ] **Step 2: Add `editProject` and `cancelEdit` helpers**

Add these functions inside `ProjectList` (after `toggleArchive`):

```ts
	function startEdit(p: Project) {
		setEditingId(p.id);
		setEditName(p.name);
		setEditColor(p.color);
	}

	async function saveEdit(id: number) {
		if (!editName.trim()) {
			setEditingId(null);
			return;
		}
		await updateProject(id, { name: editName, color: editColor });
		setEditingId(null);
		await refresh();
	}
```

- [ ] **Step 3: Add the ✎ button to line 1 and branch to the editor**

In the `item` function, modify the `return` so that when `editingId === p.id` it renders the editor block instead of the normal row. Replace the entire `return (...)` block inside `item` with:

```tsx
		if (editingId === p.id) {
			return (
				<li
					key={p.id}
					className={`project-item editing${isActive ? " active" : ""}`}
					onClick={() => onSelectProject(p.id)}
				>
					<input
						autoFocus
						type="text"
						placeholder="Project name"
						value={editName}
						onChange={(e) => setEditName(e.currentTarget.value)}
						onClick={(e) => e.stopPropagation()}
					/>
					<div className="swatches">
						{SWATCHES.map((s) => (
							<button
								key={s}
								type="button"
								className={`swatch${s === editColor ? " selected" : ""}`}
								style={{ background: s }}
								onClick={(e) => {
									e.stopPropagation();
									setEditColor(s);
								}}
								aria-label={`color ${s}`}
							/>
						))}
					</div>
					<div className="add-actions">
						<button
							type="button"
							className="btn-save"
							onClick={(e) => {
								e.stopPropagation();
								void saveEdit(p.id);
							}}
						>
							Save
						</button>
						<button
							type="button"
							className="btn-cancel"
							onClick={(e) => {
								e.stopPropagation();
								setEditingId(null);
							}}
						>
							Cancel
						</button>
					</div>
				</li>
			);
		}
		return (
			<li
				key={p.id}
				className={`project-item${isActive ? " active" : ""}`}
				onClick={() => onSelectProject(p.id)}
			>
				<div className="project-item-row1">
					<span className="dot" style={{ background: p.color }} />
					<span className="name">{p.name}</span>
					<span className="hrs">{minsToLabel(minsFor(todayTotals, p.id))}</span>
					<button
						className="archive-toggle"
						type="button"
						title={p.archived_at == null ? "Archive project" : "Restore project"}
						onClick={(e) => {
							e.stopPropagation();
							void toggleArchive(p);
						}}
					>
						{p.archived_at == null ? "×" : "↺"}
					</button>
					<button
						className="archive-toggle edit-toggle"
						type="button"
						title="Edit project"
						onClick={(e) => {
							e.stopPropagation();
							startEdit(p);
						}}
					>
						✎
					</button>
				</div>
				{p.tags.length > 0 && (
					<div className="project-tags">
						{p.tags.map((tag) => (
							<span className="tag" key={`${p.id}-${tag}`}>
								#{tag}
							</span>
						))}
					</div>
				)}
			</li>
		);
```

Notes:
- The ✎ button uses the existing `.archive-toggle` class so it inherits styling; the extra `.edit-toggle` class is a hook in case per-button spacing is needed later (no CSS required now).
- The editor block reuses `.add-project-form`-adjacent classes (`.swatches`, `.swatch`, `.add-actions`, `.btn-save`, `.btn-cancel`) already styled in `ProjectList.css`.

- [ ] **Step 4: Add minimal `.project-item.editing` styling**

Append to `src/components/ProjectList.css`:

```css
.project-item.editing {
	display: flex;
	flex-direction: column;
	gap: 8px;
	background: var(--graphite-light);
}

.project-item.editing input {
	font-family: "Inter", sans-serif;
	font-size: 14px;
	padding: 8px 10px;
	border-radius: 6px;
	border: 1px solid var(--panel-edge);
	background: #fff;
	color: var(--ink);
}

.edit-toggle {
	margin-left: 2px;
}
```

(Reuses the `.add-project-form` input styling rules verbatim so the editor matches the "add project" form.)

- [ ] **Step 5: Verify build**

Run: `npm run build`
Expected: success.

- [ ] **Step 6: Commit**

```bash
git add src/components/ProjectList.tsx src/components/ProjectList.css
git commit -m "feat(project-list): inline name + color editor with ✎ affordance"
```

---

### Task 4: Tag combobox in the inline editor

**Files:**
- Modify: `src/components/ProjectList.tsx`

**Interfaces:**
- Consumes: `setProjectTags` from `db.ts` (Task 1), `store.allTags` for suggestions, ActiveCard's tag-combobox pattern (the `filteredTags`/`addTagByName`/`removeTag`/keydown logic in `ActiveCard.tsx`).
- Produces: editor now also edits project tags. Save calls `setProjectTags(p.id, editTags)`.

- [ ] **Step 1: Add editor tag state**

Update the `db.ts` import to include `setProjectTags`:

```ts
import {
	archiveProject,
	createProject,
	setProjectTags,
	updateProject,
} from "../lib/db.ts";
```

Add `useMemo` to the React import at the top of the file:

```ts
import { useMemo, useState, type FormEvent } from "react";
```

Inside `ProjectList`, after the `editColor` state from Task 3, add:

```ts
	const [editTags, setEditTags] = useState<string[]>([]);
	const [editTagDraft, setEditTagDraft] = useState("");
	const [editTagOpen, setEditTagOpen] = useState(false);
	const [editTagHighlight, setEditTagHighlight] = useState(-1);
```

- [ ] **Step 2: Seed tag state in `startEdit` and reset in `cancelEdit`**

Update `startEdit` to also seed tags:

```ts
	function startEdit(p: Project) {
		setEditingId(p.id);
		setEditName(p.name);
		setEditColor(p.color);
		setEditTags([...p.tags]);
		setEditTagDraft("");
		setEditTagOpen(false);
		setEditTagHighlight(-1);
	}
```

- [ ] **Step 3: Add tag-combobox helpers**

Add these inside `ProjectList` (after `saveEdit`):

```ts
	const filteredEditTags = useMemo(() => {
		const q = editTagDraft.trim().toLowerCase();
		const unused = allTags.filter((t) => !editTags.includes(t));
		if (!q) return unused;
		return unused.filter((t) => t.toLowerCase().includes(q));
	}, [allTags, editTags, editTagDraft]);

	function addEditTag(name: string) {
		const norm = name.trim().toLowerCase();
		if (!norm || editTags.includes(norm)) {
			setEditTagDraft("");
			setEditTagOpen(false);
			return;
		}
		setEditTags([...editTags, norm]);
		setEditTagDraft("");
		setEditTagOpen(false);
	}

	function removeEditTag(i: number) {
		setEditTags(editTags.filter((_, idx) => idx !== i));
	}
```

`allTags` comes from `useStore()` — extend the existing destructure:

```ts
	const {
		activeProjects,
		archivedProjects,
		todayTotals,
		allTags,
		refresh,
	} = useStore();
```

Add an effect to reset highlight when the suggestion set changes. Requires importing `useEffect`:

```ts
import { useEffect, useMemo, useState, type FormEvent } from "react";
```

and inside the component:

```ts
	useEffect(() => {
		setEditTagHighlight(-1);
	}, [editTagDraft, allTags, editTags]);
```

- [ ] **Step 4: Wire `setProjectTags` into `saveEdit`**

Update `saveEdit`:

```ts
	async function saveEdit(id: number) {
		if (!editName.trim()) {
			setEditingId(null);
			return;
		}
		await updateProject(id, { name: editName, color: editColor });
		await setProjectTags(id, editTags);
		setEditingId(null);
		await refresh();
	}
```

- [ ] **Step 5: Render the tag row inside the editor block**

In the `item` function's `editingId === p.id` branch (from Task 3), insert the tag row JSX between the `.swatches` div and the `.add-actions` div:

```tsx
					<div className="tag-row">
						{editTags.map((t, i) => (
							<span className="tag" key={`${t}-${i}`}>
								{t}
								<button
									type="button"
									onClick={(e) => {
										e.stopPropagation();
										removeEditTag(i);
									}}
								>
									×
								</button>
							</span>
						))}
						<div className="tag-input-wrap">
							<input
								className="tag-input"
								type="text"
								placeholder="+ add tag, press Enter"
								value={editTagDraft}
								onClick={(e) => e.stopPropagation()}
								onChange={(e) => {
									setEditTagDraft(e.currentTarget.value);
									setEditTagOpen(true);
								}}
								onFocus={() => setEditTagOpen(true)}
								onBlur={() => setEditTagOpen(false)}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										e.stopPropagation();
										if (
											editTagOpen &&
											editTagHighlight >= 0 &&
											filteredEditTags[editTagHighlight]
										) {
											addEditTag(filteredEditTags[editTagHighlight]);
										} else {
											addEditTag(editTagDraft);
										}
									} else if (e.key === "ArrowDown") {
										e.preventDefault();
										if (!editTagOpen) setEditTagOpen(true);
										setEditTagHighlight((h) =>
											Math.min(h + 1, filteredEditTags.length - 1),
										);
									} else if (e.key === "ArrowUp") {
										e.preventDefault();
										setEditTagHighlight((h) => Math.max(h - 1, -1));
									} else if (e.key === "Escape") {
										setEditTagOpen(false);
									}
								}}
							/>
							{editTagOpen && filteredEditTags.length > 0 && (
								<ul className="tag-dropdown">
									{filteredEditTags.map((t, i) => (
										<li
											key={t}
											className={editTagHighlight === i ? "highlighted" : ""}
											onMouseDown={(e) => e.preventDefault()}
											onClick={(e) => {
												e.stopPropagation();
												addEditTag(t);
											}}
										>
											{t}
										</li>
									))}
								</ul>
							)}
						</div>
					</div>
```

These classes (`.tag-row`, `.tag`, `.tag-input-wrap`, `.tag-input`, `.tag-dropdown`, `.highlighted`) are defined in `ActiveCard.css`, which is already loaded by `ActiveCard`. They are global class names, so they style the editor's tag input identically to ActiveCard's. No new CSS is needed in `ProjectList.css`.

- [ ] **Step 6: Verify build**

Run: `npm run build`
Expected: success. Confirm `setProjectTags`, `useMemo`, `useEffect`, `allTags` are all referenced (strict/noUnusedLocals would otherwise fail).

- [ ] **Step 7: Commit**

```bash
git add src/components/ProjectList.tsx
git commit -m "feat(project-list): tag combobox in inline editor"
```

---

### Task 5: Pure `matchProjectTags` helper + Deno test

**Files:**
- Create: `src/lib/project-filter.ts`
- Create: `src/lib/project-filter.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `matchProjectTags(projectId, filterProjectTags, projectTagsById): boolean` — the predicate used by `Main.tsx` in Task 7. Signature:

```ts
export function matchProjectTags(
	projectId: number,
	filterProjectTags: Set<string>,
	projectTagsById: Map<number, string[]>,
): boolean
```

Returns `true` when the filter is empty OR the project's tags intersect the filter set.

- [ ] **Step 1: Write the failing test**

Create `src/lib/project-filter.test.ts`:

```ts
import { assert } from "jsr:@std/assert";
import { matchProjectTags } from "./project-filter.ts";

Deno.test("matchProjectTags: empty filter passes", () => {
	const byId = new Map<number, string[]>([[1, ["alpha", "beta"]]]);
	assert(
		matchProjectTags(1, new Set<string>(), byId),
	);
});

Deno.test("matchProjectTags: hit when project tag in filter", () => {
	const byId = new Map<number, string[]>([[1, ["alpha", "beta"]]]);
	assert(
		matchProjectTags(1, new Set(["beta"]), byId),
	);
});

Deno.test("matchProjectTags: miss when no overlap", () => {
	const byId = new Map<number, string[]>([[1, ["alpha", "beta"]]]);
	assert(
		!matchProjectTags(1, new Set(["gamma"]), byId),
	);
});

Deno.test("matchProjectTags: project with no tags misses", () => {
	const byId = new Map<number, string[]>([]);
	assert(
		!matchProjectTags(99, new Set(["alpha"]), byId),
	);
});

Deno.test("matchProjectTags: project mapped to empty array misses", () => {
	const byId = new Map<number, string[]>([[1, []]]);
	assert(
		!matchProjectTags(1, new Set(["alpha"]), byId),
	);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `deno test src/lib/project-filter.test.ts`
Expected: FAIL — module `./project-filter.ts` not found / `matchProjectTags` is not a function.

- [ ] **Step 3: Write the implementation**

Create `src/lib/project-filter.ts`:

```ts
export function matchProjectTags(
	projectId: number,
	filterProjectTags: Set<string>,
	projectTagsById: Map<number, string[]>,
): boolean {
	if (filterProjectTags.size === 0) return true;
	const tags = projectTagsById.get(projectId) ?? [];
	return tags.some((t) => filterProjectTags.has(t));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `deno test src/lib/project-filter.test.ts`
Expected: 5 tests pass.

- [ ] **Step 5: Verify the tsc build still passes (test file is excluded)**

Run: `npm run build`
Expected: success. (`*.test.ts` are excluded from tsc per tsconfig; the new `project-filter.ts` has no unused locals.)

- [ ] **Step 6: Commit**

```bash
git add src/lib/project-filter.ts src/lib/project-filter.test.ts
git commit -m "feat(filter): pure matchProjectTags helper with tests"
```

---

### Task 6: FilterBar — rename Tag group, add Project tag group, extend clear

**Files:**
- Modify: `src/components/FilterBar.tsx`

**Interfaces:**
- Consumes: new props `filterProjectTags: Set<string>`, `setFilterProjectTags`, `availableProjectTags: string[]` (all wired in Task 7).
- Produces: FilterBar renders three chip groups: "Project", "Segment tag" (renamed from "Tag", chips come from `availableTags` which Task 7 re-scopes to today's segments), "Project tag" (new, chips from `availableProjectTags`). The clear button clears all three sets.

- [ ] **Step 1: Update FilterBar props and destructure**

Replace the `FilterBar` function signature and props destructure in `src/components/FilterBar.tsx`:

```tsx
export function FilterBar({
	filterProjects,
	setFilterProjects,
	filterTags,
	setFilterTags,
	availableTags,
	filterProjectTags,
	setFilterProjectTags,
	availableProjectTags,
}: {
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
	const anyActive =
		filterProjects.size > 0 ||
		filterTags.size > 0 ||
		filterProjectTags.size > 0;
```

- [ ] **Step 2: Rename the Tag group and add the Project tag group**

Replace the existing "Tag" `<div className="filter-group">…</div>` block (the second group) with two groups. The full JSX from after the Project group's closing `</div>` through the `{anyActive && …}` block becomes:

```tsx
			<div className="filter-group">
				<span className="filter-label">Segment tag</span>
				{availableTags.length === 0 ? (
					<span className="filter-label none">none yet</span>
				) : (
					availableTags.map((t) => {
						const on = filterTags.has(t);
						return (
							<button
								key={t}
								type="button"
								className={`chip-filter${on ? " active" : ""}`}
								onClick={() => {
									const next = new Set(filterTags);
									if (on) next.delete(t);
									else next.add(t);
									setFilterTags(next);
								}}
							>
								#{t}
							</button>
						);
					})
				)}
			</div>
			<div className="filter-group">
				<span className="filter-label">Project tag</span>
				{availableProjectTags.length === 0 ? (
					<span className="filter-label none">none yet</span>
				) : (
					availableProjectTags.map((t) => {
						const on = filterProjectTags.has(t);
						return (
							<button
								key={t}
								type="button"
								className={`chip-filter${on ? " active" : ""}`}
								onClick={() => {
									const next = new Set(filterProjectTags);
									if (on) next.delete(t);
									else next.add(t);
									setFilterProjectTags(next);
								}}
							>
								#{t}
							</button>
						);
					})
				)}
			</div>
```

- [ ] **Step 3: Extend the clear button to clear all three sets**

Replace the `{anyActive && (...)}` block:

```tsx
			{anyActive && (
				<button
					type="button"
					className="filter-clear"
					onClick={() => {
						setFilterProjects(new Set());
						setFilterTags(new Set());
						setFilterProjectTags(new Set());
					}}
				>
					Clear filters ×
				</button>
			)}
```

- [ ] **Step 4: Verify build**

Run: `npm run build`
Expected: FAIL — `Main.tsx` (Task 7) does not yet pass the new props. That is expected; this task is incomplete until Task 7 lands. To get a green build checkpoint, complete Task 7 before re-running `npm run build`. Do **not** commit a broken build in isolation; instead stage both tasks' changes together if committing sequentially.

Since Task 6 and Task 7 are tightly coupled (FilterBar's new props must be supplied by Main), the commit for this task is deferred to the end of Task 7.

- [ ] **Step 5: Do not commit yet** — proceed to Task 7.

---

### Task 7: Main — derive tag data, wire project-tag filter, rescope segment-tag chips

**Files:**
- Modify: `src/components/Main.tsx`

**Interfaces:**
- Consumes: `matchProjectTags` from `src/lib/project-filter.ts` (Task 5), `store.activeProjects` + `store.archivedProjects` + `store.todaySegments` + `store.allTags`, new FilterBar props from Task 6.
- Produces: Main passes `availableTags` (now scoped to today's segments), `availableProjectTags`, `filterProjectTags` state, and `projectTagsById` (used internally by the predicate).

- [ ] **Step 1: Add imports and project-tag filter state**

At the top of `src/components/Main.tsx`, add the import:

```ts
import { matchProjectTags } from "../lib/project-filter.ts";
```

Inside `Main`, replace the existing store destructure and filter state:

```ts
	const { todaySegments, allTags, openSegment } = useStore();
	const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
	const [filterTags, setFilterTags] = useState<Set<string>>(new Set());
```

with:

```ts
	const {
		activeProjects,
		archivedProjects,
		todaySegments,
		openSegment,
	} = useStore();
	const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
	const [filterTags, setFilterTags] = useState<Set<string>>(new Set());
	const [filterProjectTags, setFilterProjectTags] = useState<Set<string>>(
		new Set(),
	);
```

(`allTags` is no longer used by Main directly — segment-tag chips are now derived from `todaySegments`; do not destructure `allTags` here or strict `noUnusedLocals` fails.)

- [ ] **Step 2: Derive `availableProjectTags`, `projectTagsById`, and scoped `availableTags`**

Add these `useMemo` hooks after the filter state (before the `filtered` memo). Ensure `useMemo` is imported (it already is):

```ts
	const availableProjectTags = useMemo(() => {
		const all = [...activeProjects, ...archivedProjects];
		const set = new Set<string>();
		for (const p of all) for (const t of p.tags) set.add(t);
		return [...set].sort();
	}, [activeProjects, archivedProjects]);

	const projectTagsById = useMemo(() => {
		const map = new Map<number, string[]>();
		for (const p of [...activeProjects, ...archivedProjects]) {
			map.set(p.id, p.tags);
		}
		return map;
	}, [activeProjects, archivedProjects]);

	const availableSegmentTags = useMemo(() => {
		const set = new Set<string>();
		for (const e of todaySegments) for (const t of e.tags) set.add(t);
		return [...set].sort();
	}, [todaySegments]);
```

- [ ] **Step 3: Update the filter predicate**

Replace the existing `filtered` `useMemo`:

```ts
	const filtered = useMemo(
		() =>
			todaySegments.filter((e) =>
				(filterProjects.size === 0 || filterProjects.has(e.project_id)) &&
				(filterTags.size === 0 || e.tags.some((t) => filterTags.has(t))) &&
				matchProjectTags(e.project_id, filterProjectTags, projectTagsById),
			),
		[
			todaySegments,
			filterProjects,
			filterTags,
			filterProjectTags,
			projectTagsById,
		],
	);
```

- [ ] **Step 4: Update `LogHeader` and `FilterBar` props**

Update the `filtered` boolean passed to `LogHeader` and pass the new/changed FilterBar props. Replace:

```tsx
			<LogHeader
				totalMins={totalMins}
				filtered={filterProjects.size > 0 || filterTags.size > 0}
			/>
			<FilterBar
				filterProjects={filterProjects}
				setFilterProjects={setFilterProjects}
				filterTags={filterTags}
				setFilterTags={setFilterTags}
				availableTags={allTags}
			/>
```

with:

```tsx
			<LogHeader
				totalMins={totalMins}
				filtered={
					filterProjects.size > 0 ||
					filterTags.size > 0 ||
					filterProjectTags.size > 0
				}
			/>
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
```

- [ ] **Step 5: Verify build**

Run: `npm run build`
Expected: success. (Both Task 6 FilterBar changes and Task 7 Main changes are now in place.)

- [ ] **Step 6: Run Deno tests for the helper**

Run: `deno test src/`
Expected: all tests pass (the existing `time.test.ts` plus the new `project-filter.test.ts`).

- [ ] **Step 7: Commit Tasks 6 + 7 together**

```bash
git add src/components/FilterBar.tsx src/components/Main.tsx
git commit -m "feat(filter): project-tag filter group, segment-tag chip rescope, predicate"
```

---

### Task 8: End-to-end verification

**Files:** none modified.

- [ ] **Step 1: Full build**

Run: `npm run build`
Expected: success, no TS errors, no unused-locals errors.

- [ ] **Step 2: Deno test suite**

Run: `deno test src/`
Expected: all green.

- [ ] **Step 3: Manual smoke test (requires desktop run)**

Run: `just` (alias for `deno task tauri dev`), or `npm run tauri dev`.

Verify by hand:
1. Sidebar: a project with tags shows tag pills wrapped on a second line; a project with no tags stays single-line.
2. Click ✎ on a project → editor expands in place (name prefilled, color swatch selected, tag chips present). Edit name, pick a color, add/remove a tag via the combobox (Enter / click / arrow keys / Escape), Save → row updates; Cancel → reverts and collapses.
3. FilterBar shows three groups: "Project", "Segment tag", "Project tag". Segment-tag chips only include tags present on today's segments. Project-tag chips include all project tags (active + archived).
4. Selecting a project-tag chip narrows today's log to segments whose project carries that tag; clearing it (individually or via "Clear filters ×") restores the full log.
5. "Clear filters ×" clears all three filter sets at once.

- [ ] **Step 4: No commit unless the smoke test surfaced fixes** — those would be their own commits.

---

## Self-Review

**Spec coverage:**
- Filter by project tag → Task 5 (helper) + Task 6 (FilterBar group) + Task 7 (Main predicate + derived data). ✓
- "Segment tag" rename + chip rescope to today's segments → Task 6 (rename) + Task 7 (`availableSegmentTags`). ✓
- Clear button clears project-tag set → Task 6 step 3. ✓
- `updateProject` + `setProjectTags` reusing `ensureTag`/`normalizeTag` → Task 1. ✓
- Inline editor: ✎ affordance, `editingId`, name input, color swatches, tag combobox reusing ActiveCard pattern, Save/Cancel → Tasks 3 + 4. ✓
- `matchProjectTags` pure helper extraction + test (the spec's "natural regression net") → Task 5. ✓
- Two-line row layout, `.project-item` column flex, `.project-tags` wrap → Task 2. ✓
- Only-render tag line when `p.tags.length > 0` → Task 2 step 1. ✓
- `availableProjectTags` over active + archived projects → Task 7 step 2. ✓
- `projectTagsById` O(1) lookup → Task 7 step 2. ✓

**Placeholder scan:** none — every code step contains the full JSX/TS.

**Type consistency:**
- `updateProject(id, { name, color })` — Task 1 produces, Task 3 consumes. ✓
- `setProjectTags(projectId, tagNames[])` — Task 1 produces, Task 4 consumes. ✓
- `matchProjectTags(projectId, filterProjectTags, projectTagsById)` — Task 5 signature matches Task 7 call site (`e.project_id`, `filterProjectTags`, `projectTagsById`). ✓
- FilterBar props `filterProjectTags`/`setFilterProjectTags`/`availableProjectTags` — Task 6 declaration matches Task 7 call site. ✓
- `availableTags` prop renamed source (now `availableSegmentTags`) — Task 6 expects `availableTags`, Task 7 passes `availableSegmentTags` into that prop slot. ✓

No spec gaps, no placeholders, types consistent across task boundaries.