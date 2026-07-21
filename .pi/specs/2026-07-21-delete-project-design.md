# Delete archived projects

## Goal

Allow users to permanently delete archived projects from the sidebar, with a clear confirmation warning that all related segments and tasks will be removed and that the action cannot be undone.

## UX

- Active projects show the existing **×** archive button.
- Archived projects show two controls:
  - **↺ Restore** (existing behavior)
  - **× Delete** (new)
- Clicking **× Delete** on an archived project switches the row to an inline confirmation state, matching the pattern used in `TagManagerModal`:
  - Message: **Delete "{project name}"?**
  - Subtext: **All segments and tasks for this project will be deleted. This cannot be undone.**
  - Buttons: **Delete** (danger) and **Cancel**.
- Cancel returns the row to its normal archived state.

## Data flow

1. Add `deleteProject(id: number)` in `src/lib/db.ts`.
2. Run the deletion inside a transaction:
   - `DELETE FROM project WHERE id = ?;` — existing `ON DELETE CASCADE` FKs remove related `segment`, `task`, `project_tag`, and `segment_tag` rows.
   - `DELETE FROM tag WHERE id NOT IN (SELECT tag_id FROM project_tag UNION SELECT tag_id FROM segment_tag);` — removes tags left orphaned by the cascade.
3. In `ProjectList`, track `deletingId` state for the inline confirmation.
4. On confirm, call `deleteProject(id)`, then `refresh()`.
5. Add an `onProjectDeleted?: (id: number) => void` prop to `ProjectList` so `App.tsx` can reset `draftProjectId` when the currently selected project is deleted. The existing `useEffect` in `App.tsx` then selects the first active project.

## Error handling

- Deletion failures are caught by `refresh()` and surfaced in the existing `error-banner`.
- If deletion fails, the inline confirmation remains visible so the user can retry or cancel.

## Open questions resolved

- **Confirmation style:** inline row confirmation (like tag manager).
- **Open segment during delete:** DB cascade removes the running segment; `refresh()` updates `openSegment`.
- **Orphaned tags:** cleaned up as part of the delete transaction.
- **Selection after delete:** parent resets `draftProjectId` via new callback; `useEffect` picks next active project.
