# Ponytail Audit — 2026-07-14

Whole-repo audit for over-engineering. Ranked findings (biggest cut first). Does not apply fixes.

## Findings

1. `delete:` `Segment` type in types.ts — never imported anywhere (only `SegmentRow`/`OpenSegment` are used). [src/lib/types.ts:16]
2. `shrink:` Filter is computed twice over the same `todaySegments` — `Main.tsx:20` `useMemo` (for `totalMins`) and `EntryList.tsx:8` `matches()` (for rendering), same predicate. Pass the already-filtered list (or just `totalMins`) down instead of re-filtering. [src/components/Main.tsx, src/components/EntryList.tsx]
3. `shrink:` `getOpenSegment` and `getTodaySegments` share the same column list, joins, tag subquery, and row-mapping boilerplate. Factor one `SELECT … FROM segment s JOIN project p … LEFT JOIN task t …` + one `mapRow` helper, vary only the `WHERE`. [src/lib/db.ts:76, src/lib/db.ts:168]
4. `yagni:` `WeekSummary` and `LifetimeSummary` are near-identical bar-row renderers; only differ by `maxMins` (fixed `WEEK_MAX_MINS` vs dynamic) and including archived. One component taking a `maxMins` + `projects` prop. [src/components/WeekSummary.tsx, src/components/LifetimeSummary.tsx]
5. `delete:` `LifetimeSummary.css` is a single `@import "./WeekSummary.css";` — redundant indirection; LifetimeSummary.tsx already reuses WeekSummary's classes, just import WeekSummary.css directly. [src/components/LifetimeSummary.css]
6. `delete:` `export { weekBounds }` re-export at db.ts:312 — unused; every consumer imports `weekBounds` from `time.ts`. [src/lib/db.ts:312]
7. `shrink:` `getTodayProjectTotals` is a 2-line wrapper called once (store.tsx:65); inline `getProjectTotals(...todayBounds(new Date()))`. [src/lib/db.ts:209]
8. `shrink:` `weekBounds` rebuilds midnight inline (`new Date(y,m,d,0,0,0,0)`) instead of reusing `atLocalMidnight`. [src/lib/time.ts:31]
