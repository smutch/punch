# Per-View Sidebars

## Goal

Give the History view its own sidebar instead of reusing the Today view's
sidebar (ProjectList + week/lifetime summaries). The history sidebar holds the
history controls: date range, time-stat bars, archived toggle, and filter
chips. The main column for history shrinks to the toolbar (`+ Add entry` /
entry count) and the row list.

## Decisions (approved)

- **Approach:** per-view `.layout` — each view owns its two-column grid;
  both views stay mounted and toggle with `hidden` (state preserved exactly
  as today). `History` is always mounted, so its `view !== "history"` guard is
  always-true dead code and is removed — behaviour is unchanged.
- **`ViewTabs`** moves from inside the right column to **full-width above both
  columns** (required so each view can own its own `.layout` grid).
- **Sidebar width:** history sidebar matches today at 220px (no width
  modifier needed).
- **No new context, no state lifting.** `History.tsx` keeps owning all
  range/filter/derived state; the new `HistorySidebar` is a presentational
  child receiving that state as props.

## Structure

### `Layout` (`src/App.tsx`)

Replaces the shared `<div className="layout"><Sidebar/><div className="main">…</div></div>`
with:

```jsx
<Header />
<ViewTabs view={view} onView={setView} />
<div className="view view-today" hidden={view !== "today"}>
  <div className="layout">
    <Sidebar selectedProjectId={selectedId} onSelectProject={…} />
    <div className="main"><Main draftProjectId={…} setDraftProjectId={…} /></div>
  </div>
</div>
<div className="view view-history" hidden={view !== "history"}>
  <History />
</div>
```

Notes:
- `view` (and `draftProjectId`) remain in `Layout` as today.
- `History` no longer receives `view` (it's only rendered within the history
  branch, where `view === "history"` always). Its internal
  `if (view !== "history") return;` guard becomes dead and is removed; the
  refresh effect simply runs whenever mounted (it's always mounted).
- The `.main` wrapper (`Main.css` `.main { min-width: 0 }`) is kept on the
  content column of both per-view layouts so the grid child can shrink.

### `History` (`src/components/History.tsx`)

Renders its own `.layout` grid:

```jsx
<div className="layout">
  <HistorySidebar
    /* date range */
    fromStr={fromStr} toStr={toStr} onFrom={setFromStr} onTo={setToStr}
    onPreset={(f, t) => { setFromStr(f); setToStr(t); }}
    showArchived={showArchived} setShowArchived={setShowArchived}
    /* stats */
    totalMins={totalMins} entries={filtered.length}
    projectAgg={projectAgg} tagAgg={tagAgg}
    /* filters */
    chipProjects={chipProjects} filterProjects={…} setFilterProjects={…}
    filterTags={…} setFilterTags={…} availableTags={availableSegmentTags}
    filterProjectTags={…} setFilterProjectTags={…}
    availableProjectTags={availableProjectTags}
  />
  <div className="main">
    <div className="history">
      <div className="history-toolbar"> + Add entry · count </div>
      <div className="history-list"> … rows + edit form … </div>
    </div>
  </div>
</div>
```

All `useState`/`useMemo`/`useCallback` currently in `History` stays in
`History`. Only the JSX grouping changes: the four control clusters move out
of `.history` into `HistorySidebar`; `.history` keeps the toolbar and list.

### New `HistorySidebar` (`src/components/HistorySidebar.tsx` + `.css`)

Presentational. Stacks top→bottom:

1. `DateRangeBar` (From/To + Today/Week/Month/All presets)
2. `StatsBar` (total/entries header + per-project bars + tag totals)
3. Archived-projects toggle (the existing `.history-archived-toggle` block)
4. `FilterBar` (project / segment-tag / project-tag chips + Clear filters)

Props mirror the slice of history state it renders. No data fetching, no
derived state — pure render.

## CSS

- `HistorySidebar.css`: light container styling (vertical stacking, spacing).
  The existing per-component styles (`DateRangeBar.css`, `StatsBar.css`,
  `FilterBar.css`) already render as self-contained blocks, so they need no
  changes for width; chips/presets/bar rows wrap in the 220px column.
- `.history-archived-toggle` styling currently lives in `History.css`; it
  travels with the toggle (either keep the rule in `History.css` — it's
  class-scoped, not view-scoped — or move the rule to `HistorySidebar.css`).
  Decision: move the rule into `HistorySidebar.css` so the sidebar's styles
  are co-located with its markup; `History.css` keeps only toolbar/list rules.
- `.main { min-width: 0 }` (Main.css) stays; reused by both per-view layouts.

## Out of scope (YAGNI)

- No general "sidebar registry"/slot system — two views, two explicit layouts.
- No animation of sidebar swap; views already toggle via `hidden`.
- Today view is untouched beyond nesting its existing Sidebar+Main in a
  per-view `.layout`.