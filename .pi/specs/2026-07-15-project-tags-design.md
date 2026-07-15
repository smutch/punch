# Project Tags: Filter, Edit, Display

Date: 2026-07-15
Status: Draft (pending user review)

## Goal

Make project tags fully usable in the time tracker:

1. **Filter** today's log by project tag (alongside the existing project and segment-tag filters).
2. **Edit** project details — name, color, and project tags — inline in the sidebar.
3. **Display** project tags in the narrow (220px) sidebar without overflowing.

## Decisions (from brainstorm)

- **Filter lives in the top FilterBar**, as a new third chip group "Project tag". The sidebar project list itself is never narrowed by tags. A segment matches the project-tag filter when its project carries one of the selected tags.
- **Editing is inline-expand**: a ✎ affordance on each project row opens an editor in place, styled like the existing "add project" form, with name input, color swatches, tag chips, and an autocomplete tag input.
- **Tag display wraps**: project rows with tags become two lines — the existing top line plus a wrapped row of tag pills below.
- **Tag input in the editor reuses the ActiveCard tag-combobox pattern** (autocomplete dropdown of existing tags), not a bare text input.

## Data layer (`src/lib/db.ts`)

The schema already has `tag` and `project_tag`; no migration needed.

New functions, mirroring the existing segment-tag pattern (`ensureTag` / `normalizeTag` / `setSegmentTags`):

- `updateProject(id, { name, color })` — `UPDATE project SET name = ?, color = ? WHERE id = ?;`. Trims the name. Throws if `rowsAffected === 0`.
- `setProjectTags(projectId, tagNames[])` — same shape as `setSegmentTags`:
  1. `DELETE FROM project_tag WHERE project_id = ?;`
  2. For each name: `ensureTag` (normalize → lowercase, dedupe inside the list), `INSERT OR IGNORE INTO project_tag (project_id, tag_id) VALUES (?, ?);`
- Reuse the existing `ensureTag` and `normalizeTag` verbatim; no new helpers.

No new SQL for filtering (derived client-side, see below).

## Filtering (`src/components/Main.tsx`, `src/components/FilterBar.tsx`)

### FilterBar

Add a third chip group, label **"Project tag"**, rendered as `#tag` chips using the existing `.chip-filter` styles. New props:

```ts
filterProjectTags: Set<string>;
setFilterProjectTags: (s: Set<string>) => void;
availableProjectTags: string[];
```

A "Clear filters ×" button already clears `filterProjects` and `filterTags`; extend it to also clear `filterProjectTags`.

### Main

- `availableProjectTags` — `useMemo` over `store.activeProjects` **and** `store.archivedProjects` (so a segment that belongs to an archived project still filter-matches): unique tags across both lists, sorted. No new query — the store already loads project tags via `listProjects`.
- `projectTagsById` — `Map<number, string[]>` built from the same projects, so the predicate can look up a segment's project tags by `project_id` in O(1).
- Filter predicate becomes:

```ts
todaySegments.filter((e) =>
  (filterProjects.size === 0 || filterProjects.has(e.project_id)) &&
  (filterTags.size === 0 || e.tags.some((t) => filterTags.has(t))) &&
  (filterProjectTags.size === 0 ||
    (projectTagsById.get(e.project_id) ?? []).some((t) => filterProjectTags.has(t)))
);
```

### Segment-tag group cleanup (fold-in)

The existing FilterBar "Tag" group currently uses `availableTags = store.allTags` = every name in the `tag` table (project + segment tags mixed), while its predicate only matches `e.tags` (segment tags). Picking a tag that only exists as a project tag silently yields nothing.

Rename the group label **"Tag" → "Segment tag"**, and derive its chips from `todaySegments`' `tags` (a `useMemo` producing the unique sorted set of tags that actually appear on today's segments) instead of `store.allTags`. Scoped honestly to the current view; no new query. `store.allTags` stays loaded (ActiveCard still could use it) but is no longer the source for the filter chips.

## Editing projects (`src/components/ProjectList.tsx`)

### Trigger

- New state `editingId: number | null`.
- Each row gains a **✎** button beside the existing archive-toggle (× / ↺). Clicking ✎ (with `stopPropagation`) sets `editingId = p.id`; clicking the row still selects the project (unchanged). ✎ and archive toggle are the two right-side controls on line 1 of the row.
- Only one row editable at a time.

### Inline editor

When `editingId === p.id`, render an editor block (replacing the normal row content) styled on the existing `.add-project-form`:

- **Name** text input, prefilled with `p.name`.
- **Color swatches** — the existing `SWATCHES` array, preselecting `p.color`.
- **Tag chips + autocomplete input** — reuse the ActiveCard tag-combobox pattern:
  - Local state `editTags: string[]`, `editTagDraft: string`, `editTagOpen: boolean`, `editTagHighlight: number`.
  - `availableTags` for suggestions = `store.allTags` filtered to those not already in `editTags` and matching the draft (the same filtering logic as ActiveCard).
  - Enter / click adds a chip; × on a chip removes it; ArrowUp/Down highlights, Escape closes. Identical keyboard behaviour to ActiveCard's tag input.
- **Save / Cancel** buttons matching `.add-actions`.

### Save

On Save (one pass, fewer writes than live editing):

1. If name is blank, cancel instead (no empty names — DB `NOT NULL` would also catch it, but guard for clarity).
2. `await updateProject(p.id, { name: name.trim(), color });`
3. `await setProjectTags(p.id, editTags);`
4. `await refresh();`
5. Set `editingId = null`.

On Cancel: reset local editor state from `p` and collapse (`editingId = null`).

## Tag display (`src/components/ProjectList.tsx`, `src/components/ProjectList.css`)

`.project-item` becomes a column flex container:

```
.project-item { display: flex; flex-direction: column; ... }
.project-item-row1 { display: flex; align-items: center; gap: 10px; }  /* dot, name, hrs, ✎, archive */
.project-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
```

- Line 1: dot · name (`flex: 1`) · hrs · ✎ · archive-toggle. Tags removed from this line (they currently sit between name and hrs and overflow).
- Line 2: `.project-tags` — wrapped tag pills, left-aligned, reusing the existing `.tag` style (`#tag`). Only rendered when `p.tags.length > 0`, so projects without tags stay single-line.

When `editingId === p.id`, the editor block replaces the row's normal content (both lines) but keeps the same outer `.project-item` container; the row remains in its list position with the active-highlight style applied if it is the selected project.

## Testing

- `db.ts` is backed by `plugin-sql`; no unit-testable pure helpers are added there (mirrors existing untested `db.ts` functions).
- New pure logic lives in `Main.tsx` (deriving available tags, building `projectTagsById`, the predicate) and the combobox filtering in `ProjectList.tsx`. These follow the existing untested-component convention; no new Deno test files for v1.
- If a reviewer wants a regression net, the natural extraction is a pure `matchProjectTags(segmentTags, filterSet, projectTagsById)` helper into a testable module; not required for v1.

## Components touched

| File | Change |
|------|--------|
| `src/lib/db.ts` | `updateProject`, `setProjectTags` (reuse `ensureTag`/`normalizeTag`) |
| `src/components/Main.tsx` | derive `availableProjectTags` + `projectTagsById`; new filter prop/state; extended predicate; segment-tag chip source → today's segments |
| `src/components/FilterBar.tsx` | new "Project tag" group; rename "Tag" → "Segment tag"; clear button clears project-tag set |
| `src/components/ProjectList.tsx` | ✎ affordance; `editingId` state; inline editor (name, color, tag combobox reused from ActiveCard); two-line row layout |
| `src/components/ProjectList.css` | `.project-item` column flex; `.project-tags` wrap row; editor styling (mostly reuse `.add-project-form` + `.tag`) |

## Out of scope (v1)

- Bulk tag operations across projects.
- Renaming a tag globally (affects all projects/segments using it).
- Drag-to-reorder tags on a row.
- Separate "manage tags" admin screen.
- Archiving/deleting unused tag rows from the `tag` table.