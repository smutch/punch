# Tag Pill Differentiation — Design

## Goal

Make project tags and segment tags visually distinguishable at a glance, on every surface where a tag pill appears, without breaking on the tags that are attached to *both* a project and a segment.

## Context

Tags are shared. The `tag` table holds names; they are joined to entities via
`project_tag` and `segment_tag`. A single name (e.g. `client-call`) can be
attached to both a project and a segment. Therefore the kind of a pill is a
property of the *render context* ("this pill is shown on a project row" vs "…
on a segment"), not of the tag name. A name-based prefix baked into the tag
itself cannot work; the prefix and styling must be chosen per render site.

Most of the app already disambiguates by location: segment rows only ever show
segment tags, project cards only ever show project tags. The differentiation
this spec adds is a redundant visual cue so the kind is readable without
reading the surrounding context — useful in dense lists, future mixed views,
and for quick scanning.

## Visual language

Two pill variants, identical in size / radius / font; only the glyph and the
fill vary. That keeps the signal one-channel-clean (glyph + fill, nothing else
moves) and the diff small.

### Segment tag pill — `#name`, ghost

- Renders `#name`, with the `#` glyph rendered dimmer than the name so the name
  reads first.
- *Ghost* style: 1px subtle border + near-transparent fill. Replaces today's
  solid muted `#e4ddc9` fill on `.stub-tags .tag` / `.hrow-tags .tag`.
- Monospace IBM Plex Mono 10.5px, rounded (matches current family/size).

### Project tag pill — `name` (no glyph), solid colored

- Renders `name` with no leading glyph.
- *Solid* fill = the owning project's color. Uses the `--proj-color` CSS var
  where the row already exposes it (EntryItem, HistoryRow), or `p.color`
  passed inline (ProjectList).
- Text color chosen by `pillTextColor(bgHex)` — a tiny luminance helper
  returning `#1a1a1a` or `#fff`. Required because the palette runs from light
  gold (`#C79A44`) to dark red (`#BD5240`), where a fixed dark text color would
  be unreadable.

## New code

One new pure module, no new dependency:

- `src/lib/color.ts`
  - `pillTextColor(bgHex: string): string` — computes relative luminance per
    sRGB→linear, returns `"#1a1a1a"` or `"#fff"`.
  - One `demo()` / `assert` self-check (run via `deno test` or `deno run`).
    No test framework, no fixtures.

No DB migration, no `src-tauri/src/lib.rs` change, no new npm dependency.

## CSS

Two shared pill classes defined once (e.g. in `App.css` near the existing
design tokens), replacing the scattered per-component `.tag` solid styles:

- `.pill` — base: monospace, 10.5px, rounded, inline-flex, padding.
- `.pill--seg` — ghost: 1px border, translucent fill, dim `#` glyph via a
  nested `::before` or a `<span class="glyph">` wrapper.
- `.pill--proj` — solid: `background: var(--proj-color)` (or inline style),
  `color` set inline via the `pillTextColor` helper.

Component-specific sizing tweaks stay where needed (e.g. HistoryRow's
slightly smaller pill), layered on top of `.pill`.

## Surfaces touched

| Surface | Kind rendered today | Change |
|---|---|---|
| `EntryItem.tsx` `.stub-tags .tag` | segment | `#` prefix + ghost pill |
| `HistoryRow.tsx` `.hrow-tags .tag` (+ `.tag-more`) | segment | `#` prefix + ghost pill |
| `ActiveCard.tsx` (any tag pills) | segment | `#` prefix + ghost pill |
| `EntryEditForm.tsx` (uses `TagCombobox`) | segment | `#` prefix + ghost pill |
| `ActiveCard.tsx` (uses `TagCombobox`) | segment | `#` prefix + ghost pill |
| `ProjectList.tsx` edit mode (uses `TagCombobox`) | project | solid colored pill, no `#` |
| `StatsBar.tsx` `.stat-tag` | segment (tag totals) | `#` prefix + ghost pill |
| `ProjectList.tsx` `.project-tags .tag` | project | solid colored pill, drop any `#` |
| `FilterBar.tsx` Segment-tag chip group | segment (already `#name`) | ghost pill styling |
| `FilterBar.tsx` Project-tag chip group | currently `#name` | drop `#`, **neutral slate** solid pill (see decision below) |
| `TagManagerModal.tsx` rows | unscoped name | **no change** — see decision below |

## `TagCombobox` variant prop

`TagCombobox` is shared by three callers and renders both kinds:

- `ActiveCard` and `EntryEditForm` → segment pills.
- `ProjectList` edit mode → project pills.

Add a `variant: "segment" | "project"` prop (plus an optional `color` for
the project variant, sourced from the project being edited). The chips use the
`#`-ghost style when `variant === "segment"` and the solid-colored style when
`variant === "project"`. The combobox's suggestion dropdown already sources its
options from the right table per caller; styling follows the same `variant`.

## Decisions / edge cases

### TagManager rows stay neutral

A tag name in the manager can be both a project tag and a segment tag.
Badging it as one kind would be a context-lie half the time. The existing
`N projects · M segments` counts already carry the distinction, so the
manager keeps plain `name` rows.

### FilterBar project tags use neutral slate, not a color

A project-tag filter chip aggregates many projects; assigning it one
project's color would mislead. It still drops `#` and goes solid (slate)
so it reads as the "project kind" without claiming a specific project's
identity.

### `--proj-color` already plumbed

EntryItem and HistoryRow already set `style={{ "--proj-color":
entry.project_color }}`. Project-tag pills on a segment row would reuse
this var. (In practice segment rows only show segment pills, so this path
is only relevant if a future surface mixes them; it's free to support.)

## Non-goals

- No per-tag color customisation. Tag color is derived from the owning
  project (project tags) or absent (segment tags).
- No renaming or merging of tags. TagManager's existing rename/merge flow
  is untouched.
- No DB schema change. The `tag` / `project_tag` / `segment_tag` tables
  stay as-is.

## Out of scope / later

- Sorting or grouping mixed tag lists by kind (not needed today — mixed
  lists are FilterBar, which already groups).
- A legend / affordance explaining the two pill kinds. Add only if real
  confusion resurfaces after this ships; the glyph + fill are meant to be
  self-evident.
