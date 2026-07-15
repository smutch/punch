# Project Tags Over-Engineering / DRY Review

Scope: `afd9c25..HEAD` (project-tags feature).

## Findings

`src/components/ProjectList.tsx:28-98` / `L132-205`: **shrink** — duplicated tag-combobox state, filtering, keydown, and dropdown from `ActiveCard`. Extract a shared `TagInput`/`TagCombobox` component; ~120 lines of copied logic collapses to ~40.

`src/components/FilterBar.tsx:44-101`: **shrink** — "Segment tag" and "Project tag" groups are copy-paste. Render from a small inner `FilterChipGroup<T>` or config array; ~60 lines → ~25.

`src/components/Main.tsx:29-42`: **shrink** — `availableProjectTags` and `projectTagsById` walk the same project list twice. One `useMemo` returning `{tags, byId}`; ~18 lines → ~12.

`src/components/ProjectList.css:185-190`: **shrink** — `.project-item.editing` repeats `display: flex; flex-direction: column;` already inherited from `.project-item`. Keep only `gap` and `background`; 6 lines → 2.

`src/components/ProjectList.tsx:117-131`: **shrink** — color swatch JSX duplicated in the editor and the add form. Extract `ColorSwatches`; ~30 lines → ~15.

`src/lib/project-filter.ts` + `src/lib/project-filter.test.ts`: **yagni** — 9-line predicate called once, with 5 tests for trivial `Set` intersection. Inline into `Main.tsx`’s `filtered` memo and delete the module/tests unless a second caller is planned; saves ~49 lines.

`src/components/Main.tsx:29-33`: **stdlib** — nested `for…of` loops building a set. `[...new Set(projects.flatMap((p) => p.tags))].sort()` is the same result and more idiomatic.

## Summary

**net: ~150 lines possible.**
