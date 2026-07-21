# Delete archived projects implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the ability to permanently delete archived projects from the sidebar, with an inline confirmation warning and cleanup of orphaned tags.

**Architecture:** Extend `src/lib/db.ts` with a transactional `deleteProject` function that cascades through existing FKs and removes orphaned tags. Update `ProjectList` to render a delete button for archived projects and an inline confirmation state, then wire the new `onProjectDeleted` callback up through `Sidebar` to `App.tsx` so selection resets correctly.

**Tech Stack:** React 19, TypeScript 5.8 (strict), Tauri v2, `@tauri-apps/plugin-sql`, plain CSS, Deno.

## Global Constraints

- Follow existing code style: tabs, double quotes, no unused locals/parameters.
- All data access goes through `src/lib/db.ts`.
- DB mutations use the plugin-sql `BEGIN`/`COMMIT`/`ROLLBACK` pattern already used in `mergeTags`.
- Components live in `src/components/` with a matching `.css` file.
- Verify with `deno task check` after code changes.

---

### Task 1: Add `deleteProject` to `src/lib/db.ts`

**Files:**
- Modify: `src/lib/db.ts`

**Interfaces:**
- Produces: `export async function deleteProject(id: number): Promise<void>`

- [ ] **Step 1: Add the function after `archiveProject`**

```ts
export async function deleteProject(id: number): Promise<void> {
	const conn = await db();
	await conn.execute("BEGIN;");
	try {
		await conn.execute("DELETE FROM project WHERE id = ?;", [id]);
		await conn.execute(
			`DELETE FROM tag
			 WHERE id NOT IN (
			   SELECT tag_id FROM project_tag
			   UNION
			   SELECT tag_id FROM segment_tag
			 );`,
		);
		await conn.execute("COMMIT;");
	} catch (err) {
		await conn.execute("ROLLBACK;").catch(() => {});
		throw err;
	}
}
```

- [ ] **Step 2: Run format**

Run: `deno task format`

Expected: formats without errors.

- [ ] **Step 3: Run check**

Run: `deno task check`

Expected: passes with no errors.

---

### Task 2: Add delete UI and inline confirmation to `ProjectList`

**Files:**
- Modify: `src/components/ProjectList.tsx`
- Modify: `src/components/ProjectList.css`

**Interfaces:**
- Consumes: `deleteProject` from `src/lib/db.ts`
- Produces: new prop `onProjectDeleted?: (id: number) => void`; internal state `deletingId: number | null`

- [ ] **Step 1: Update imports and props**

Add `deleteProject` to the `db.ts` import and add the new prop to the component signature:

```ts
import {
	archiveProject,
	createProject,
	deleteProject,
	setProjectTags,
	updateProject,
} from "../lib/db.ts";
```

```ts
export function ProjectList({
	selectedProjectId,
	onSelectProject,
	onProjectDeleted,
}: {
	selectedProjectId: number | null;
	onSelectProject: (id: number) => void;
	onProjectDeleted?: (id: number) => void;
}) {
```

- [ ] **Step 2: Add `deletingId` state**

After the other `useState` hooks:

```ts
const [deletingId, setDeletingId] = useState<number | null>(null);
```

- [ ] **Step 3: Add delete handler**

After `toggleArchive`:

```ts
async function confirmDelete(id: number) {
	await deleteProject(id);
	await refresh();
	setDeletingId(null);
	if (selectedProjectId === id) {
		onProjectDeleted?.(id);
	}
}
```

- [ ] **Step 4: Render confirmation state for archived items**

Inside `item(p)`, before the normal archived-project return, add an early return when `deletingId === p.id`:

```tsx
if (deletingId === p.id) {
	return (
		<li key={p.id} className="project-item project-item--confirming">
			<div className="project-item-row1">
				<span className="dot" style={{ background: p.color }} />
				<span className="name">Delete “{p.name}”?</span>
			</div>
			<p className="delete-warning">
				All segments and tasks for this project will be deleted.
				This cannot be undone.
			</p>
			<div className="add-actions">
				<button
					type="button"
					className="btn-delete"
					onClick={(e) => {
						e.stopPropagation();
						void confirmDelete(p.id);
					}}
				>
					Delete
				</button>
				<button
					type="button"
					className="btn-cancel"
					onClick={(e) => {
						e.stopPropagation();
						setDeletingId(null);
					}}
				>
					Cancel
				</button>
			</div>
		</li>
	);
}
```

- [ ] **Step 5: Add delete button for archived items**

In the normal archived item row, after the restore button, add a delete button only when `p.archived_at != null`:

```tsx
{p.archived_at != null && (
	<button
		className="archive-toggle delete-toggle"
		type="button"
		title="Delete project"
		onClick={(e) => {
			e.stopPropagation();
			setDeletingId(p.id);
		}}
	>
		×
	</button>
)}
```

- [ ] **Step 6: Style the confirmation and delete button**

Add to `src/components/ProjectList.css`:

```css
.project-item--confirming {
	background: rgba(255, 0, 0, 0.06);
	cursor: default;
}

.delete-warning {
	margin: 6px 0 0;
	font-size: 12px;
	color: var(--text-dim);
}

.delete-toggle {
	color: var(--text-dim);
	font-size: 15px;
	line-height: 1;
}

.delete-toggle:hover {
	color: #c44;
}

.add-actions .btn-delete {
	background: #c44;
	color: #fff;
	border: none;
	padding: 6px 14px;
	border-radius: 6px;
	font-size: 12.5px;
	cursor: pointer;
}
```

- [ ] **Step 7: Run check**

Run: `deno task check`

Expected: passes with no errors.

---

### Task 3: Wire `onProjectDeleted` through `Sidebar` to `App.tsx`

**Files:**
- Modify: `src/components/Sidebar.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `onProjectDeleted` from `ProjectList`
- Produces: `onProjectDeleted` handled in `App.tsx` to reset `draftProjectId`

- [ ] **Step 1: Update `Sidebar` props**

```ts
export function Sidebar({
	selectedProjectId,
	onSelectProject,
	onProjectDeleted,
}: {
	selectedProjectId: number | null;
	onSelectProject: (id: number) => void;
	onProjectDeleted?: (id: number) => void;
}) {
```

Pass it through to `ProjectList`:

```tsx
<ProjectList
	selectedProjectId={selectedProjectId}
	onSelectProject={onSelectProject}
	onProjectDeleted={onProjectDeleted}
/>
```

- [ ] **Step 2: Update `App.tsx` to handle deletion**

In the `Sidebar` invocation, add:

```tsx
<Sidebar
	selectedProjectId={selectedId}
	onSelectProject={(id) => {
		if (!openSegment) setDraftProjectId(id);
	}}
	onProjectDeleted={(id) => {
		if (draftProjectId === id) setDraftProjectId(null);
	}}
/>
```

- [ ] **Step 3: Run check**

Run: `deno task check`

Expected: passes with no errors.

---

### Task 4: Final verification

**Files:**
- None (verification only)

- [ ] **Step 1: Run full check**

Run: `deno task check`

Expected: passes with no errors.

- [ ] **Step 2: Run tests**

Run: `deno task test`

Expected: all existing tests pass.

- [ ] **Step 3: Manual smoke test in dev**

Run: `deno task tauri dev`

Verify:
1. Archive a project.
2. The archived row shows both **↺** and **×**.
3. Click **×** — row switches to confirmation with warning text.
4. Click **Cancel** — row returns to normal.
5. Click **×** again, then **Delete** — project disappears from the list.
6. If the deleted project was selected, the active timer draft falls back to the first active project.
