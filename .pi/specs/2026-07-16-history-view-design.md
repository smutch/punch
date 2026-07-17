# Segment History View — Design

Date: 2026-07-16
Status: Draft (pending user review)

## Goal

Add a "History" view to the time tracker that shows the entire segment history in
a compact, flat chronological format with live statistics, multi-dimensional
filtering (projects, segment tags, project tags, date range), inline editing of
existing entries, and manual creation of new entries on arbitrary dates.

## Non-goals (YAGNI)

- CSV/export.
- Free-text search within task names or notes.
- Per-day trend charts / sparklines.
- Undo of edits or deletes.
- Keyboard shortcuts.
- Pagination or virtualization. Revisit if a single date range ever exceeds
  ~10 000 rows (imprausible for a single-user tracker).

## Current state

- Single "Today view" lives in `src/components/Main.tsx`. `EntryList` renders
  `EntryItem`s for today's segments; clicking a row swaps it in place for
  `EntryEditForm` (edit/delete only — no create).
- `FilterBar` provides three chip groups (Project, Segment tag, Project tag)
  with AND-across-groups / OR-within-group semantics, but only over today's
  segments.
- `src/lib/db.ts` exposes `getTodaySegments`, `updateSegment`,
  `getProjectTotals(start,end)` and friends; `getSegmentsByRange` and
  `createSegment` do not exist.
- `StoreProvider` (`src/lib/store.tsx`) is the only state container; it fetches
  today's data + week/lifetime/today totals + all tags on mount and on
  `refresh()`. Convention is to keep it minimal.
- No router. `App.tsx` renders `Header`, `Sidebar`, `Main`.

## Approach

**Approach A** (chosen): the History view fetches all segments in the selected
date range with a single DB query, holds them in local component state, and
performs chip filtering plus per-project / per-tag aggregation client-side
using pure helpers in `src/lib/time.ts`. Stats recompute from the post-filter
set. This mirrors the Today view's established pattern ("fetch once, filter
in JS") and keeps `StoreProvider` untouched.

Rejected:
- **B** (server-side SQL filtering + totals queries): triple round-trips per
  filter change, more SQL surface, drift risk between list and totals.
- **C** (push history into the global store): bloats the store, makes every
  punch-out re-fetch full history, breaks the "keep store minimal" convention.

## Section 1 — Navigation & mounting

- Add `view: "today" | "history"` state to `Layout` in `src/App.tsx`, default
  `"today"`.
- New `ViewTabs` component (segmented control `Today | History`) renders at
  the top of the `.main` column, above the active view's content.
- **Both views stay mounted**; the inactive one is hidden via a CSS class
  (`display:none`). This preserves each view's filter/range state across tab
  switches without lifting per-view state into a parent.
- Trade-off: History fires one ranged query on first paint. Acceptable: one
  query, default range is one week.

```
.main
  <ViewTabs view={view} onView={setView} />
  <div class="view view-today"  hidden={view!=="today"}>   <Main .../>    </div>
  <div class="view view-history" hidden={view!=="history"}> <History/>    </div>
```

## Section 2 — Data layer

New in `src/lib/db.ts`:

- `getSegmentsByRange(start: number, end: number | null): Promise<SegmentRow[]>`
  - Reuses `SEG_SQL`. Adds
    `WHERE s.end_timestamp IS NOT NULL AND s.start_timestamp >= ? [AND s.start_timestamp < ?]`,
    `ORDER BY s.start_timestamp DESC`.
  - `end == null` → no upper bound ("All" preset).
  - Includes archived-project segments (the `JOIN project` does not filter
    them; archived visibility is handled in the UI predicate).
- `createSegment(input: { projectId: number; taskId: number | null;
  start: number; end: number; tags: string[] }): Promise<number>`
  - INSERT into `segment` with explicit `start_timestamp`/`end_timestamp`,
    then `setSegmentTags(id, tags)`.
  - Throws if `end <= start`.
  - Does NOT refuse future end timestamps — manual backfill / forward planning
    is a legitimate use; the trust boundary is the NOT NULL / FK constraints.

New pure helpers in `src/lib/time.ts` (Deno-tested in `time.test.ts`):

- `monthBounds(date: Date): { start: number; end: number }` — local midnight of
  the first day of `date`'s month → local midnight of the first day of next
  month.
- `aggregateByProject(segments: SegmentRow[]): Array<{ projectId: number;
  projectName: string; color: string; mins: number }>` — sums
  `(end-start)/60` grouping by `project_id`, returns sorted desc by mins.
- `aggregateByTag(segments: SegmentRow[]): Array<{ tag: string; mins: number }>`
  — sums across all tags on each segment, sorted desc.

No changes to `StoreProvider`. History owns its data lifecycle (see refresh
rules below).

No new SQL migration. No new Rust commands. No new dependencies.

## Refresh rules for History

History holds `rangeSegments: SegmentRow[]` in local state and a `refreshHistory`
callback that calls `getSegmentsByRange(from, to)`. `refreshHistory` runs:

- on mount,
- whenever the date range changes,
- when the History tab becomes visible again (`view === "history"` toggled),
- after any local mutation in History (create / edit / delete).

After a local mutation History calls BOTH `useStore().refresh()` (so the
Today view + sidebar totals update) and `refreshHistory()`.

No live cross-view sync is required while History is hidden; the
"refetch-on-tab-return" rule covers stale data.

## Section 3 — History view layout

`History.tsx`, top → bottom:

1. **`DateRangeBar`** — `From` / `To` native `<input type="date">` + preset
   buttons `Today | Week | Month | All`. Selecting a preset sets From/To.
   - Default on first open: `From` = start of the current week, `To` = end of
     today (start of tomorrow). Overlaps Today view by design; sane default.
   - "All" sets `From` empty → `start = 0`, `To` empty → `end = null`.
2. **`StatsBar`** — compact single row: `Total: 12h 30m` and `Entries: N` on
   the left; then inline breakdowns: per-project horizontal bars (reuse
   `WeekSummary`'s `.bar-row` CSS pattern, max scaled to the top project),
   and per-tag `#tag  Xh Ym` lines (top 8). Recomputed from the post-filter
   set.
3. **`FilterBar`** — reuse the existing component with three groups
   (Project, Segment tag, Project tag), plus a `showArchived` toggle (see
   Section 6).
4. **History toolbar** — `+ Add entry` button (left), filtered entry count
   (right).
5. **`HistoryList`** — single-line rows, flat chronological descending by
   start; click → in-place swap to `EntryEditForm`.

## Section 4 — Single-row format & editing

New `HistoryRow.tsx`, one line, columns left → right:

```
[color notch]  Mon DD   HH:MM–HH:MM   project · task   #tag #tag +N   Xh Ym
```

- Short date `Mon DD` (e.g. `Jul 16`); time range via existing `toLocalHHMM`;
  duration via `minsToLabel`.
- Tags rendered as small pills (existing `.tag` style). Max 3 visible;
  overflow shown as `+N` (title attribute has the full list).
- Click row → `editingId === e.id` swaps the row to `EntryEditForm` (same
  in-place pattern as `EntryList`).
- Delete and Save behave exactly as in the Today view.

## Section 5 — `EntryEditForm` changes (shared by both views)

Today the form derives the date from `entry.start_timestamp` and shows only
time inputs. To support manual creation on an arbitrary date we generalize:

- Add a `<input type="date">` "date" field:
  - Edit mode: initialises from the entry's date and stays editable.
  - Create mode: defaults to History's selected `From` date, or today if
    "All" is active.
- `save()` builds `baselineDate` from the **date input** instead of
  `entry.start_timestamp`. `start`/`end` remain `HH:MM` inputs.
- Accept an **optional** `entry` prop: `SegmentRow | null`. When `null` →
  create mode:
  - project defaults to the first active project, or to History's sole
    filtered project when exactly one project chip is selected;
  - task empty;
  - tags empty;
  - start/end default to `09:00` / `17:00` on the chosen date;
  - Save calls `createSegment` (new in `db.ts`) instead of `updateSegment`;
    on success calls `refresh()` + `refreshHistory()` and closes the form.
- The Today view's `EntryList` keeps passing a real `entry`; the new date
  input is harmless there (same date, editable). No conditional hiding —
  keep the diff minimal and the form consistent.

## Section 6 — Filtering semantics

Mirror the Today view's established semantics:

- **Project group**: OR within; a segment matches if its `project_id` is in
  the selected set. Empty set = all.
- **Segment-tag group**: OR within; a segment matches if it has **any**
  selected tag.
- **Project-tag group**: OR within; a segment matches if **its project**
  has any selected project-tag.
- **Across groups: AND.** A segment must satisfy all three groups plus the
  date range.
- **`showArchived` toggle** (default off):
  - when off, archived projects are excluded from the Project chip list AND
    a predicate drops segments whose project is archived;
  - when on, archived chips appear flat alongside active ones and no
    archived-suppression predicate is applied.
  Effect: history hides archived-project data by default; the toggle reveals
  it.
- Predicates live in `History.tsx` as a `useMemo`; if duplication with the
  Today view's filters becomes awkward during implementation, extract a
  `src/lib/filter.ts` of shared helpers. Default: keep inline, extract only
  if duplication bites.

## Section 7 — Statistics

`StatsBar` derives two aggregations from the **post-filter** set via pure
helpers:

- `aggregateByProject` → bars (`.bar-row`, max scaled to the top project).
- `aggregateByTag` → top 8 `#tag  Xh Ym` lines.
- Header line: `Total` (sum duration) and `Entries: N`.

No charts, no trend lines.

## Section 8 — Files touched

### New

- `src/components/History.tsx` + `.css`
- `src/components/HistoryRow.tsx` + `.css`
- `src/components/DateRangeBar.tsx` + `.css`
- `src/components/StatsBar.tsx` + `.css`
- `src/components/ViewTabs.tsx` + `.css`
- `src/lib/time.test.ts` — add cases for `aggregateByProject`,
  `aggregateByTag`, `monthBounds`.

### Modified

- `src/App.tsx` — add `view` state; render `ViewTabs` + both views (hidden
  toggle).
- `src/App.css` — view-toggle styling + `.view[hidden]` rule.
- `src/lib/db.ts` — add `getSegmentsByRange`, `createSegment`.
- `src/lib/time.ts` — add `monthBounds`, `aggregateByProject`,
  `aggregateByTag`.
- `src/components/EntryEditForm.tsx` — add date input + optional create
  mode (calls `createSegment`).

### Unchanged

- `StoreProvider`, SQL migrations, Rust (`lib.rs`), capabilities,
  `package.json`, `biome.json`.

## Testing

- Pure helpers (`monthBounds`, `aggregateByProject`, `aggregateByTag`)
  covered by Deno tests in `src/lib/time.test.ts`, runnable via
  `deno test src/`.
- Component / integration behaviour verified manually by running
  `npm run tauri dev` against the preloaded `0001_test_data.sql` fixture
  (which provides multi-day history).
- No new test framework introduced.

## Open questions / decisions locked

- Archived visibility: default hidden; explicit toggle reveals. ✓
- Manual-entry timestamp precision: full date + start/end time. ✓
- Filter-state persistence across tabs: keep both views mounted, toggle
  visibility. ✓
- Editing affordance: in-place swap to `EntryEditForm` (matches Today
  view), not a popover/drawer. ✓
- Stats scope: post-filter, per-project + per-tag; no trends. ✓