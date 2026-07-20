# Time Tracker

Desktop time-tracking app. Tauri v2 shell (Rust backend) wrapping a React 19 + TypeScript frontend, persisted to a local SQLite database.

## Tech Stack

- **Frontend:** React 19, TypeScript 5.8 (strict), Vite 7, React Compiler (babel plugin), plain CSS
- **Backend:** Rust, Tauri v2, `tauri-plugin-sql` (SQLite), `tauri-plugin-opener`
- **Package manager:** Deno (via `deno.json` + `deno.lock`). `package.json` removed; npm-based tooling is no longer required. `just` is the day-to-day entry point for the full Tauri app.
- **DB:** SQLite via `tauri-plugin-sql`, preloaded in `tauri.conf.json` as `sqlite:time-tracker.db`. Migrations live in `src-tauri/sql/`.

## Commands

```bash
deno task dev        # Vite dev server (port 1420, HMR on 1421)
deno task build      # tsc + vite build
deno task preview    # preview production build
deno task tauri dev  # full app: Rust + frontend, hot reload
deno task tauri build # production desktop bundle
deno task check      # Biome lint + format check
deno task format     # Biome format --write
deno task test       # pure-helper tests in src/lib/*.test.ts (excluded from tsc)
just                 # alias for `deno task tauri dev` (see Justfile)
```

`biome.json` configures Biome (tabs, double quotes); run `deno task check` / `deno task format`.

## Architecture

```
src/                   # Frontend
  main.tsx             # mounts <App /> into #root
  App.tsx              # root: <StoreProvider><Layout /></StoreProvider>
  App.css              # global layout + design tokens (CSS custom properties)
  lib/
    db.ts              # typed plugin-sql access (every fn calls Database.load)
    store.tsx          # StoreProvider + useStore() context; no state library
    types.ts           # shared TS types (Project, Task, Segment, …)
    time.ts            # pure helpers: fmtDuration, weekBounds, todayBounds, …
    time.test.ts       # Deno tests for time.ts (excluded from tsc)
  components/          # one .tsx + .css per component, no global CSS modules
    ActiveCard.* EntryList.* EntryItem.* EntryEditForm.*
    FilterBar.* Header.* LogHeader.* Main.* ProjectList.*
    Sidebar.* WeekSummary.* LifetimeSummary.*
src-tauri/
  src/lib.rs           # Tauri setup: registers SQL migrations + opener (no #[tauri::command] yet)
  src/main.rs          # binary entry → calls lib::run()
  sql/0000_init.sql     # core schema: project, tag, task, segment, joins
  sql/0001_test_data.sql
  sql/0002_project_color.sql  # adds project.color, project.archived_at
  capabilities/default.json  # Tauri v2 capability permissions
  tauri.conf.json      # app/window/bundle; preloads sqlite:time-tracker.db
```

**Flow:** React talks to SQLite directly via `@tauri-apps/plugin-sql`. All data access is concentrated in `src/lib/db.ts`; the rest of the app imports from there. No Rust commands yet — the DB is local and single-user, so SQLite FK/NOT NULL constraints are the trust boundary. The shared store (`src/lib/store.tsx`) fetches once on mount and exposes `refresh()` after every mutation.

`.pi/specs/` holds design docs; `.pi/plans/` holds implementation plans. Save new ones there (not the repo root).

## Database Schema

`src-tauri/sql/0000_init.sql` defines `project`, `tag`, `task`, `segment`, `segment_tag`, `project_tag`. Core entity is `segment` (start/end timestamps linked to a project and optional task); tags attach to segments and projects via join tables. Indexes on `segment.project_id`, `segment.start_timestamp`, `segment.task_id`, `task.project_id`.

`0002_project_color.sql` adds `project.color TEXT NOT NULL DEFAULT '#C79A44'` and `project.archived_at INTEGER` (NULL = active). Migrations are registered in `lib.rs`; add new ones with the next `version` number.

## Conventions

- TypeScript strict mode with `noUnusedLocals` and `noUnusedParameters` — remove unused vars or the build fails. `*.test.ts` files are excluded from the tsc build.
- Tabs for indent, double quotes for strings (Biome config in `biome.json`).
- One CSS file per component in `src/components/`; design tokens live as CSS custom properties on `:root` in `App.css`.
- Frontend-direct DB access via `plugin-sql`; add a typed function to `src/lib/db.ts` rather than reaching for a new Rust command. If you do need a Rust command, add it to `src-tauri/src/lib.rs` decorated with `#[tauri::command]` and register it in `run()`'s `invoke_handler`; the frontend calls it with `import { invoke } from "@tauri-apps/api/core"`.
- New SQL migrations: increment the prefix (`0001_*.sql`, `0002_*.sql`, …) and add them to the `migrations` vec in `lib.rs` with the next `version` number.
- No routing or global state library — `StoreProvider` (`src/lib/store.tsx`) is the only state container; keep it minimal until needed.
- At most one open segment exists at a time; `db.punchIn` guards this and the UI disables the punch button while a segment is running.
- Skills live in `.agents/skills/`. The `obra/superpowers` set is bundled: `using-superpowers` (start here), `brainstorming` (before any creative work), `writing-plans` / `executing-plans` / `subagent-driven-development` (multi-step features), `systematic-debugging` / `test-driven-development` / `verification-before-completion` (bugs and fixes), `dispatching-parallel-agents` (2+ independent tasks), `using-git-worktrees` / `finishing-a-development-branch` (isolation and merge), `requesting-code-review` / `receiving-code-review`, `writing-skills`. `frontend-design` (from `anthropics/skills`) — consult when shaping UI. Hashes live in `skills-lock.json`; the lock pins skill content and should be regenerated when skills change.

## Start Here

`src/lib/db.ts` — typed data access. `src/lib/store.tsx` — store/context wiring. `src/App.tsx` — component tree. `src-tauri/src/lib.rs` — Tauri setup, migrations, and (future) Rust commands. Design intent for the current view lives in `.pi/specs/2026-07-14-today-view-design.md`.
