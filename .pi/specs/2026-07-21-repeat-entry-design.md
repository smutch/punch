# Repeat This Entry

**Date:** 2026-07-21
**Status:** Approved, pending implementation

## Goal

A button on each Today-log entry that starts a fresh running segment reusing that entry's project, task, and tags. No pause/resume; context-switching stays visible as separate segments (the user's explicit choice over a pause feature).

## Non-goals

- Pausing/resuming a single segment — rejected; separate segments better surface context switching.
- Grouping repeated entries in the Today/History lists — they show as ordinary separate rows.
- A "start segment from segment" DB helper — the two existing calls (`punchIn` + `setSegmentTags`) already compose to this.

## Data flow

Reuses existing functions; no schema migration, no Rust command:

1. `punchIn(projectId, taskId)` — `src/lib/db.ts`. Already guards the "at most one open segment" invariant (throws if any `segment.end_timestamp IS NULL`), which is exactly the disable rule.
2. `setSegmentTags(id, tagNames)` — `src/lib/db.ts`.
3. `store.refresh()` — `src/lib/store.tsx`.

No changes to `db.ts` signatures and no new db function are required.

## UI

- New small button rendered in `EntryItem` (`src/components/EntryItem.tsx`) on the right side, near the duration.
- The whole `.stub` row is `onClick={onEdit}` (opens `EntryEditForm`). The repeat button must be a native `<button>` with `e.stopPropagation()` so clicking it does not re-open the edit form.
- Disabled whenever `openSegment != null` — same rule as the punch-in button in `ActiveCard`.

### Props added to `EntryItem`

- `running: boolean`
- `onRepeat: (entry: SegmentRow) => void`

### `EntryList` changes

- Already imports `useStore`; reads `openSegment != null` to compute `running` once.
- Gains a `repeat(segment)` handler:
  ```ts
  async function repeat(entry: SegmentRow) {
    try {
      const id = await punchIn(entry.project_id, entry.task_id);
      if (entry.tags.length) await setSegmentTags(id, entry.tags);
      await refresh();
    } catch {
      await refresh(); // resync; punchIn throws if a segment is already running
    }
  }
  ```
- Passes `running` and `onRepeat={repeat}` to each `EntryItem`. `onEdit` wiring unchanged.

### Styling

- Add a class to `EntryItem.css` matching the existing `--proj-color` accent and `"IBM Plex Mono"`/`"Roboto Slab"` typography already used on the row. Keep it compact (matches the row height).

## Edge cases

- **Deleted task** — `segment.task_id` is NULL (FK on delete `SET NULL`) → `punchIn(project, null)` is valid; new segment has no task. Acceptable.
- **Archived project** — repeat still works. The row is historical; repeating from it intentionally allowed. (Matches the existing invariant that archived projects simply don't appear as punch-in choices, not as repeat sources.)
- **Race**: an open segment appears between render and click → `punchIn` throws → caught → `refresh()` resyncs the disabled state. No stale UI.
- **Clicking while editing** — the repeat button only renders on the non-editing row (the `editingId === e.id` branch renders `EntryEditForm` instead), so the button and edit form never coexist for the same entry.

## Testing

No new pure helpers; `deno task check` (Biome) + tsc are the automated gate. Manual smoke:

1. With no segment running, click repeat on a Today entry that has tags and a task.
2. Verify the new running segment in `ActiveCard` has the same project, task, and tags.
3. Punch out; verify the new entry appears as a separate row in Today.
4. Try repeat while a segment is running — button is disabled.

## Verification commands

```bash
deno task check   # Biome lint + format check
deno task build    # tsc + vite build (catches unused-var lint from noUnusedLocals/Parameters)
```