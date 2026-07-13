# Time Tracker

Desktop time-tracking app. Tauri v2 shell (Rust backend) wrapping a React 19 + TypeScript frontend, persisted to a local SQLite database.

## Tech Stack

- **Frontend:** React 19, TypeScript 5.8 (strict), Vite 7, React Compiler (babel plugin), plain CSS
- **Backend:** Rust, Tauri v2, `tauri-plugin-sql` (SQLite), `tauri-plugin-opener`
- **Package manager:** Deno — `deno.lock` present, `tauri.conf.json` before-dev/before-build invoke `deno task dev` / `deno task build`. Use `deno task` not `npm run`.
- **DB:** SQLite via `tauri-plugin-sql`. Migrations live in `src-tauri/sql/` (currently `0000_init.sql`).

## Commands

```bash
deno task dev        # Vite dev server (port 1420, HMR on 1421)
deno task build      # tsc + vite build
deno task preview    # preview production build
deno task tauri dev  # full app: Rust + frontend, hot reload
deno task tauri build# production desktop bundle
```

No test framework, no linter, no formatter configured yet.

## Architecture

```
src/                 # Frontend
  main.tsx           # mounts <App /> into #root
  App.tsx            # main component (still scaffold)
src-tauri/
  src/lib.rs         # Tauri setup: SQL plugin, opener, commands exposed via #[tauri::command]
  src/main.rs        # binary entry → calls lib::run()
  sql/0000_init.sql  # SQLite schema
  capabilities/default.json  # Tauri v2 capability permissions
  tauri.conf.json    # app/window/bundle config
```

**Flow:** React frontend calls Rust via `@tauri-apps/api` `invoke()`. Rust commands live in `src-tauri/src/lib.rs` and are registered in the `invoke_handler` of `run()`. Database access goes through `tauri-plugin-sql` — migration `0000_init.sql` runs on startup against `sqlite:time-tracker.db`.

## Database Schema

Tables in `src-tauri/sql/0000_init.sql`: `project`, `tag`, `task`, `segment`, `segment_tag`, `project_tag`. Core entity is `segment` (start/end timestamps linked to a project and optional task); tags attach to segments and projects via join tables. Indexes on `segment.project_id`, `segment.start_timestamp`, `segment.task_id`, `task.project_id`.

## Conventions

- TypeScript strict mode with `noUnusedLocals` and `noUnusedParameters` — remove unused vars or the build fails.
- Add new Rust commands in `src-tauri/src/lib.rs` decorated with `#[tauri::command]` and register them in the `run()` `invoke_handler`. Frontend calls them with `import { invoke } from "@tauri-apps/api/core"`.
- New SQL migrations: increment the prefix (`0001_*.sql`) and ensure they're wired into the migration list in `lib.rs`.
- No routing or state-management library yet — keep it minimal until needed.
- Skills available in `.agents/skills/`: `frontend-design` (consult when shaping UI). Lock file: `skills-lock.json`.

## Start Here

`src-tauri/src/lib.rs` — backend entry, plugin registration, and command surface. `src/App.tsx` for frontend work.