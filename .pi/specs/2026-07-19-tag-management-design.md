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
2. **Confirm:** press Enter or blur (if name changed and non-empty) → `UPDATE tag SET name = ? WHERE id = ?`
3. **Cancel:** press Escape → reverts to original name, no write
4. Rename propagates everywhere automatically (all segments and projects referencing the tag by ID)
5. Name is normalised to lowercase trimmed string (consistent with existing `ensureTag` behaviour)

## Delete Interaction

- **0 usages:** delete immediately on click, no confirmation needed
- **1+ usages:** the row expands inline to show:
  > "Used on X projects and Y segments. Delete?"  
  > [Confirm] [Cancel]
  — no second modal; just an inline confirmation within the same row
- Delete is `DELETE FROM tag WHERE id = ?`; FK `ON DELETE CASCADE` handles `segment_tag` and `project_tag` cleanup automatically

## Data Layer (`src/lib/db.ts`)

Three new functions:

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
Normalises `newName` to lowercase trimmed before executing.

### `deleteTag(id: number)`
```sql
DELETE FROM tag WHERE id = ?;
```

## New Component

`src/components/TagManagerModal.tsx` + `src/components/TagManagerModal.css`

Modal open/closed state is local to `Sidebar.tsx` (a single `useState<boolean>`). No global store changes needed.

## What Is Not In Scope

- Merging tags (two tags → one)
- Filtering/searching within the modal (add if the tag list ever grows large)
- Bulk delete
