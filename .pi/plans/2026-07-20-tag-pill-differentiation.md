# Tag Pill Differentiation — Implementation Plan

Plan executing the design in `.pi/specs/2026-07-20-tag-pill-differentiation-design.md`.
Read that spec first; it is the source of truth for visual language and
decisions. This plan only breaks the work into sequential tasks.

## Global Constraints (bind every task)

Visual language is fixed by the spec:

- Two pill variants, **identical in size / radius / font**; only the glyph and
  the fill vary. Nothing else moves between variants.
- **Segment tag pill** — renders `#name`; the `#` glyph renders dimmer than the
  name (name reads first). *Ghost* style: 1px subtle border + near-transparent
  fill. Monospace IBM Plex Mono 10.5px, rounded — matches the current
  `.stub-tags .tag` / `.hrow-tags .tag` family/size.
- **Project tag pill** — renders `name` (no leading glyph). *Solid* fill = the
  owning project's color via `--proj-color` CSS var (EntryItem, HistoryRow) or
  inline `p.color` (ProjectList). Text color chosen by `pillTextColor(bgHex)`
  returning `"#1a1a1a"` or `"#fff"` (palette runs `#C79A44` gold → `#BD5240`
  dark red, fixed dark text would be unreadable).
- The pill kind is a property of **render context**, never of the tag name. A
  name can be both a project tag and a segment tag.

Shared CSS (Task 2) is defined once; component-specific sizing tweaks stay
where needed, layered on top of `.pill`.

Non-goals (do NOT do): per-tag color customisation; renaming/merging tags; DB
schema change; new npm dependency; new Rust command; touching
`src-tauri/src/lib.rs` or any SQL migration.

TagManagerModal rows: **no change** — a name there can be both kinds; the
existing counts carry the distinction.

FilterBar project-tag filter chip: **neutral slate** solid pill (drops `#`, goes
solid slate — not a project color, since it aggregates many projects).

Conventions (from project AGENTS.md): TypeScript strict, `noUnusedLocals` /
`noUnusedParameters`; tabs for indent; double quotes; one CSS file per
component; design tokens are CSS custom properties on `:root` in `App.css`.
Frontend talks to the DB via `plugin-sql` — no Rust commands. `*.test.ts` files
are excluded from the `tsc` build; pure-helper tests run via `deno test src/`.
Build check is `npm run build` (tsc + vite). Biome config exists but is not
wired into a script.

## Task 1: `src/lib/color.ts` pure module

Create `src/lib/color.ts` exporting:

```ts
export function pillTextColor(bgHex: string): string
```

- Input is a hex color like `"#C79A44"` (uppercase or lowercase, with or
  without leading `#` — be lenient on casetag and leading `#`).
- Compute per-channel linear light per sRGB→linear: `c / 255`, then
  `c <= 0.03928 ? c/12.92 : ((c+0.055)/1.055)^2.4`. Relative luminance
  `L = 0.2126*R + 0.7152*G + 0.0722*B`.
- Return `"#1a1a1a"` when the background is light (`L` above the chosen
  threshold) and `"#fff"` when dark. Use threshold `0.179` (standard WCAG
  luminance contrast midpoint is fine; document the constant with a
  `ponytail:`-style note is NOT required — keep it clean, just a named const).
- Add a `demo()` self-check runnable via `deno run` OR a `color.test.ts`
  runnable via `deno test`. Cover: light gold `#C79A44` → `"#1a1a1a"`; dark red
  `#BD5240` → `"#fff"`; white `#ffffff` → `"#1a1a1a"`; black `#000000` → `"#fff"`.
  No test framework beyond Deno's `assert`/`assertEquals` from `jsr:@std/assert`
  (match `src/lib/time.test.ts` style). Mark `/// <reference lib="deno.ns" />`
  at top of the test file if you make one.
- Use TDD: write the test first, watch it fail (RED), implement, watch it pass
  (GREEN). Report both.

Business: no DB, no React. One file `src/lib/color.ts` (plus optionally
`src/lib/color.test.ts`). Do not wire it into any component here — later tasks
import it.

## Task 2: Shared `.pill` CSS classes in App.css

Add three shared classes once in `src/App.css` (after the `:root` tokens, before
component-ish rules — keep it near the design tokens as the spec says):

- `.pill` — base: `display: inline-flex; align-items: center; gap: 4px;
  font-family: "IBM Plex Mono", monospace; font-size: 10.5px; padding: 3px 8px;
  border-radius: 20px; white-space: nowrap; line-height: 1;`. (These match the
  current segment `.tag` size so the diff is just a class swap later.)
- `.pill--seg` — ghost: `1px solid` subtle border (use `var(--panel-edge)` /
  a muted ink border that reads on the panel `#f4f0e6` background — pick a
  subtle value, e.g. `rgba(34,32,27,0.25)`), near-transparent fill
  (e.g. `rgba(34,32,27,0.04)`), text color a muted ink (`#514b3e`, the current
  segment tag text). The leading `#` glyph must render **dimmer** than the
  name. Implementation choice is the implementer's: a `<span class="pill-glyph">`
  wrapper styled with reduced opacity, OR an `::before` content. If using
  `::before`, expose a `.pill--seg::before { content: "#"; opacity: .5;
  margin-right: 1px; }` so callers render `name` only and the glyph is pure
  CSS. **Prefer the `::before` approach** (no per-call JSX change beyond the
  class) but keep the name readable. (For removable combobox chips, the `×`
  button stays; the glyph styling must not collide with the remove button.)
- `.pill--proj` — solid: `background: var(--proj-color, var(--brass));` and
  `color` is **set inline** by the caller via `style` (computed from
  `pillTextColor`), because the color depends on the specific project. So
  `.pill--proj` only sets the fill from the CSS var and inherits text color
  from the inline style. No `#` glyph for project pills.

Do NOT remove the existing per-component `.tag` rules yet — Tasks 4 and 5 switch
callers to `.pill` and clean those up. This task only ADDS the shared classes.
Verify with `npm run build` (no new unused CSS will trip anything; just ensure
it compiles). No test.

## Task 3: `TagCombobox` `variant` prop

`src/components/TagCombobox.tsx` is shared by three callers and renders both
kinds (ActiveCard + EntryEditForm → segment; ProjectList edit → project).

Add a prop:

```ts
variant?: "segment" | "project"; // default "segment"
color?: string; // project-variant: the owning project's hex color
```

- Chips (the rendered `value` items) use the `#`-ghost style
  (`.pill .pill--seg`) when `variant === "segment"`, and the solid-colored
  style (`.pill .pill--proj`, inline `background: var(--proj-color)` set from
  `color`, text color via `pillTextColor(color)`) when `variant === "project"`.
  For the project variant drop the `#` glyph; render only `name`.
- Keep the existing `×` remove button working; it sits inside the pill.
- The suggestion dropdown (`<li>` options) follows the same `variant` styling
  for each option line (segment options shown as `#name` ghost; project options
  as `name` solid). The dropdown's existing hover/`brass-dim` highlight can stay
  — do not regress it.
- Replace the component-local `.tag` chip styling in `TagCombobox.css` with the
  `.pill` classes; remove now-dead `.tag` rules from `TagCombobox.css` (they
  are component-local, safe to remove here). Leave `.tag-input-wrap`,
  `.tag-input`, `.tag-dropdown` etc. untouched.
- Import `pillTextColor` from `../lib/color.ts`.
- Do NOT change callers yet — Task 4 and Task 5 pass the new props. (All three
  callers omitting `variant` defaults to `"segment"`, which matches two of them;
  ProjectList will be updated in Task 5.)

Verify with `npm run build`. Self-review the combobox still renders plain when
no `color` is given for the project variant (fall back to `--brass`).

## Task 4: Segment-tag surfaces → ghost `#` pills

Switch every segment-tag render site to `.pill .pill--seg` (ghost, `#` glyph).
Where the glyph is produced by the chosen `::before` approach from Task 2,
render only `name` in the markup. Replace per-component `.tag` solid-fill rules
with thin sizing overrides layered on `.pill` where needed.

Surfaces:

1. `src/components/EntryItem.tsx` + `EntryItem.css` — `.stub-tags .tag` →
   `.stub-tags .pill.pill--seg`. Remove the now-dead `.stub-tags .tag` rule.
   `--proj-color` is already on the `.stub` row; segment pills do not need it.
2. `src/components/HistoryRow.tsx` + `HistoryRow.css` — `.hrow-tags .tag` and
   `.tag.tag-more` → ghost pills. The `+N` "more" pill stays ghost too (no `#`
   glyph on the more pill — it is a count, not a name; keep its content as
   `+N` with no `#`). Remove now-dead `.hrow-tags .tag` rules. HistoryRow's
   pills may stay the base 10.5px (spec: "Component-specific sizing tweaks stay
   where needed (e.g. HistoryRow's slightly smaller pill)" — only shrink if the
   base looks too big; otherwise leave base size).
3. `src/components/ActiveCard.tsx` — passes `TagCombobox`. Add
   `variant="segment"` (default, optional) — no markup change needed if
   default; but pass it explicitly for clarity.
4. `src/components/EntryEditForm.tsx` — passes `TagCombobox`; add
   `variant="segment"` (explicit).
5. `src/components/StatsBar.tsx` + `StatsBar.css` — `.stat-tag` currently
   renders `#{name} {mins}` as plain mono text (not a pill). Change to a ghost
   pill for the tag-name part: render `<span class="pill pill--seg">{name}</span>`
   followed by the minutes text. Keep the minutes label outside the pill.
   (Drop the literal `#` from the JSX since the `::before` glyph supplies it.)
6. `src/components/FilterBar.tsx` + `FilterBar.css` — the **segment-tag** chip
   group already renders labels `#${t}`. Apply the ghost pill styling to those
   chips: switch the segment-tag `chip-filter`s to use `.pill .pill--seg`
   classes (in addition to `chip-filter`). Since the labels already include `#`,
   and the ghost glyph is produced via `::before`, **drop the `#` from the label
   string** so you don't get `##name`. Keep the chip's existing click/hover/
   active behavior (`.chip-filter.active` stays). Project-tag chip group is
   Task 5.

Verify with `npm run build` and a manual check that segment pills read
`#name` with a dim `#`. Dedup: do not leave duplicate `.tag` styles that are
now unused.

## Task 5: Project-tag surfaces → solid colored pills

1. `src/components/ProjectList.tsx` + `ProjectList.css`:
   - `.project-tags .tag` (currently renders `#{tag}` with muted translucent
     fill) → `.project-tags .pill.pill--proj`. Render only `name` (drop the `#`).
     Set inline `style={{ background: p.color, color: pillTextColor(p.color) }}`
     per pill. Remove the now-dead `.project-item .tag` CSS rule.
   - The edit-mode `TagCombobox` (inside `item(p)` editing branch): pass
     `variant="project"` and `color={editColor}` (the project being edited's
     color; falls back to `--brass` via CSS if absent).
2. `src/components/FilterBar.tsx` + `FilterBar.css` — the **project-tag** chip
   group. Drop the `#` from the label (currently `#${t}`). Make it a **neutral
   slate** solid pill (no project color — it aggregates many projects, so a
   single project color would mislead). Use `.pill .pill--proj` with an inline
   slate background override, OR a dedicated `.pill--neutral` modifier — pick
   the smaller diff (an inline slate `background` + `pillTextColor(slate)` text
   color is fine). Slate value: `#8a9490` (the existing `--slate` token) with
   white text. Keep the chip's existing click/hover/active behavior.
   - Note: Task 4 already edited FilterBar for the segment chip; this task
     edits the project chip in the same file. Both edits land on
     `tag-pill-differentiation`; resolve cleanly.

Verify with `npm run build`. Confirm project pills render `name` with a solid
project-color fill and readable text; FilterBar project chips render `name`
slate solid with no `#`; FilterBar segment chips still render `#name` ghost.

After Task 5: the whole branch is feature-complete. Final review uses the
`hunk-review` skill (path printed by `hunk skill path`).