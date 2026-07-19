# Tag Management — Design Spec

**Date:** 2026-07-19  
**Status:** Approved

## Overview

Add a tag management modal so users can rename and delete tags globally. Tag management is a rare operation (monthly cleanup cadence), so it lives behind a lightly-placed trigger rather than in the primary navigation.

## Trigger

A "⚙ Manage tags" text button is added to `Sidebar.tsx`, positioned directly below the Projects section (below `<ProjectList>`, above the week summary). Clicking it opens the modal.

## Modal Shell

- Centered overlay with a dark scrim behind it
- Title: "Manage Tags"
- Scrollable tag list (see below)
- Close button (×) top-right; Escape key also closes
- After any mutating operation, call `store.refresh()` so the rest of the app stays in sync

## Tag List

All rows in the `tag` table are shown, sorted alphabetically, including orphan tags (0 usages). Each row:

```
[tag name]    2 projects · 8 segments    [🗑]
```

- Usage counts come from a single query with `LEFT JOIN` on both `project_tag` and `segment_tag`
- "projects" and "segments" counts are visually distinct from the tag name (dimmer/smaller)
- Orphan tags show `0 projects · 0 segments` — users can delete them at will

## Rename Interaction

1. Click the tag name → it becomes an inline `<input>` pre-filled with the current name
2. **Confirm:** press Enter or blur (if name changed and non-empty):
   - Normalise to lowercase trimmed string (consistent with existing `ensureTag` behaviour)
   - Check if a *different* tag with that name already exists
   - **No collision:** `UPDATE tag SET name = ? WHERE id = ?` — propagates everywhere automatically
   - **Collision:** expand the row inline with: *"'X' already exists — merge both tags? All usages will be combined."* [Merge] [Cancel]
3. **Cancel:** press Escape → reverts to original name, no write

## Merge Interaction

Triggered only by a rename collision (no separate merge UI). On confirm:

```sql
-- 1. Reassign segments from source to target (INSERT OR IGNORE handles existing links)
INSERT OR IGNORE INTO segment_tag (segment_id, tag_id)
  SELECT segment_id, :target_id FROM segment_tag WHERE tag_id = :source_id;

-- 2. Reassign projects from source to target
INSERT OR IGNORE INTO project_tag (project_id, tag_id)
  SELECT project_id, :target_id FROM project_tag WHERE tag_id = :source_id;

-- 3. Delete source tag (CASCADE cleans up remaining join rows)
DELETE FROM tag WHERE id = :source_id;
```

Result: a single surviving tag (the existing one) with the union of all usages from both.

## Delete Interaction

- **0 usages:** delete immediately on click, no confirmation needed
- **1+ usages:** the row expands inline to show:
  > "Used on X projects and Y segments. Delete?"  
  > [Confirm] [Cancel]
  — no second modal; just an inline confirmation within the same row
- Delete is `DELETE FROM tag WHERE id = ?`; FK `ON DELETE CASCADE` handles `segment_tag` and `project_tag` cleanup automatically

## Database Migration

A new migration `src-tauri/sql/0003_tag_name_unique.sql` adds a unique index on `tag.name`:

```sql
CREATE UNIQUE INDEX uq_tag_name ON tag(name);
```

All existing tags are already lowercase (normalised by `ensureTag`), so no data migration is needed. The unique index also acts as a safety net: a `UNIQUE constraint failed` error on rename is treated as a merge prompt.

## Data Layer (`src/lib/db.ts`)

Four new functions:

### `listAllTagsWithCounts()`
```sql
SELECT
  tag.id,
  tag.name,
  COUNT(DISTINCT project_tag.project_id) AS project_count,
  COUNT(DISTINCT segment_tag.segment_id) AS segment_count
FROM tag
LEFT JOIN project_tag ON project_tag.tag_id = tag.id
LEFT JOIN segment_tag ON segment_tag.tag_id = tag.id
GROUP BY tag.id
ORDER BY tag.name;
```
Returns `{ id: number; name: string; project_count: number; segment_count: number }[]`.

### `renameTag(id: number, newName: string)`
```sql
UPDATE tag SET name = ? WHERE id = ?;
```
Normalises `newName` to lowercase trimmed before executing. Caller is responsible for checking collision first and routing to `mergeTags` if needed.

### `findTagByName(name: string): Promise<number | null>`
```sql
SELECT id FROM tag WHERE name = ? LIMIT 1;
```
Used by the rename handler to detect collisions before writing.

### `mergeTags(sourceId: number, targetId: number)`
Runs the three-step SQL above (reassign segments, reassign projects, delete source) in sequence.

### `deleteTag(id: number)`
```sql
DELETE FROM tag WHERE id = ?;
```

## New Component

`src/components/TagManagerModal.tsx` + `src/components/TagManagerModal.css`

Modal open/closed state is local to `Sidebar.tsx` (a single `useState<boolean>`). No global store changes needed.

## What Is Not In Scope

- Explicit merge UI (merge is available implicitly via rename collision)
- Filtering/searching within the modal (add if the tag list ever grows large)
- Bulk delete
