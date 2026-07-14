# Design: "Today" View (v1)

Date: 2026-07-14
Source mockup: `_private/timeclock-mockup.html` ("Punch — Time Tracking")

## Goal

Implement the mockup's single-day "today" view as idiomatic React 19 with compiler +
TypeScript, persisted to the local SQLite database via
`@tauri-apps/plugin-sql`. Scope is the mockup's surface — active timer card,
today's log with inline editing, project sidebar with today's per-project
hours, this-week bars, filters — plus two additions over the mockup:
**archived projects** and a sidebar **per-project lifetime total** div. No
multi-day history/calendar/journal view in v1.

## Decisions (from brainstorming)

- **Scope**: Today only, faithful to mockup.
- **Task model**: Reuse the existing `task` table (one row per project). The
  "task" field is a project-scoped combobox: pick an existing task or create a
  new one on Enter. `segment.task_id` is the link. No free-text `note` column.
- **Project color**: Stored on `project` (`color` column, new migration). User
  picks from a swatch set when creating a project.
- **Archived projects**: `archived_at INTEGER` column (NULL = active). Sidebar
  shows active projects by default and an "Archived" fold for archived ones.
  Archiving is a per-project toggle, not a delete; archived projects keep their
  historical segments and still render in any log entry they appear in.
- **Lifetime totals**: alongside the existing per-project week bars, the
  sidebar gains a per-project lifetime-time div — same per-project sum query
  with an unbounded end.
- **Running timer**: Persists as an open segment (`end_timestamp IS NULL`).
  On app load we **resume** it into the active card; punch-out closes it.
- **Data access**: Frontend-direct via `plugin-sql` behind a typed
  `src/lib/db.ts` module. No new Rust commands. SQLite FK/NOT NULL constraints
  are the trust boundary since the DB is local and single-user.

## Schema change

New migration `src-tauri/sql/0002_project_color.sql`:

```sql
ALTER TABLE project ADD COLUMN color TEXT NOT NULL DEFAULT '#C79A44';
ALTER TABLE project ADD COLUMN archived_at INTEGER;
```

`archived_at` is nullable (NULL = active); set to `unixepoch('now')` on
archive. Registered as version 3 in `lib.rs`'s migration vec. Seeded projects
inherit the brass default and stay active (acceptable for dev).

## Data layer: `src/lib/db.ts`

One module; every function calls `Database.load("sqlite:time-tracker.db")`
then runs SQL through plugin-sql. All rows are typed TS objects. Surface:

| Function | Returns / effect |
|---|---|
| `listProjects({ includeArchived? })` | active `Project[]`, all when `includeArchived` (`id,name,color,archived_at,created_at`) |
| `createProject(name, color)` | inserts, refresh-dependent |
| `archiveProject(id, archived: boolean)` | sets / clears `archived_at` |
| `getOpenSegment()` | most recent open segment (+ project, task, tags) or null |
| `punchIn(projectId, taskId?)` | inserts open segment; guard: refuse if an open segment already exists |
| `punchOut(segmentId)` | sets `end_timestamp = unixepoch('now')` |
| `updateSegment(id, {projectId, taskId?, start, end, tags})` | updates row + replaces `segment_tag` (find-or-create tags) |
| `deleteSegment(id)` | deletes (cascade handles joins) |
| `getTodaySegments()` | today's closed segments joined with project, task, tags, ordered by start |
| `getTodayProjectTotals()` | per-project minute sums for today |
| `getProjectTotals(start, end?)` | per-project minute sums; `end` null means to-now. Week bars and lifetime total both reuse it. (Replaces the `getWeekSummary` idea.) |
| `listTasksForProject(projectId)` | tasks for the project (combobox) |
| `createTask(projectId, name)` | inserts, returns `id` |
| `listAllTags()` | autocomplete suggestions |
| `ensureTag(name)` | find-or-create by name, returns `id` |
| `setSegmentTags(segmentId, tagNames)` | replaces `segment_tag` for a segment |

Pure, Tauri-free helpers go in `src/lib/time.ts`: `fmtDuration(seconds)`,
`weekBounds(date)` (ISO Mon–Sun), `todayBounds(date)`, `minsToLabel(mins)`.

## State management

No library. `src/lib/store.tsx` exports `StoreProvider` + `useStore()`.

Store state: `projects`, `activeProjects`, `archivedProjects`, `todaySegments`,
`openSegment`, `weekTotals`, `lifetimeTotals`, `todayTotals`, `allTags`,
`loading`, `error`, and an async `refresh()` that re-fetches all of the above.
Mutations = call a `db.*` function then `refresh()`. `weekTotals` and
`lifetimeTotals` are both calls to `getProjectTotals` (bounded week / null end).

Single most-important invariant: at most one open segment exists; enforced in
`punchIn`.

### Active card draft model

- **Not running**: project / task / tags live in local `ActiveCard` state (a
  draft). Pressing punch calls `punchIn(projectId, taskId)`, then applies the
  draft tags via `setSegmentTags(open.id, draftTags)`, then `refresh()`. The
  store now reports `openSegment`, and `ActiveCard` switches to running mode.
- **Running**: the open segment *is* the draft. Editing project/task calls
  `updateSegment(open.id, …)`. Adding/removing a tag calls
  `setSegmentTags(open.id, …)`. Resume-on-load populates the card from
  `openSegment` (project, task, tags, and start time).
- **Timer ticking**: local to `ActiveCard`, `setInterval(1s)` driven by
  `openSegment.start_timestamp`. No DB writes while ticking.
- **Filters** (`filterProjects: Set<number>`, `filterTags: Set<string>`):
  local state in `Main`.

## Component tree

```
App  (StoreProvider)
├─ Header            date label + week total
├─ Sidebar
│  ├─ ProjectList   active items w/ today's hrs, active highlight, "+ New project" inline form; an "Archived" fold lists archived items (per-project toggle to restore)
│  ├─ WeekSummary    per-project bars (Mon–Sun)
│  └─ LifetimeSummary  per-project bars / numbers, all-time
└─ Main
   ├─ ActiveCard     project <select>, task combobox, tag row, readout, punch btn
   ├─ LogHeader      "Today's log" + total
   ├─ FilterBar      project & tag chips
   └─ EntryList
      └─ EntryItem | EntryEditForm   (inline edit replaces a stub)
```

Styling: plain CSS, one module per component, matching the existing
"plain CSS" convention. Reproduce the mockup's tokens (`--ink`, `--graphite`,
`--brass`, `--green`, `--rust`, `--teal`, etc.) as CSS custom properties on
`:root`. Fonts (Roboto Slab / Inter / IBM Plex Mono) loaded via the existing
`index.html` `<link>` tags from the mockup.

## Behaviors

- **Punch in**: enabled only when `openSegment === null` (shows play). Creates
  open segment, applies draft tags, refresh.
- **Punch out**: shows stop while running. Sets `end_timestamp`, refresh.
- **New project**: clicking "+ New project" swaps the button for an inline
  form (name input + swatch set for color). Submit calls `createProject`.
- **Archive project**: each sidebar project has an archive toggle (small ✕/✓).
  Archiving moves it to the "Archived" fold; un-archiving restores it. Does
  not delete segments — archived projects still appear in historical log
  entries and keep contributing to lifetime totals.
- **Task combobox**: project-scoped. Lists the chosen project's tasks plus a
  "Create: <text>" option when the typed text isn't an exact match; Enter
  creates via `createTask`. Switching project clears the selected task.
- **Edit entry**: inline form replaces the stub — project `<select>`, task
  combobox, start/end `<input type=time>`, tag row, Save / Cancel / Delete.
  Save calls `updateSegment`; Delete calls `deleteSegment`.
- **Filters**: match predicate mirrors the mockup — entry passes iff
  (`filterProjects` empty OR entry's project in set) AND (`filterTags` empty
  OR entry shares a tag). The day total reflects the filtered set.
- **Selection sync / active highlight**: the highlighted sidebar project is
  `openSegment.project_id` while running, else the local draft project in
  `ActiveCard`. Clicking a sidebar project sets the draft's project (when not
  running); while running it calls `updateSegment(open.id, {projectId})`.

## Error handling & loading

`StoreProvider` shows a lightweight loading state during the initial fetch and
surfaces `error` as a thin top banner. No toast library. DB constraint errors
(FK / NOT NULL) are the trust boundary; the UI prevents the obvious ones
(e.g., punch-in disabled while an open segment exists).

## Testing

No test framework configured; the project uses Deno, so `deno test` is
available. Add `src/lib/time.test.ts` with assertion-style self-checks for the
only pure, non-Tauri logic: `fmtDuration`, `weekBounds`, `todayBounds`,
`minsToLabel`. The `db.ts` layer stays manual/integration until a real harness
is warranted.

## Out of scope (v1)

Multi-day history, calendar/journal, reporting/export, multi-segment timers,
per-day navigation, tag management UI beyond find-or-create, project *edit* or
*delete* (archiving is in scope; full edit/delete is not).
