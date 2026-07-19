# Tag Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a modal-based tag manager reachable from the sidebar that lets users rename, delete, and (via rename collision) merge tags globally.

**Architecture:** Three layers — a DB migration adds a unique constraint on `tag.name`; five new functions in `db.ts` cover all tag mutations; a new `TagManagerModal` component renders the list and handles inline rename/delete/merge state, opened via a trigger button in `Sidebar.tsx`.

**Tech Stack:** React 19, TypeScript 5.8 strict, plain CSS with existing design tokens, Tauri v2 + `tauri-plugin-sql` (SQLite).

## Global Constraints

- Tabs for indentation, double quotes for strings (Biome config)
- No comments in code unless asked
- TypeScript strict: no unused variables or parameters
- `normalizeTag(name)` (private to `db.ts`) normalises to lowercase trimmed — reuse it for all tag name writes
- Migration version must be 4 (versions 1=init, 2=seed[debug-only], 3=color are taken); file prefix `0003_`
- Design tokens live in `App.css` `:root` — use `var(--graphite)`, `var(--graphite-light)`, `var(--text-hi)`, `var(--text-dim)`, `var(--brass-dim)`, `var(--rust)`, `var(--ink)`, `var(--panel-edge)` — do not hardcode colours
- No unit-test framework exists for DB or component code; verification is manual via `npm run tauri dev`

---

### Task 1: Data layer — migration, type, and DB functions

**Files:**
- Create: `src-tauri/sql/0003_tag_name_unique.sql`
- Modify: `src-tauri/src/lib.rs` — register migration version 4
- Modify: `src/lib/types.ts` — add `TagWithCounts` type
- Modify: `src/lib/db.ts` — add five new exported functions

**Interfaces:**
- Produces:
  - `TagWithCounts` in `src/lib/types.ts`: `{ id: number; name: string; project_count: number; segment_count: number }`
  - `listAllTagsWithCounts(): Promise<TagWithCounts[]>`
  - `findTagByName(name: string): Promise<number | null>`
  - `renameTag(id: number, newName: string): Promise<void>`
  - `mergeTags(sourceId: number, targetId: number): Promise<void>`
  - `deleteTag(id: number): Promise<void>`

- [ ] **Step 1: Create the migration file**

  Create `src-tauri/sql/0003_tag_name_unique.sql`:

  ```sql
  CREATE UNIQUE INDEX uq_tag_name ON tag(name);
  ```

- [ ] **Step 2: Register migration in lib.rs**

  Add after the existing version-3 push in `src-tauri/src/lib.rs`:

  ```rust
      migrations.push(Migration {
          version: 4,
          description: "tag_name_unique",
          sql: include_str!("../sql/0003_tag_name_unique.sql"),
          kind: MigrationKind::Up,
      });
  ```

- [ ] **Step 3: Add `TagWithCounts` to types.ts**

  Append to `src/lib/types.ts`:

  ```typescript
  export type TagWithCounts = {
  	id: number;
  	name: string;
  	project_count: number;
  	segment_count: number;
  };
  ```

- [ ] **Step 4: Add the five DB functions to db.ts**

  Add the import for `TagWithCounts` to the existing import in `src/lib/db.ts`:

  ```typescript
  import type {
  	OpenSegment,
  	Project,
  	ProjectTotal,
  	SegmentRow,
  	TagWithCounts,
  	Task,
  	UpdateSegmentInput,
  } from "./types.ts";
  ```

  Append the five functions at the end of `src/lib/db.ts`:

  ```typescript
  export async function listAllTagsWithCounts(): Promise<TagWithCounts[]> {
  	const conn = await db();
  	const rows = await conn.select<Array<{
  		id: number;
  		name: string;
  		project_count: number;
  		segment_count: number;
  	}>>(
  		`SELECT tag.id, tag.name,
  		   COUNT(DISTINCT project_tag.project_id) AS project_count,
  		   COUNT(DISTINCT segment_tag.segment_id) AS segment_count
  		 FROM tag
  		 LEFT JOIN project_tag ON project_tag.tag_id = tag.id
  		 LEFT JOIN segment_tag ON segment_tag.tag_id = tag.id
  		 GROUP BY tag.id
  		 ORDER BY tag.name;`,
  	);
  	return rows.map((r) => ({
  		id: r.id,
  		name: r.name,
  		project_count: Number(r.project_count),
  		segment_count: Number(r.segment_count),
  	}));
  }

  export async function findTagByName(name: string): Promise<number | null> {
  	const conn = await db();
  	const rows = await conn.select<Array<{ id: number }>>(
  		"SELECT id FROM tag WHERE name = ? LIMIT 1;",
  		[name],
  	);
  	return rows.length > 0 ? rows[0].id : null;
  }

  export async function renameTag(id: number, newName: string): Promise<void> {
  	const conn = await db();
  	await conn.execute("UPDATE tag SET name = ? WHERE id = ?;", [
  		normalizeTag(newName),
  		id,
  	]);
  }

  export async function mergeTags(
  	sourceId: number,
  	targetId: number,
  ): Promise<void> {
  	const conn = await db();
  	await conn.execute(
  		"INSERT OR IGNORE INTO segment_tag (segment_id, tag_id) SELECT segment_id, ? FROM segment_tag WHERE tag_id = ?;",
  		[targetId, sourceId],
  	);
  	await conn.execute(
  		"INSERT OR IGNORE INTO project_tag (project_id, tag_id) SELECT project_id, ? FROM project_tag WHERE tag_id = ?;",
  		[targetId, sourceId],
  	);
  	await conn.execute("DELETE FROM tag WHERE id = ?;", [sourceId]);
  }

  export async function deleteTag(id: number): Promise<void> {
  	const conn = await db();
  	await conn.execute("DELETE FROM tag WHERE id = ?;", [id]);
  }
  ```

- [ ] **Step 5: Verify TypeScript compiles**

  ```bash
  npm run build
  ```

  Expected: no type errors. (Tauri build not required yet — `vite build` catching TS errors is sufficient.)

- [ ] **Step 6: Commit**

  ```bash
  git add src-tauri/sql/0003_tag_name_unique.sql src-tauri/src/lib.rs src/lib/types.ts src/lib/db.ts
  git commit -m "feat: add tag management DB layer and unique constraint migration"
  ```

---

### Task 2: TagManagerModal component

**Files:**
- Create: `src/components/TagManagerModal.tsx`
- Create: `src/components/TagManagerModal.css`

**Interfaces:**
- Consumes (from Task 1):
  - `TagWithCounts` from `../lib/types.ts`
  - `listAllTagsWithCounts`, `findTagByName`, `renameTag`, `mergeTags`, `deleteTag` from `../lib/db.ts`
  - `useStore` (for `refresh()`) from `../lib/store.tsx`
- Produces:
  - `TagManagerModal({ onClose: () => void }): JSX.Element` — default export from `./TagManagerModal.tsx`

- [ ] **Step 1: Create `TagManagerModal.tsx`**

  Create `src/components/TagManagerModal.tsx`:

  ```typescript
  import { useEffect, useState } from "react";
  import {
  	deleteTag,
  	findTagByName,
  	listAllTagsWithCounts,
  	mergeTags,
  	renameTag,
  } from "../lib/db.ts";
  import { useStore } from "../lib/store.tsx";
  import type { TagWithCounts } from "../lib/types.ts";
  import "./TagManagerModal.css";

  type RowState =
  	| { kind: "idle" }
  	| { kind: "editing"; draft: string }
  	| { kind: "confirm-delete" }
  	| { kind: "confirm-merge"; targetId: number; targetName: string };

  function TagRow({
  	tag,
  	onMutated,
  }: {
  	tag: TagWithCounts;
  	onMutated: () => Promise<void>;
  }) {
  	const [state, setState] = useState<RowState>({ kind: "idle" });

  	async function commitRename() {
  		if (state.kind !== "editing") return;
  		const norm = state.draft.trim().toLowerCase();
  		if (!norm || norm === tag.name) {
  			setState({ kind: "idle" });
  			return;
  		}
  		const existingId = await findTagByName(norm);
  		if (existingId !== null && existingId !== tag.id) {
  			setState({ kind: "confirm-merge", targetId: existingId, targetName: norm });
  		} else {
  			await renameTag(tag.id, norm);
  			await onMutated();
  			setState({ kind: "idle" });
  		}
  	}

  	async function confirmMerge() {
  		if (state.kind !== "confirm-merge") return;
  		await mergeTags(tag.id, state.targetId);
  		await onMutated();
  		setState({ kind: "idle" });
  	}

  	async function confirmDelete() {
  		await deleteTag(tag.id);
  		await onMutated();
  	}

  	if (state.kind === "editing") {
  		return (
  			<li className="tag-mgr-row tag-mgr-row--editing">
  				<input
  					autoFocus
  					className="tag-mgr-input"
  					value={state.draft}
  					onChange={(e) =>
  						setState({ kind: "editing", draft: e.currentTarget.value })
  					}
  					onBlur={() => void commitRename()}
  					onKeyDown={(e) => {
  						if (e.key === "Enter") {
  							e.preventDefault();
  							void commitRename();
  						} else if (e.key === "Escape") {
  							e.nativeEvent.stopImmediatePropagation();
  							setState({ kind: "idle" });
  						}
  					}}
  				/>
  				<span className="tag-mgr-counts">
  					{tag.project_count} projects · {tag.segment_count} segments
  				</span>
  			</li>
  		);
  	}

  	if (state.kind === "confirm-delete") {
  		return (
  			<li className="tag-mgr-row tag-mgr-row--confirming">
  				<span className="tag-mgr-name">{tag.name}</span>
  				<span className="tag-mgr-confirm-msg">
  					Used on {tag.project_count} projects and {tag.segment_count} segments.
  					Delete?
  				</span>
  				<div className="tag-mgr-actions">
  					<button
  						type="button"
  						className="tag-mgr-btn tag-mgr-btn--danger"
  						onClick={() => void confirmDelete()}
  					>
  						Delete
  					</button>
  					<button
  						type="button"
  						className="tag-mgr-btn tag-mgr-btn--cancel"
  						onClick={() => setState({ kind: "idle" })}
  					>
  						Cancel
  					</button>
  				</div>
  			</li>
  		);
  	}

  	if (state.kind === "confirm-merge") {
  		return (
  			<li className="tag-mgr-row tag-mgr-row--confirming">
  				<span className="tag-mgr-name">{tag.name}</span>
  				<span className="tag-mgr-confirm-msg">
  					"{state.targetName}" already exists — merge both tags? All usages will
  					be combined.
  				</span>
  				<div className="tag-mgr-actions">
  					<button
  						type="button"
  						className="tag-mgr-btn tag-mgr-btn--merge"
  						onClick={() => void confirmMerge()}
  					>
  						Merge
  					</button>
  					<button
  						type="button"
  						className="tag-mgr-btn tag-mgr-btn--cancel"
  						onClick={() => setState({ kind: "idle" })}
  					>
  						Cancel
  					</button>
  				</div>
  			</li>
  		);
  	}

  	return (
  		<li className="tag-mgr-row">
  			<button
  				type="button"
  				className="tag-mgr-name tag-mgr-name--clickable"
  				onClick={() => setState({ kind: "editing", draft: tag.name })}
  			>
  				{tag.name}
  			</button>
  			<span className="tag-mgr-counts">
  				{tag.project_count} projects · {tag.segment_count} segments
  			</span>
  			<button
  				type="button"
  				className="tag-mgr-delete"
  				title="Delete tag"
  				onClick={() => {
  					if (tag.project_count === 0 && tag.segment_count === 0) {
  						void deleteTag(tag.id).then(onMutated);
  					} else {
  						setState({ kind: "confirm-delete" });
  					}
  				}}
  			>
  				🗑
  			</button>
  		</li>
  	);
  }

  export function TagManagerModal({ onClose }: { onClose: () => void }) {
  	const { refresh } = useStore();
  	const [tags, setTags] = useState<TagWithCounts[]>([]);

  	async function loadTags() {
  		setTags(await listAllTagsWithCounts());
  	}

  	useEffect(() => {
  		void loadTags();
  	}, []);

  	useEffect(() => {
  		function onKey(e: KeyboardEvent) {
  			if (e.key === "Escape") onClose();
  		}
  		window.addEventListener("keydown", onKey);
  		return () => window.removeEventListener("keydown", onKey);
  	}, [onClose]);

  	async function onMutated() {
  		await refresh();
  		await loadTags();
  	}

  	return (
  		<div className="tag-mgr-scrim" onClick={onClose}>
  			<div
  				className="tag-mgr-modal"
  				onClick={(e) => e.stopPropagation()}
  			>
  				<div className="tag-mgr-header">
  					<h2>Manage Tags</h2>
  					<button type="button" className="tag-mgr-close" onClick={onClose}>
  						×
  					</button>
  				</div>
  				<ul className="tag-mgr-list">
  					{tags.length === 0 && (
  						<li className="tag-mgr-empty">No tags yet.</li>
  					)}
  					{tags.map((tag) => (
  						<TagRow key={tag.id} tag={tag} onMutated={onMutated} />
  					))}
  				</ul>
  			</div>
  		</div>
  	);
  }
  ```

- [ ] **Step 2: Create `TagManagerModal.css`**

  Create `src/components/TagManagerModal.css`:

  ```css
  .tag-mgr-scrim {
  	position: fixed;
  	inset: 0;
  	background: rgba(0, 0, 0, 0.55);
  	display: flex;
  	align-items: center;
  	justify-content: center;
  	z-index: 100;
  }

  .tag-mgr-modal {
  	background: var(--graphite);
  	border: 1px solid var(--graphite-light);
  	border-radius: 10px;
  	width: 420px;
  	max-height: 70vh;
  	display: flex;
  	flex-direction: column;
  	overflow: hidden;
  }

  .tag-mgr-header {
  	display: flex;
  	align-items: center;
  	justify-content: space-between;
  	padding: 16px 20px 12px;
  	border-bottom: 1px solid var(--graphite-light);
  	flex-shrink: 0;
  }

  .tag-mgr-header h2 {
  	margin: 0;
  	font-size: 11px;
  	font-weight: 600;
  	color: var(--text-dim);
  	letter-spacing: 0.1em;
  	text-transform: uppercase;
  }

  .tag-mgr-close {
  	background: none;
  	border: none;
  	color: var(--text-dim);
  	font-size: 18px;
  	cursor: pointer;
  	padding: 0 2px;
  	line-height: 1;
  }

  .tag-mgr-close:hover {
  	color: var(--text-hi);
  }

  .tag-mgr-list {
  	list-style: none;
  	margin: 0;
  	padding: 8px 0;
  	overflow-y: auto;
  }

  .tag-mgr-row {
  	display: flex;
  	align-items: center;
  	gap: 10px;
  	padding: 7px 20px;
  	min-height: 36px;
  }

  .tag-mgr-row:hover {
  	background: var(--graphite-light);
  }

  .tag-mgr-row--editing {
  	background: var(--graphite-light);
  }

  .tag-mgr-row--confirming {
  	flex-wrap: wrap;
  	background: var(--graphite-light);
  	padding-bottom: 12px;
  }

  .tag-mgr-name {
  	font-size: 13px;
  	color: var(--text-hi);
  	font-family: "IBM Plex Mono", monospace;
  }

  .tag-mgr-name--clickable {
  	background: none;
  	border: none;
  	cursor: pointer;
  	padding: 0;
  	text-align: left;
  	flex: 1;
  }

  .tag-mgr-name--clickable:hover {
  	color: var(--brass-dim);
  }

  .tag-mgr-counts {
  	font-size: 11px;
  	color: var(--text-dim);
  	white-space: nowrap;
  	margin-left: auto;
  	flex-shrink: 0;
  }

  .tag-mgr-delete {
  	background: none;
  	border: none;
  	color: var(--text-dim);
  	cursor: pointer;
  	font-size: 13px;
  	padding: 0 2px;
  	flex-shrink: 0;
  	line-height: 1;
  }

  .tag-mgr-delete:hover {
  	color: var(--rust);
  }

  .tag-mgr-input {
  	flex: 1;
  	background: var(--ink);
  	border: 1px solid var(--brass-dim);
  	border-radius: 4px;
  	color: var(--text-hi);
  	font-family: "IBM Plex Mono", monospace;
  	font-size: 13px;
  	padding: 3px 8px;
  	outline: none;
  }

  .tag-mgr-confirm-msg {
  	font-size: 11px;
  	color: var(--text-dim);
  	flex-basis: 100%;
  	padding: 4px 0 8px;
  }

  .tag-mgr-actions {
  	display: flex;
  	gap: 8px;
  }

  .tag-mgr-btn {
  	border: none;
  	border-radius: 4px;
  	font-size: 11px;
  	padding: 4px 12px;
  	cursor: pointer;
  	font-family: "IBM Plex Mono", monospace;
  }

  .tag-mgr-btn--danger {
  	background: var(--rust);
  	color: var(--text-hi);
  }

  .tag-mgr-btn--merge {
  	background: var(--brass-dim);
  	color: var(--text-hi);
  }

  .tag-mgr-btn--cancel {
  	background: none;
  	border: 1px solid var(--graphite-light);
  	color: var(--text-dim);
  }

  .tag-mgr-empty {
  	padding: 20px;
  	color: var(--text-dim);
  	font-size: 13px;
  	text-align: center;
  	font-family: "IBM Plex Mono", monospace;
  }
  ```

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  npm run build
  ```

  Expected: no type errors.

- [ ] **Step 4: Commit**

  ```bash
  git add src/components/TagManagerModal.tsx src/components/TagManagerModal.css
  git commit -m "feat: add TagManagerModal component"
  ```

---

### Task 3: Wire modal into Sidebar

**Files:**
- Modify: `src/components/Sidebar.tsx`
- Modify: `src/components/Sidebar.css`

**Interfaces:**
- Consumes (from Task 2): `TagManagerModal` from `./TagManagerModal.tsx`

- [ ] **Step 1: Update Sidebar.tsx**

  Add the import and open-state to `src/components/Sidebar.tsx`:

  ```typescript
  import { useState } from "react";
  import { useStore } from "../lib/store.tsx";
  import { ProjectList } from "./ProjectList.tsx";
  import { TagManagerModal } from "./TagManagerModal.tsx";
  import { WeekSummary } from "./WeekSummary.tsx";
  import "./Sidebar.css";
  ```

  Replace the full `Sidebar` function body with:

  ```typescript
  export function Sidebar({
  	selectedProjectId,
  	onSelectProject,
  }: {
  	selectedProjectId: number | null;
  	onSelectProject: (id: number) => void;
  }) {
  	const { weekTotals, lifetimeTotals, loading, error, activeProjects, archivedProjects } = useStore();
  	const [managingTags, setManagingTags] = useState(false);
  	const allProjects = [...activeProjects, ...archivedProjects];
  	const lifetimeMax = Math.max(60, ...lifetimeTotals.map((t) => t.mins ?? 0));
  	return (
  		<div className="today-sidebar">
  			<p className="ledger-title">Projects</p>
  			<ProjectList
  				selectedProjectId={selectedProjectId}
  				onSelectProject={onSelectProject}
  			/>
  			<button
  				type="button"
  				className="manage-tags-btn"
  				onClick={() => setManagingTags(true)}
  			>
  				⚙ Manage tags
  			</button>
  			<div className="week-summary">
  				<p className="ledger-title">This week</p>
  				<WeekSummary totals={weekTotals} projects={activeProjects} maxMins={WEEK_MAX_MINS} loading={loading} />
  			</div>
  			<div className="lifetime-summary">
  				<p className="ledger-title">All time</p>
  				<WeekSummary totals={lifetimeTotals} projects={allProjects} maxMins={lifetimeMax} loading={loading} error={error} />
  			</div>
  			{managingTags && (
  				<TagManagerModal onClose={() => setManagingTags(false)} />
  			)}
  		</div>
  	);
  }
  ```

  Keep `const WEEK_MAX_MINS = 8 * 60;` at the top of the file (it was already there).

- [ ] **Step 2: Add button style to Sidebar.css**

  Append to `src/components/Sidebar.css`:

  ```css
  .manage-tags-btn {
  	background: none;
  	border: none;
  	color: var(--text-dim);
  	font-size: 11px;
  	cursor: pointer;
  	padding: 6px 0 10px;
  	text-align: left;
  	width: 100%;
  	letter-spacing: 0.03em;
  }

  .manage-tags-btn:hover {
  	color: var(--text-hi);
  }
  ```

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  npm run build
  ```

  Expected: no type errors.

- [ ] **Step 4: Manual smoke test via running app**

  ```bash
  npm run tauri dev
  ```

  Check each scenario:

  1. **List loads** — click "⚙ Manage tags"; modal opens with all tags and correct `N projects · M segments` counts
  2. **Close** — clicking the scrim, ×, or Escape closes the modal
  3. **Rename (no collision)** — click a tag name, edit it, press Enter; tag is renamed everywhere (check in a segment's tag display)
  4. **Rename (Escape)** — click a tag name, edit it, press Escape; name reverts, modal stays open
  5. **Rename collision → merge** — rename tag A to match existing tag B; confirmation prompt appears; click Merge; tag A disappears, tag B's counts increase
  6. **Delete with usages** — click 🗑 on a tag with usages; inline confirmation appears with counts; click Delete; tag gone from list and from all segments/projects
  7. **Delete with no usages** — click 🗑 on an orphan tag (0 · 0); deletes immediately without confirmation
  8. **Blur confirm** — click a tag name, edit it, click outside the input; rename commits

- [ ] **Step 5: Commit**

  ```bash
  git add src/components/Sidebar.tsx src/components/Sidebar.css
  git commit -m "feat: wire TagManagerModal into Sidebar"
  ```
