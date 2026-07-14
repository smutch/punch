# "Today" View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the Punch "today" time-tracking UI (active card, today's log with inline edit, project sidebar with today's hours, this-week bars, lifetime totals, archived-projects fold, filters) in idiomatic React 19 + TypeScript, persisted to local SQLite via `@tauri-apps/plugin-sql`.

**Architecture:** Frontend-direct data access — one typed `src/lib/db.ts` module wrapping `Database.load("sqlite:time-tracker.db")` queries. Shared state via a single React Context store (`src/lib/store.tsx`) that fetches everything up-front and refreshes after each mutation. No new Rust commands; only one SQL migration adding `color` and `archived_at` to `project`, wired into the existing migration vec in `lib.rs`. Components are small focused files with per-component plain CSS modules, reproducing the mockup's tokens.

**Tech Stack:** React 19 + React Compiler (babel plugin), TypeScript 5.8 strict (`noUnusedLocals`, `noUnusedParameters`), Vite 7, Tauri v2, `tauri-plugin-sql` (SQLite), plain CSS. Commands run through `deno task`.

## Global Constraints

- Package manager is **Deno** — use `deno task dev` / `deno task build` / `deno task tauri dev`. Do **not** introduce `npm run`.
- TypeScript strict, `noUnusedLocals` and `noUnusedParameters` are on — any unused var/param fails the build. Remove them.
- Biome is configured (`biome.json`): tabs for indent, **double quotes**, `organizeImports` on. Match this style.
- No comments in code unless explicitly requested (project rule).
- No new dependencies. Reuse `@tauri-apps/plugin-sql`, `@tauri-apps/api`, `react`, `react-dom` only.
- `src-tauri/sql/` migrations increment prefix; new migration is `0002_project_color.sql` and is registered as version 3 in `lib.rs`.
- Single shared invariant: **at most one open segment** (`end_timestamp IS NULL`) exists at any time. Enforced in `punchIn`.
- No commit unless a task's step explicitly says to commit. Commit messages follow `feat:`/`fix:`/`chore:` conventional style.

**Commands used throughout:**
- Typecheck + build: `deno task build` (runs `tsc && vite build`; tsc errors fail it)
- Dev: `deno task dev`
- Full app smoke: `deno task tauri dev`
- Tests: `deno test` (discovers `*.test.ts`)

---

## File Structure

Files created/modified:

- `src-tauri/sql/0002_project_color.sql` — new migration (cols)
- `src-tauri/src/lib.rs` — wire migration version 3; **remove** the unused `greet` command + its `invoke_handler` entry
- `src/lib/types.ts` — shared TS types
- `src/lib/time.ts` — pure date/duration helpers
- `src/lib/time.test.ts` — deno test self-checks for time helpers
- `src/lib/db.ts` — all SQL access via plugin-sql
- `src/lib/store.tsx` — `StoreProvider` + `useStore()` Context
- `index.html` — add Google Fonts `<link>`s, set `<title>` to "Punch"
- `src/App.tsx` — compose `<StoreProvider>` + layout
- `src/App.css` — `:root` tokens + global resets (new boundaries)
- `src/main.tsx` — unchanged except import path stays
- `src/components/Header.tsx` + `Header.css`
- `src/components/Sidebar.tsx` + `Sidebar.css`
- `src/components/ProjectList.tsx` + `ProjectList.css`
- `src/components/WeekSummary.tsx` + `WeekSummary.css`
- `src/components/LifetimeSummary.tsx` + `LifetimeSummary.css`
- `src/components/Main.tsx` + `Main.css`
- `src/components/ActiveCard.tsx` + `ActiveCard.css`
- `src/components/LogHeader.tsx` + `LogHeader.css`
- `src/components/FilterBar.tsx` + `FilterBar.css`
- `src/components/EntryList.tsx` + `EntryList.css`
- `src/components/EntryItem.tsx` + `EntryItem.css`
- `src/components/EntryEditForm.tsx` + `EntryEditForm.css`
- `src/vite-env.d.ts` — keep as-is (`*.css` imports already typed by Vite client types)

Responsibility boundaries: `db.ts` owns SQL only, no React; `store.tsx` owns shared state and the mutate→refresh pattern; `time.ts` owns pure helpers (testable without Tauri); components read `useStore()` for shared data and keep UI-local state in themselves.

---

## Task 1: Schema migration + remove `greet`

**Files:**
- Create: `src-tauri/sql/0002_project_color.sql`
- Modify: `src-tauri/src/lib.rs` (migration vec at ~line 14, `greet` fn at line 5, `invoke_handler` at ~line 38)

**Interfaces:**
- Consumes: existing migration list in `lib.rs`
- Produces: `project` table now has `color TEXT NOT NULL DEFAULT '#C79A44'` and `archived_at INTEGER` (nullable). Later tasks select these columns.

- [ ] **Step 1: Create the migration file**

`src-tauri/sql/0002_project_color.sql`:

```sql
ALTER TABLE project ADD COLUMN color TEXT NOT NULL DEFAULT '#C79A44';
ALTER TABLE project ADD COLUMN archived_at INTEGER;
```

- [ ] **Step 2: Wire it into lib.rs and delete greet**

Replace the top of `src-tauri/src/lib.rs` so the file is:

```rust
use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "create_initial_tables",
            sql: include_str!("../sql/0000_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "seed_test_data",
            sql: include_str!("../sql/0001_test_data.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "project_color_and_archived",
            sql: include_str!("../sql/0002_project_color.sql"),
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:time-tracker.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

(Removes `greet` and its `invoke_handler` line; nothing else calls `greet` except the v0 scaffold we will replace.)

- [ ] **Step 3: Delete the now-orphan dev DB so the new migration runs**

The preload db lives in the Tauri app-data dir. To force migration 3 to run on next `tauri dev`, delete it:

```bash
rm -f ~/Library/Application\ Support/com.smutch.time-tracker/time-tracker.db*
```

- [ ] **Step 4: Build the Rust side to confirm it compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml`
Expected: compiles; `greet` removed cleanly. (If `cargo` is unavailable in your sandbox, assert via `deno task tauri dev` smoke in Step 5 instead.)

- [ ] **Step 5: Smoke — verify migration ran**

Run: `deno task tauri dev`
Expected: app window opens, devtools console shows no migration/sql errors. In the Tauri devtools console run:

```js
const { default: Database } = await import("@tauri-apps/plugin-sql");
const db = await Database.load("sqlite:time-tracker.db");
const rows = await db.select("PRAGMA table_info(project);");
console.table(rows);
```

Expected: a row with `name: "color"` and a row with `name: "archived_at"`. Quit the app.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/sql/0002_project_color.sql src-tauri/src/lib.rs
git commit -m "feat(db): add color + archived_at columns, drop greet scaffold"
```

---

## Task 2: Pure time helpers (TDD)

**Files:**
- Create: `src/lib/time.ts`
- Test: `src/lib/time.test.ts`

**Interfaces:**
- Produces (all exported from `src/lib/time.ts`):
  - `fmtDuration(totalSeconds: number): string` → `"HH:MM:SS"` (zero-padded; days roll into H, so 90 000 s → `25:00:00`)
  - `minsToLabel(mins: number): string` → `"<h>h <m>m"` for `mins >= 60`, else `"<m>m"`; `0` → `"0m"`
  - `todayBounds(date: Date): { start: number; end: number }` → unix seconds for local midnight today and local midnight tomorrow
  - `weekBounds(date: Date): { start: number; end: number }` → unix seconds for local Monday 00:00 of the week containing `date` and the next Monday 00:00 (ISO Mon–Sun)
  - `toLocalHHMM(unixSec: number): string` → `"HH:MM"` 24h local
  - `fromLocalHHMM(hhmm: string, baselineDate: Date): number` → unix seconds for `baselineDate`'s local day at `HH:MM`

- [ ] **Step 1: Write the failing tests**

`src/lib/time.test.ts`:

```ts
import { assert, assertEquals } from "jsr:@std/assert";
import { fmtDuration, minsToLabel, todayBounds, weekBounds, toLocalHHMM, fromLocalHHMM } from "./time.ts";

Deno.test("fmtDuration pads and rolls hours past 24", () => {
  assertEquals(fmtDuration(0), "00:00:00");
  assertEquals(fmtDuration(5), "00:00:05");
  assertEquals(fmtDuration(65), "00:01:05");
  assertEquals(fmtDuration(3661), "01:01:01");
  assertEquals(fmtDuration(90000), "25:00:00");
});

Deno.test("minsToLabel formats", () => {
  assertEquals(minsToLabel(0), "0m");
  assertEquals(minsToLabel(5), "5m");
  assertEquals(minsToLabel(60), "1h 0m");
  assertEquals(minsToLabel(90), "1h 30m");
});

Deno.test("todayBounds returns exactly 24h apart and contains now", () => {
  const now = new Date(2026, 6, 14, 13, 30);
  const { start, end } = todayBounds(now);
  assertEquals(end - start, 86400);
  assertEquals(start % 86400, 0);
  assert(start <= Math.floor(now.getTime() / 1000));
  assert(end > Math.floor(now.getTime() / 1000));
});

Deno.test("weekBounds is 7 days and starts Monday", () => {
  const wed = new Date(2026, 6, 15, 9, 0);
  const { start, end } = weekBounds(wed);
  assertEquals(end - start, 7 * 86400);
  const dow = new Date(start * 1000).getDay();
  assertEquals(dow, 1);
});

Deno.test("toLocalHHMM and fromLocalHHMM round-trip", () => {
  const d = new Date(2026, 6, 14, 0, 0);
  const sec = fromLocalHHMM("09:05", d);
  assertEquals(toLocalHHMM(sec), "09:05");
});

Deno.test("fromLocalHHMM rolls minute parsing", () => {
  const d = new Date(2026, 6, 14, 0, 0);
  assertEquals(fromLocalHHMM("00:00", d), todayBounds(d).start);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `deno test src/lib/time.test.ts`
Expected: FAIL — cannot resolve `./time.ts` (module not found).

- [ ] **Step 3: Write the implementation**

`src/lib/time.ts`:

```ts
const DAY = 86400;

export function fmtDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function minsToLabel(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${rem}m`;
}

function atLocalMidnight(d: Date): number {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  return Math.floor(x.getTime() / 1000);
}

export function todayBounds(date: Date): { start: number; end: number } {
  const start = atLocalMidnight(date);
  return { start, end: start + DAY };
}

export function weekBounds(date: Date): { start: number; end: number } {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const dow = midnight.getDay();
  const offset = dow === 0 ? 6 : dow - 1;
  const monday = new Date(midnight);
  monday.setDate(midnight.getDate() - offset);
  const start = Math.floor(monday.getTime() / 1000);
  return { start, end: start + 7 * DAY };
}

export function toLocalHHMM(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalHHMM(hhmm: string, baselineDate: Date): number {
  const [h, m] = hhmm.split(":").map((x) => Number(x));
  const d = new Date(
    baselineDate.getFullYear(),
    baselineDate.getMonth(),
    baselineDate.getDate(),
    h,
    m,
    0,
    0,
  );
  return Math.floor(d.getTime() / 1000);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `deno test src/lib/time.test.ts`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/time.ts src/lib/time.test.ts
git commit -m "feat(lib): add pure time/duration helpers with deno tests"
```

---

## Task 3: Shared types

**Files:**
- Create: `src/lib/types.ts`

**Interfaces:**
- Produces (exported from `src/lib/types.ts`):
  - `Project = { id: number; name: string; color: string; archived_at: number | null; created_at: number }`
  - `Task = { id: number; project_id: number; name: string; created_at: number }`
  - `Segment = { id: number; project_id: number; task_id: number | null; start_timestamp: number; end_timestamp: number | null }`
  - `SegmentRow` (DB rows after join, used by UI): `{ id: number; project_id: number; task_id: number | null; start_timestamp: number; end_timestamp: number; project_name: string; project_color: string; task_name: string | null; tags: string[] }`
  - `ProjectTotal = { project_id: number; mins: number }`
  - `OpenSegment` (resume): `{ id: number; project_id: number; task_id: number | null; start_timestamp: number; project_name: string; project_color: string; task_name: string | null; tags: string[] }`
  - `UpdateSegmentInput = { projectId: number; taskId: number | null; start: number; end: number; tags: string[] }`

- [ ] **Step 1: Write the file**

`src/lib/types.ts`:

```ts
export type Project = {
  id: number;
  name: string;
  color: string;
  archived_at: number | null;
  created_at: number;
};

export type Task = {
  id: number;
  project_id: number;
  name: string;
  created_at: number;
};

export type Segment = {
  id: number;
  project_id: number;
  task_id: number | null;
  start_timestamp: number;
  end_timestamp: number | null;
};

export type SegmentRow = {
  id: number;
  project_id: number;
  task_id: number | null;
  start_timestamp: number;
  end_timestamp: number;
  project_name: string;
  project_color: string;
  task_name: string | null;
  tags: string[];
};

export type OpenSegment = {
  id: number;
  project_id: number;
  task_id: number | null;
  start_timestamp: number;
  project_name: string;
  project_color: string;
  task_name: string | null;
  tags: string[];
};

export type ProjectTotal = {
  project_id: number;
  mins: number;
};

export type UpdateSegmentInput = {
  projectId: number;
  taskId: number | null;
  start: number;
  end: number;
  tags: string[];
};
```

- [ ] **Step 2: Verify typecheck**

Run: `deno task build`
Expected: PASS (no errors). `tsc` resolves the new file fine.

- [ ] **Step 3: Commit**

```bash
git add src/lib/types.ts
git commit -m "feat(lib): add shared TS types"
```

---

## Task 4: Database access module (`db.ts`)

**Files:**
- Create: `src/lib/db.ts`

**Interfaces:**
- Consumes: `src/lib/types.ts`, `@tauri-apps/plugin-sql` (default import `Database`), `src/lib/time.ts` (`todayBounds`, `weekBounds`)
- Produces (exported from `src/lib/db.ts`). All async; `Database.load("sqlite:time-tracker.db")` is called once and cached in module scope:
  - `listProjects(opts?: { includeArchived?: boolean }): Promise<Project[]>` — returns active projects by default; all when `includeArchived === true`, ordered by `created_at`
  - `createProject(name: string, color: string): Promise<number>` — inserts a new active project, returns `id`
  - `archiveProject(id: number, archived: boolean): Promise<void>` — sets `archived_at = unixepoch('now')` when archiving, `NULL` when un-archiving
  - `getOpenSegment(): Promise<OpenSegment | null>`
  - `punchIn(projectId: number, taskId: number | null): Promise<number>` — inserts open segment; throws if an open segment already exists (guard via `SELECT count(*)`)
  - `punchOut(segmentId: number): Promise<void>` — sets `end_timestamp = unixepoch('now')`
  - `updateSegment(id: number, input: UpdateSegmentInput): Promise<void>` — updates row + replaces `segment_tag` via `ensureTag` (closed segments only)
  - `updateRunningSegment(id: number, projectId: number, taskId: number | null): Promise<void>` — updates only `project_id`/`task_id` of an open segment; leaves `end_timestamp` NULL
  - `deleteSegment(id: number): Promise<void>`
  - `getTodaySegments(): Promise<SegmentRow[]>` — today's closed segments joined + ordered by `start_timestamp` ascending
  - `getTodayProjectTotals(): Promise<ProjectTotal[]>`
  - `getProjectTotals(start: number, end: number | null): Promise<ProjectTotal[]>` — per-project sum of `(end_timestamp - start_timestamp)/60` for closed segments starting within `[start, end)`; `end === null` means to-now
  - `listTasksForProject(projectId: number): Promise<Task[]>`
  - `createTask(projectId: number, name: string): Promise<number>` — returns `id`
  - `listAllTags(): Promise<string[]>` — sorted unique lowercase names
  - `ensureTag(name: string): Promise<number>` — find-or-create by `LOWER(name)`, returns `id`
  - `setSegmentTags(segmentId: number, tagNames: string[]): Promise<void>` — deletes existing `segment_tag` rows, then inserts via `ensureTag` for each name

- [ ] **Step 1: Write the module**

`src/lib/db.ts`:

```ts
import Database from "@tauri-apps/plugin-sql";
import type {
  OpenSegment,
  Project,
  ProjectTotal,
  SegmentRow,
  Task,
  UpdateSegmentInput,
} from "./types.ts";
import { todayBounds, weekBounds } from "./time.ts";

const DB_URI = "sqlite:time-tracker.db";
let dbPromise: Promise<Database> | null = null;

function db(): Promise<Database> {
  if (!dbPromise) dbPromise = Database.load(DB_URI);
  return dbPromise;
}

function normalizeTag(name: string): string {
  return name.trim().toLowerCase();
}

function splitTags(csv: string | null): string[] {
  if (!csv) return [];
  return csv
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

export async function listProjects(opts?: {
  includeArchived?: boolean;
}): Promise<Project[]> {
  const conn = await db();
  const where = opts?.includeArchived ? "" : "WHERE archived_at IS NULL";
  return conn.select<Project[]>(
    `SELECT id, name, color, archived_at, created_at FROM project ${where} ORDER BY created_at, id;`,
  );
}

export async function createProject(name: string, color: string): Promise<number> {
  const conn = await db();
  const res = await conn.execute(
    "INSERT INTO project (name, color) VALUES (?, ?);",
    [name.trim(), color],
  );
  if (res.lastInsertId == null) throw new Error("createProject: no insert id");
  return res.lastInsertId;
}

export async function archiveProject(
  id: number,
  archived: boolean,
): Promise<void> {
  const conn = await db();
  if (archived) {
    await conn.execute(
      "UPDATE project SET archived_at = unixepoch('now') WHERE id = ?;",
      [id],
    );
  } else {
    await conn.execute("UPDATE project SET archived_at = NULL WHERE id = ?;", [
      id,
    ]);
  }
}

export async function getOpenSegment(): Promise<OpenSegment | null> {
  const conn = await db();
  const rows = await conn.select<
    Array<{
      id: number;
      project_id: number;
      task_id: number | null;
      start_timestamp: number;
      project_name: string;
      project_color: string;
      task_name: string | null;
      tags: string | null;
    }>
  >(
    `SELECT s.id, s.project_id, s.task_id, s.start_timestamp,
            p.name AS project_name, p.color AS project_color,
            t.name AS task_name,
            (SELECT group_concat(tag.name, ',') FROM segment_tag st
             JOIN tag ON tag.id = st.tag_id WHERE st.segment_id = s.id) AS tags
     FROM segment s
     JOIN project p ON p.id = s.project_id
     LEFT JOIN task t ON t.id = s.task_id
     WHERE s.end_timestamp IS NULL
     ORDER BY s.start_timestamp DESC LIMIT 1;`,
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: r.id,
    project_id: r.project_id,
    task_id: r.task_id,
    start_timestamp: r.start_timestamp,
    project_name: r.project_name,
    project_color: r.project_color,
    task_name: r.task_name,
    tags: splitTags(r.tags),
  };
}

export async function punchIn(
  projectId: number,
  taskId: number | null,
): Promise<number> {
  const conn = await db();
  const open = await conn.select<Array<{ c: number }>>(
    "SELECT count(*) AS c FROM segment WHERE end_timestamp IS NULL;",
  );
  if (open[0].c > 0) {
    throw new Error("An open segment already exists. Punch out first.");
  }
  const res = await conn.execute(
    "INSERT INTO segment (project_id, task_id, start_timestamp) VALUES (?, ?, unixepoch('now'));",
    [projectId, taskId],
  );
  if (res.lastInsertId == null) throw new Error("punchIn: no insert id");
  return res.lastInsertId;
}

export async function punchOut(segmentId: number): Promise<void> {
  const conn = await db();
  await conn.execute(
    "UPDATE segment SET end_timestamp = unixepoch('now') WHERE id = ?;",
    [segmentId],
  );
}

export async function updateSegment(
  id: number,
  input: UpdateSegmentInput,
): Promise<void> {
  const conn = await db();
  await conn.execute(
    "UPDATE segment SET project_id = ?, task_id = ?, start_timestamp = ?, end_timestamp = ? WHERE id = ?;",
    [input.projectId, input.taskId, input.start, input.end, id],
  );
  await setSegmentTags(id, input.tags);
}

export async function updateRunningSegment(
  id: number,
  projectId: number,
  taskId: number | null,
): Promise<void> {
  const conn = await db();
  await conn.execute(
    "UPDATE segment SET project_id = ?, task_id = ? WHERE id = ?;",
    [projectId, taskId, id],
  );
}

export async function deleteSegment(id: number): Promise<void> {
  const conn = await db();
  await conn.execute("DELETE FROM segment WHERE id = ?;", [id]);
}

export async function getTodaySegments(): Promise<SegmentRow[]> {
  const conn = await db();
  const { start, end } = todayBounds(new Date());
  const rows = await conn.select<
    Array<{
      id: number;
      project_id: number;
      task_id: number | null;
      start_timestamp: number;
      end_timestamp: number;
      project_name: string;
      project_color: string;
      task_name: string | null;
      tags: string | null;
    }>
  >(
    `SELECT s.id, s.project_id, s.task_id, s.start_timestamp, s.end_timestamp,
            p.name AS project_name, p.color AS project_color,
            t.name AS task_name,
            (SELECT group_concat(tag.name, ',') FROM segment_tag st
             JOIN tag ON tag.id = st.tag_id WHERE st.segment_id = s.id) AS tags
     FROM segment s
     JOIN project p ON p.id = s.project_id
     LEFT JOIN task t ON t.id = s.task_id
     WHERE s.end_timestamp IS NOT NULL
       AND s.start_timestamp >= ? AND s.start_timestamp < ?
     ORDER BY s.start_timestamp;`,
    [start, end],
  );
  return rows.map((r) => ({
    id: r.id,
    project_id: r.project_id,
    task_id: r.task_id,
    start_timestamp: r.start_timestamp,
    end_timestamp: r.end_timestamp,
    project_name: r.project_name,
    project_color: r.project_color,
    task_name: r.task_name,
    tags: splitTags(r.tags),
  }));
}

export async function getTodayProjectTotals(): Promise<ProjectTotal[]> {
  const { start, end } = todayBounds(new Date());
  return getProjectTotals(start, end);
}

export async function getProjectTotals(
  start: number,
  end: number | null,
): Promise<ProjectTotal[]> {
  const conn = await db();
  const rows = await conn.select<
    Array<{ project_id: number; mins: number }>
  >(
    `SELECT s.project_id,
            SUM((s.end_timestamp - s.start_timestamp) / 60) AS mins
     FROM segment s
     WHERE s.end_timestamp IS NOT NULL
       AND s.start_timestamp >= ?
       ${end == null ? "" : "AND s.start_timestamp < ?"}
     GROUP BY s.project_id;`,
    end == null ? [start] : [start, end],
  );
  return rows.map((r) => ({
    project_id: r.project_id,
    mins: r.mins == null ? 0 : Number(r.mins),
  }));
}

export async function listTasksForProject(projectId: number): Promise<Task[]> {
  const conn = await db();
  return conn.select<Task[]>(
    "SELECT id, project_id, name, created_at FROM task WHERE project_id = ? ORDER BY name, id;",
    [projectId],
  );
}

export async function createTask(
  projectId: number,
  name: string,
): Promise<number> {
  const conn = await db();
  const res = await conn.execute(
    "INSERT INTO task (project_id, name) VALUES (?, ?);",
    [projectId, name.trim()],
  );
  if (res.lastInsertId == null) throw new Error("createTask: no insert id");
  return res.lastInsertId;
}

export async function listAllTags(): Promise<string[]> {
  const conn = await db();
  const rows = await conn.select<Array<{ name: string }>>(
    "SELECT DISTINCT name FROM tag ORDER BY name;",
  );
  return rows.map((r) => r.name);
}

export async function ensureTag(name: string): Promise<number> {
  const conn = await db();
  const norm = normalizeTag(name);
  const rows = await conn.select<Array<{ id: number }>>(
    "SELECT id FROM tag WHERE LOWER(name) = ? LIMIT 1;",
    [norm],
  );
  if (rows.length > 0) return rows[0].id;
  const res = await conn.execute("INSERT INTO tag (name) VALUES (?);", [norm]);
  if (res.lastInsertId == null) throw new Error("ensureTag: no insert id");
  return res.lastInsertId;
}

export async function setSegmentTags(
  segmentId: number,
  tagNames: string[],
): Promise<void> {
  const conn = await db();
  await conn.execute("DELETE FROM segment_tag WHERE segment_id = ?;", [
    segmentId,
  ]);
  for (const raw of tagNames) {
    const norm = normalizeTag(raw);
    if (!norm) continue;
    const tagId = await ensureTag(norm);
    await conn.execute(
      "INSERT OR IGNORE INTO segment_tag (segment_id, tag_id) VALUES (?, ?);",
      [segmentId, tagId],
    );
  }
}

// re-export for components that want week bounds
export { weekBounds };
```

- [ ] **Step 2: Verify typecheck**

Run: `deno task build`
Expected: PASS.

- [ ] **Step 3: Smoke — exercise queries in devtools**

Run: `deno task tauri dev`, then in devtools console:

```js
const { default: Database } = await import("@tauri-apps/plugin-sql");
const db = await Database.load("sqlite:time-tracker.db");
console.log(await db.select("SELECT id, name, color, archived_at FROM project;"));
console.log(await db.select("SELECT count(*) AS c FROM segment;"));
```

Expected: projects now include `color` and `archived_at` columns; segment count matches seeded rows.

- [ ] **Step 4: Commit**

```bash
git add src/lib/db.ts
git commit -m "feat(lib): add typed db access module over plugin-sql"
```

---

## Task 5: Global styles, fonts, tokens

**Files:**
- Modify: `index.html`
- Modify (rewrite): `src/App.css`
- Modify: `src/main.tsx` (unchanged content — keep importing `App`; no edit needed unless import differs)

**Interfaces:**
- Produces: CSS custom properties on `:root` (`--ink`, `--graphite`, `--graphite-light`, `--panel`, `--panel-edge`, `--brass`, `--brass-dim`, `--green`, `--rust`, `--teal`, `--slate`, `--text-hi`, `--text-dim`), a dotted-grid body background, and the `--active-color` slot per-card. Components consume these tokens; no hardcoded hex inside components.

- [ ] **Step 1: Update index.html `<head>`**

Replace the `<head>` of `index.html` with:

```html
<head>
  <meta charset="UTF-8" />
  <link rel="icon" type="image/svg+xml" href="/vite.svg" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Punch</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link
    href="https://fonts.googleapis.com/css2?family=Roboto+Slab:wght@400;600;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap"
    rel="stylesheet"
  />
</head>
```

- [ ] **Step 2: Rewrite `src/App.css` with tokens + global resets**

```css
:root {
  --ink: #22201b;
  --graphite: #2e3230;
  --graphite-light: #3b403d;
  --panel: #f4f0e6;
  --panel-edge: #e4ddc9;
  --brass: #c79a44;
  --brass-dim: #8c6c31;
  --green: #6fa97c;
  --rust: #bd5240;
  --teal: #4c8a82;
  --slate: #8a9490;
  --text-hi: #f4f0e6;
  --text-dim: #b7beb9;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: var(--graphite);
  background-image: radial-gradient(
    circle at 1px 1px,
    rgba(255, 255, 255, 0.03) 1px,
    transparent 0
  );
  background-size: 14px 14px;
  color: var(--text-hi);
  font-family: "Inter", sans-serif;
  min-height: 100vh;
}

.app {
  max-width: 1180px;
  margin: 0 auto;
  padding: 28px 24px 60px;
}

.layout {
  display: grid;
  grid-template-columns: 220px 1fr;
  gap: 22px;
}

@media (max-width: 820px) {
  .layout {
    grid-template-columns: 1fr;
  }
}

.error-banner {
  background: var(--rust);
  color: var(--text-hi);
  padding: 8px 12px;
  border-radius: 6px;
  margin-bottom: 12px;
  font-family: "IBM Plex Mono", monospace;
  font-size: 12px;
}

.loading-banner {
  color: var(--text-dim);
  font-family: "IBM Plex Mono", monospace;
  font-size: 12px;
  padding: 12px 0;
}
```

- [ ] **Step 3: Verify the dev build compiles**

Run: `deno task build`
Expected: PASS (CSS import order/type unaffected).

- [ ] **Step 4: Commit**

```bash
git add index.html src/App.css
git commit -m "style: add design tokens, fonts, global reset"
```

---

## Task 6: Store provider + types wiring

**Files:**
- Create: `src/lib/store.tsx`

**Interfaces:**
- Consumes: `src/lib/db.ts` (all functions), `src/lib/types.ts`, `src/lib/time.ts` (`weekBounds`)
- Produces (exported from `src/lib/store.tsx`):
  - `StoreProvider` — component wrapping children
  - `useStore(): Store` where

    ```ts
    type Store = {
      loading: boolean;
      error: string | null;
      activeProjects: Project[];
      archivedProjects: Project[];
      todaySegments: SegmentRow[];
      openSegment: OpenSegment | null;
      weekTotals: ProjectTotal[];
      lifetimeTotals: ProjectTotal[];
      todayTotals: ProjectTotal[];
      allTags: string[];
      refresh: () => Promise<void>;
      clearError: () => void;
    };
    ```

  - Mutations live in `db.ts`; the store only exposes `refresh()` plus state. Components call `db.*` then `await refresh()` (or wrap in a helper `mutate` exported for convenience — see Step 1).

- [ ] **Step 1: Write the provider**

`src/lib/store.tsx`:

```tsx
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  getOpenSegment,
  getProjectTotals,
  getTodayProjectTotals,
  getTodaySegments,
  listAllTags,
  listProjects,
} from "./db.ts";
import { weekBounds } from "./time.ts";
import type {
  OpenSegment,
  Project,
  ProjectTotal,
  SegmentRow,
} from "./types.ts";

export type Store = {
  loading: boolean;
  error: string | null;
  activeProjects: Project[];
  archivedProjects: Project[];
  todaySegments: SegmentRow[];
  openSegment: OpenSegment | null;
  weekTotals: ProjectTotal[];
  lifetimeTotals: ProjectTotal[];
  todayTotals: ProjectTotal[];
  allTags: string[];
  refresh: () => Promise<void>;
  clearError: () => void;
};

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [todaySegments, setTodaySegments] = useState<SegmentRow[]>([]);
  const [openSegment, setOpenSegment] = useState<OpenSegment | null>(null);
  const [weekTotals, setWeekTotals] = useState<ProjectTotal[]>([]);
  const [lifetimeTotals, setLifetimeTotals] = useState<ProjectTotal[]>([]);
  const [todayTotals, setTodayTotals] = useState<ProjectTotal[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    try {
      const all = await listProjects({ includeArchived: true });
      setProjects(all);
      const today = await getTodaySegments();
      setTodaySegments(today);
      setOpenSegment(await getOpenSegment());
      const now = new Date();
      const wb = weekBounds(now);
      setWeekTotals(await getProjectTotals(wb.start, wb.end));
      setLifetimeTotals(await getProjectTotals(0, null));
      setTodayTotals(await getTodayProjectTotals());
      setAllTags(await listAllTags());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const store: Store = useMemo(
    () => ({
      loading,
      error,
      activeProjects: projects.filter((p) => p.archived_at == null),
      archivedProjects: projects.filter((p) => p.archived_at != null),
      todaySegments,
      openSegment,
      weekTotals,
      lifetimeTotals,
      todayTotals,
      allTags,
      refresh,
      clearError: () => setError(null),
    }),
    [
      loading,
      error,
      projects,
      todaySegments,
      openSegment,
      weekTotals,
      lifetimeTotals,
      todayTotals,
      allTags,
      refresh,
    ],
  );

  return (
    <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
  );
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside <StoreProvider>");
  return ctx;
}
```

- [ ] **Step 2: Verify typecheck**

Run: `deno task build`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/lib/store.tsx
git commit -m "feat(lib): add StoreProvider + useStore Context"
```

---

## Task 7: Header component

**Files:**
- Create: `src/components/Header.tsx`
- Create: `src/components/Header.css`

**Interfaces:**
- Consumes: `useStore()` (for `weekTotals` + `activeProjects` to derive the week-total label), `src/lib/time.ts` (`minsToLabel`)
- Produces: `<Header />`

- [ ] **Step 1: Write the component**

`src/components/Header.tsx`:

```tsx
import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import "./Header.css";

export function Header() {
  const { weekTotals, activeProjects } = useStore();
  const totalMins = weekTotals.reduce(
    (a, t) => a + t.mins,
    0,
  );
  const today = new Date();
  const label = today.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
  return (
    <header>
      <div className="brand">
        <div className="brand-mark" />
        <div>
          <h1>Punch</h1>
          <span>Time &amp; project ledger</span>
        </div>
      </div>
      <div className="date-block">
        <strong>{label}</strong>
        week total <span>{minsToLabel(totalMins)}</span>
      </div>
    </header>
  );
}
```

`src/components/Header.css`:

```css
header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  border-bottom: 2px solid var(--graphite-light);
  padding-bottom: 16px;
  margin-bottom: 26px;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.brand-mark {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 3px solid var(--brass);
  position: relative;
  flex-shrink: 0;
  align-self: center;
}

.brand-mark::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 2px;
  height: 9px;
  background: var(--brass);
  transform: translate(-50%, -100%) rotate(35deg);
  transform-origin: bottom;
}

.brand h1 {
  font-family: "Roboto Slab", serif;
  font-weight: 700;
  font-size: 22px;
  letter-spacing: 0.5px;
  margin: 0;
}

.brand span {
  color: var(--text-dim);
  font-size: 12px;
  font-family: "IBM Plex Mono", monospace;
  letter-spacing: 1px;
  text-transform: uppercase;
}

.date-block {
  text-align: right;
  font-family: "IBM Plex Mono", monospace;
  color: var(--text-dim);
  font-size: 13px;
}

.date-block strong {
  display: block;
  color: var(--text-hi);
  font-size: 15px;
  font-weight: 500;
}
```

- [ ] **Step 2: Verify typecheck**

Run: `deno task build`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/components/Header.tsx src/components/Header.css
git commit -m "feat(ui): add Header component"
```

---

## Task 8: ProjectList + Sidebar (with new-project form, archive fold)

**Files:**
- Create: `src/components/ProjectList.tsx` + `src/components/ProjectList.css`
- Create: `src/components/Sidebar.tsx` + `src/components/Sidebar.css`

**Interfaces:**
- Consumes: `useStore()` (`activeProjects`, `archivedProjects`, `todayTotals`, `openSegment`), `src/lib/db.ts` (`createProject`, `archiveProject`), `time.ts` (`minsToLabel`).
  - Shared draft project state lives in the `Main`/`ActiveCard` and is lifted into the App via a `selectedProjectId` prop + `onSelectProject` callback (see Task 11 wiring). `ProjectList` receives:
    - `selectedProjectId: number | null`
    - `onSelectProject: (id: number) => void`
- Produces: `<ProjectList selectedProjectId onSelectProject />` and `<Sidebar selectedProjectId onSelectProject />`.

**Palette for new project swatches** (module-level constant inside `ProjectList.tsx`):

```ts
const SWATCHES = [
  "#6FA97C", "#4C8A82", "#C79A44", "#BD5240",
  "#8A9490", "#7C8AC4", "#C47CB0", "#B5915A",
];
```

- [ ] **Step 1: Write `ProjectList.tsx`**

```tsx
import { useState, type FormEvent } from "react";
import { archiveProject, createProject } from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import type { Project, ProjectTotal } from "../lib/types.ts";
import "./ProjectList.css";

const SWATCHES = [
  "#6FA97C", "#4C8A82", "#C79A44", "#BD5240",
  "#8A9490", "#7C8AC4", "#C47CB0", "#B5915A",
];

function minsFor(totals: ProjectTotal[], projectId: number): number {
  return totals.find((t) => t.project_id === projectId)?.mins ?? 0;
}

export function ProjectList({
  selectedProjectId,
  onSelectProject,
}: {
  selectedProjectId: number | null;
  onSelectProject: (id: number) => void;
}) {
  const { activeProjects, archivedProjects, todayTotals, refresh } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(SWATCHES[0]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const id = await createProject(name, color);
    setName("");
    setColor(SWATCHES[0]);
    setAdding(false);
    await refresh();
    onSelectProject(id);
  }

  async function toggleArchive(p: Project) {
    await archiveProject(p.id, p.archived_at == null);
    await refresh();
  }

  function item(p: Project) {
    const isActive = p.id === selectedProjectId;
    return (
      <li
        key={p.id}
        className={`project-item${isActive ? " active" : ""}`}
        onClick={() => onSelectProject(p.id)}
      >
        <span className="dot" style={{ background: p.color }} />
        <span className="name">{p.name}</span>
        <span className="hrs">{minsToLabel(minsFor(todayTotals, p.id))}</span>
        <button
          className="archive-toggle"
          type="button"
          title={p.archived_at == null ? "Archive project" : "Restore project"}
          onClick={(e) => {
            e.stopPropagation();
            void toggleArchive(p);
          }}
        >
          {p.archived_at == null ? "×" : "↺"}
        </button>
      </li>
    );
  }

  return (
    <>
      <ul className="project-list">
        {activeProjects.map(item)}
        {archivedProjects.length > 0 && (
          <li className="archive-fold">Archived</li>
        )}
        {archivedProjects.map(item)}
      </ul>
      {adding ? (
        <form className="add-project-form" onSubmit={submit}>
          <input
            autoFocus
            type="text"
            placeholder="Project name"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <div className="swatches">
            {SWATCHES.map((s) => (
              <button
                key={s}
                type="button"
                className={`swatch${s === color ? " selected" : ""}`}
                style={{ background: s }}
                onClick={() => setColor(s)}
                aria-label={`color ${s}`}
              />
            ))}
          </div>
          <div className="add-actions">
            <button type="submit" className="btn-save">Add</button>
            <button
              type="button"
              className="btn-cancel"
              onClick={() => setAdding(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="add-project"
          onClick={() => setAdding(true)}
        >
          + New project
        </button>
      )}
    </>
  );
}
```

- [ ] **Step 2: Write `ProjectList.css`**

```css
.ledger-title {
  font-family: "IBM Plex Mono", monospace;
  font-size: 11px;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  color: var(--slate);
  margin: 0 0 10px 4px;
}

.project-list {
  list-style: none;
  margin: 0 0 18px;
  padding: 0;
  border: 1px solid var(--graphite-light);
  border-radius: 8px;
  overflow: hidden;
}

.project-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  cursor: pointer;
  border-bottom: 1px solid var(--graphite-light);
  font-size: 14px;
  transition: background 0.15s ease;
}

.project-item:last-child {
  border-bottom: none;
}

.project-item:hover {
  background: var(--graphite-light);
}

.project-item.active {
  background: rgba(199, 154, 68, 0.14);
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}

.project-item .name {
  flex: 1;
}

.project-item .hrs {
  font-family: "IBM Plex Mono", monospace;
  font-size: 12px;
  color: var(--text-dim);
}

.archive-toggle {
  background: none;
  border: none;
  color: var(--text-dim);
  cursor: pointer;
  font-size: 13px;
  padding: 0 2px;
}

.archive-toggle:hover {
  color: var(--brass);
}

.archive-fold {
  list-style: none;
  font-family: "IBM Plex Mono", monospace;
  font-size: 10px;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  color: var(--slate);
  padding: 8px 12px;
  background: rgba(0, 0, 0, 0.15);
}

.add-project {
  width: 100%;
  background: none;
  border: 1px dashed var(--graphite-light);
  color: var(--text-dim);
  border-radius: 8px;
  padding: 10px;
  font-size: 13px;
  font-family: "Inter", sans-serif;
  cursor: pointer;
}

.add-project:hover {
  border-color: var(--brass-dim);
  color: var(--brass);
}

.add-project-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--graphite-light);
  padding: 10px;
  border-radius: 8px;
}

.add-project-form input {
  font-family: "Inter", sans-serif;
  font-size: 14px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--panel-edge);
  background: #fff;
  color: var(--ink);
}

.swatches {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.swatch {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
}

.swatch.selected {
  border-color: var(--text-hi);
}

.add-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.add-actions .btn-save {
  background: var(--ink);
  color: var(--panel);
  border: none;
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12.5px;
  cursor: pointer;
}

.add-actions .btn-cancel {
  background: none;
  border: none;
  color: var(--text-dim);
  font-size: 12.5px;
  cursor: pointer;
}
```

- [ ] **Step 3: Write `Sidebar.tsx`**

```tsx
import { useStore } from "../lib/store.tsx";
import { LifetimeSummary } from "./LifetimeSummary.tsx";
import { ProjectList } from "./ProjectList.tsx";
import { WeekSummary } from "./WeekSummary.tsx";
import "./Sidebar.css";

export function Sidebar({
  selectedProjectId,
  onSelectProject,
}: {
  selectedProjectId: number | null;
  onSelectProject: (id: number) => void;
}) {
  const { weekTotals, lifetimeTotals, loading, error } = useStore();
  return (
    <div>
      <p className="ledger-title">Projects</p>
      <ProjectList
        selectedProjectId={selectedProjectId}
        onSelectProject={onSelectProject}
      />
      <div className="week-summary">
        <p className="ledger-title">This week</p>
        <WeekSummary totals={weekTotals} loading={loading} />
      </div>
      <div className="lifetime-summary">
        <p className="ledger-title">All time</p>
        <LifetimeSummary totals={lifetimeTotals} loading={loading} error={error} />
      </div>
    </div>
  );
}
```

`src/components/Sidebar.css`:

```css
.week-summary,
.lifetime-summary {
  margin-top: 24px;
}
```

- [ ] **Step 4: Verify typecheck**

Run: `deno task build`
Expected: FAIL — `WeekSummary` and `LifetimeSummary` not yet defined. (We create them in Task 9.) **Do not commit yet**; proceed to Task 9 in the same working session, then commit both together. Track this task complete after Task 9's commit.

---

## Task 9: WeekSummary + LifetimeSummary

**Files:**
- Create: `src/components/WeekSummary.tsx` + `src/components/WeekSummary.css`
- Create: `src/components/LifetimeSummary.tsx` + `src/components/LifetimeSummary.css`

**Interfaces:**
- Consumes: `useStore()` (`activeProjects` + `archivedProjects` to map `project_id → {name,color}`)
- Produces:
  - `<WeekSummary totals={ProjectTotal[]} loading={boolean} />`
  - `<LifetimeSummary totals={ProjectTotal[]} loading={boolean} error={string|null} />`
  - Shared internal helper: each renders one bar per project in `activeProjects` that has `mins > 0`; bar width = `min(100, mins / scale * 100)`. Week scale = 8h/day; lifetime scale = max-project-mins (so the largest project is full width).

- [ ] **Step 1: Write `WeekSummary.tsx`**

```tsx
import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import type { ProjectTotal } from "../lib/types.ts";
import "./WeekSummary.css";

const WEEK_MAX_MINS = 8 * 60;

export function WeekSummary({
  totals,
  loading,
}: {
  totals: ProjectTotal[];
  loading: boolean;
}) {
  const { activeProjects } = useStore();
  if (loading) return <div className="bars-muted">loading…</div>;
  return (
    <div>
      {activeProjects.map((p) => {
        const mins = totals.find((t) => t.project_id === p.id)?.mins ?? 0;
        const pct = Math.min(100, (mins / WEEK_MAX_MINS) * 100);
        return (
          <div className="bar-row" key={p.id}>
            <span className="lbl">{p.name.slice(0, 4)}</span>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{ width: `${pct}%`, background: p.color }}
              />
            </div>
            <span className="bar-mins">{minsToLabel(mins)}</span>
          </div>
        );
      })}
      {activeProjects.length === 0 && <div className="bars-muted">no projects</div>}
    </div>
  );
}
```

`src/components/WeekSummary.css`:

```css
.bar-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
}

.bar-row .lbl {
  width: 40px;
  color: var(--text-dim);
  font-family: "IBM Plex Mono", monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar-track {
  flex: 1;
  height: 7px;
  background: var(--graphite-light);
  border-radius: 4px;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 4px;
}

.bar-mins {
  width: 34px;
  text-align: right;
  font-family: "IBM Plex Mono", monospace;
  color: var(--text-dim);
}

.bars-muted {
  font-family: "IBM Plex Mono", monospace;
  font-size: 11px;
  color: var(--text-dim);
}
```

- [ ] **Step 2: Write `LifetimeSummary.tsx`**

```tsx
import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import type { ProjectTotal } from "../lib/types.ts";
import "./LifetimeSummary.css";

export function LifetimeSummary({
  totals,
  loading,
  error,
}: {
  totals: ProjectTotal[];
  loading: boolean;
  error: string | null;
}) {
  const { activeProjects, archivedProjects } = useStore();
  if (loading) return <div className="bars-muted">loading…</div>;
  const all = [...activeProjects, ...archivedProjects];
  const maxMins = Math.max(60, ...totals.map((t) => t.mins ?? 0));
  return (
    <div>
      {all.map((p) => {
        const mins = totals.find((t) => t.project_id === p.id)?.mins ?? 0;
        const pct = Math.min(100, (mins / maxMins) * 100);
        return (
          <div className="bar-row" key={p.id}>
            <span className="lbl">{p.name.slice(0, 4)}</span>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{ width: `${pct}%`, background: p.color }}
              />
            </div>
            <span className="bar-mins">{minsToLabel(mins)}</span>
          </div>
        );
      })}
      {all.length === 0 && (
        <div className="bars-muted">{error ?? "no projects"}</div>
      )}
    </div>
  );
}
```

`src/components/LifetimeSummary.css`:

```css
@import "./WeekSummary.css";
```

(`WeekSummary.css` is `@import`-ed so the bar styles are shared; `LifetimeSummary` reuses `.bar-row` etc. Vite resolves the `@import`.)

- [ ] **Step 3: Verify typecheck + build**

Run: `deno task build`
Expected: PASS (Tasks 8 + 9 now resignature-complete together).

- [ ] **Step 4: Commit Tasks 8 + 9 together**

```bash
git add src/components/ProjectList.tsx src/components/ProjectList.css \
        src/components/Sidebar.tsx src/components/Sidebar.css \
        src/components/WeekSummary.tsx src/components/WeekSummary.css \
        src/components/LifetimeSummary.tsx src/components/LifetimeSummary.css
git commit -m "feat(ui): add Sidebar, ProjectList (archive fold + new project), Week/Lifetime summaries"
```

---

## Task 10: ActiveCard (project select, task combobox, tags, punch)

**Files:**
- Create: `src/components/ActiveCard.tsx` + `src/components/ActiveCard.css`

**Interfaces:**
- Consumes:
  - `useStore()` (`activeProjects`, `openSegment`, `refresh`)
  - `db.ts` (`punchIn`, `punchOut`, `setSegmentTags`, `createTask`, `listTasksForProject`, `updateRunningSegment`)
  - `time.ts` (`fmtDuration`)
  - `react` (`CSSProperties` type for the `--active-color` style cast)
  - props:
    - `draftProjectId: number | null`
    - `setDraftProjectId: (id: number | null) => void`
- Produces: `<ActiveCard draftProjectId setDraftProjectId />`. The card drives punch-in/out and updates the running segment in place.

- [ ] **Step 1: Write the component**

```tsx
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  createTask,
  listTasksForProject,
  punchIn,
  punchOut,
  setSegmentTags,
  updateRunningSegment,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { fmtDuration } from "../lib/time.ts";
import type { Task } from "../lib/types.ts";
import "./ActiveCard.css";

export function ActiveCard({
  draftProjectId,
  setDraftProjectId,
}: {
  draftProjectId: number | null;
  setDraftProjectId: (id: number | null) => void;
}) {
  const { activeProjects, openSegment, refresh } = useStore();
  const running = openSegment != null;

  const [taskText, setTaskText] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const projectId = running ? openSegment!.project_id : draftProjectId;
  const color =
    activeProjects.find((p) => p.id === projectId)?.color ?? "var(--brass)";

  useEffect(() => {
    if (openSegment) {
      setTaskText(openSegment.task_name ?? "");
      setTags(openSegment.tags);
    }
  }, [openSegment]);

  useEffect(() => {
    if (!projectId) {
      setTasks([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const t = await listTasksForProject(projectId);
      if (!cancelled) setTasks(t);
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    if (!openSegment) {
      setElapsed(0);
      return;
    }
    const tick = () =>
      setElapsed(Math.floor(Date.now() / 1000 - openSegment.start_timestamp));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [openSegment]);

  const matchingTaskId = useMemo(() => {
    const exact = tasks.find(
      (t) => t.name.toLowerCase() === taskText.trim().toLowerCase(),
    );
    return exact?.id ?? null;
  }, [tasks, taskText]);

  async function changeProject(id: number) {
    if (running && openSegment) {
      await updateRunningSegment(openSegment.id, id, null);
      setTaskText("");
      await refresh();
    } else {
      setDraftProjectId(id);
    }
  }

  async function commitTags(next: string[]) {
    setTags(next);
    if (openSegment) {
      await setSegmentTags(openSegment.id, next);
      await refresh();
    }
  }

  function addTag() {
    const norm = tagDraft.trim();
    if (!norm) return;
    if (tags.includes(norm)) {
      setTagDraft("");
      return;
    }
    const next = [...tags, norm];
    setTagDraft("");
    void commitTags(next);
  }

  function removeTag(i: number) {
    const next = tags.filter((_, idx) => idx !== i);
    void commitTags(next);
  }

  async function commitTask() {
    if (!running || !openSegment) return;
    let taskId = matchingTaskId;
    if (!taskId && taskText.trim() && projectId) {
      taskId = await createTask(projectId, taskText.trim());
    }
    if (taskId != null || taskText.trim() === "") {
      await updateRunningSegment(openSegment.id, projectId, taskId);
      await refresh();
    }
  }

  async function onPunch() {
    if (running && openSegment) {
      await punchOut(openSegment.id);
      setTaskText("");
      setTags([]);
      await refresh();
      return;
    }
    if (!draftProjectId) return;
    let resolvedTaskId = matchingTaskId;
    if (!resolvedTaskId && taskText.trim()) {
      resolvedTaskId = await createTask(draftProjectId, taskText.trim());
    }
    const segId = await punchIn(draftProjectId, resolvedTaskId ?? null);
    if (tags.length) {
      await setSegmentTags(segId, tags);
    }
    await refresh();
  }

  return (
    <div
      className="active-card"
      style={{ "--active-color": color } as CSSProperties}
    >
      <div className="row-top">
        <select
          value={projectId ?? ""}
          onChange={(e) => void changeProject(Number(e.currentTarget.value))}
        >
          {activeProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input
          className="task-input"
          type="text"
          list="task-options"
          placeholder="What are you working on? (optional)"
          value={taskText}
          onChange={(e) => setTaskText(e.currentTarget.value)}
          onBlur={() => void commitTask()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void commitTask();
            }
          }}
        />
        <datalist id="task-options">
          {tasks.map((t) => (
            <option key={t.id} value={t.name} />
          ))}
        </datalist>
      </div>

      <div className="tag-row">
        {tags.map((t, i) => (
          <span className="tag" key={`${t}-${i}`}>
            {t}
            <button type="button" onClick={() => removeTag(i)}>
              ×
            </button>
          </span>
        ))}
        <input
          className="tag-input"
          type="text"
          placeholder="+ add tag, press Enter"
          value={tagDraft}
          onChange={(e) => setTagDraft(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTag();
            }
          }}
        />
      </div>

      <div className="timer-zone">
        <div>
          <div className="timer-readout">
            {running ? fmtDuration(elapsed) : "00:00:00"}
          </div>
          <div className="timer-sub">
            {running
              ? `running · ${activeProjects.find((p) => p.id === projectId)?.name ?? ""}`
              : "not running"}
          </div>
        </div>
        <button
          type="button"
          className={`punch-btn${running ? " running" : ""}`}
          onClick={() => void onPunch()}
          disabled={!running && draftProjectId == null}
        >
          <span className="glyph" />
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Write `ActiveCard.css`**

```css
.active-card {
  background: var(--panel);
  color: var(--ink);
  border-radius: 12px;
  padding: 22px 24px 20px;
  position: relative;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
}

.active-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 5px;
  border-radius: 12px 12px 0 0;
  background: var(--active-color, var(--brass));
}

.row-top {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

select,
.task-input {
  font-family: "Inter", sans-serif;
  font-size: 14px;
  padding: 9px 12px;
  border-radius: 7px;
  border: 1px solid var(--panel-edge);
  background: #fff;
  color: var(--ink);
}

select {
  font-weight: 600;
  min-width: 140px;
}

.task-input {
  flex: 1;
  min-width: 180px;
}

select:focus,
.task-input:focus {
  outline: 2px solid var(--brass);
  outline-offset: 1px;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: 20px;
}

.tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--ink);
  color: var(--panel);
  font-family: "IBM Plex Mono", monospace;
  font-size: 11.5px;
  padding: 4px 9px 4px 10px;
  border-radius: 20px;
}

.tag button {
  background: none;
  border: none;
  color: var(--panel);
  opacity: 0.55;
  cursor: pointer;
  font-size: 12px;
  padding: 0;
}

.tag button:hover {
  opacity: 1;
}

.tag-input {
  border: none;
  background: transparent;
  font-family: "IBM Plex Mono", monospace;
  font-size: 12.5px;
  color: var(--ink);
  padding: 5px 4px;
  min-width: 110px;
}

.tag-input:focus {
  outline: none;
}

.tag-input::placeholder {
  color: #9a9484;
}

.timer-zone {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px;
  border-top: 1px dashed var(--panel-edge);
  padding-top: 18px;
}

.timer-readout {
  font-family: "Roboto Slab", serif;
  font-weight: 600;
  font-size: 44px;
  letter-spacing: 1px;
  font-variant-numeric: tabular-nums;
}

.timer-sub {
  font-family: "IBM Plex Mono", monospace;
  font-size: 12px;
  color: #6b6455;
  margin-top: 2px;
}

.punch-btn {
  width: 74px;
  height: 74px;
  border-radius: 50%;
  border: 4px solid var(--active-color, var(--brass));
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  position: relative;
  flex-shrink: 0;
  transition: transform 0.1s ease;
}

.punch-btn:active {
  transform: scale(0.94);
}

.punch-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.punch-btn .glyph {
  width: 0;
  height: 0;
  border-top: 11px solid transparent;
  border-bottom: 11px solid transparent;
  border-left: 18px solid var(--active-color, var(--brass));
  margin-left: 4px;
}

.punch-btn.running .glyph {
  width: 16px;
  height: 20px;
  border: none;
  background: var(--rust);
  border-radius: 3px;
  margin-left: 0;
}
```

- [ ] **Step 3: Verify typecheck**

Run: `deno task build`
Expected: PASS (no `React.*` namespace refs; no dynamic import).

- [ ] **Step 4: Commit**

```bash
git add src/components/ActiveCard.tsx src/components/ActiveCard.css
git commit -m "feat(ui): add ActiveCard (project/task/tags/punch + resume)"
```

---

## Task 11: LogHeader + FilterBar

**Files:**
- Create: `src/components/LogHeader.tsx` + `src/components/LogHeader.css`
- Create: `src/components/FilterBar.tsx` + `src/components/FilterBar.css`

**Interfaces (props):**
- `<LogHeader totalMins={number} filtered={boolean} />`
- Filter state is owned by `Main` and passed down:

  ```ts
  type FilterProps = {
    filterProjects: Set<number>;
    setFilterProjects: (s: Set<number>) => void;
    filterTags: Set<string>;
    setFilterTags: (s: Set<string>) => void;
    availableTags: string[];
  };
  ```

  `<FilterBar filterProjects setFilterProjects filterTags setFilterTags availableTags />`

- Consumes: `useStore()` (`activeProjects` for project chips)

- [ ] **Step 1: Write `LogHeader.tsx`**

```tsx
import { minsToLabel } from "../lib/time.ts";
import "./LogHeader.css";

export function LogHeader({
  totalMins,
  filtered,
}: {
  totalMins: number;
  filtered: boolean;
}) {
  return (
    <div className="log-header">
      <h2>Today’s log</h2>
      <span className="log-total">
        {minsToLabel(totalMins)} logged{filtered ? " (filtered)" : ""}
      </span>
    </div>
  );
}
```

`src/components/LogHeader.css`:

```css
.log-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin: 30px 0 12px;
}

.log-header h2 {
  font-family: "Roboto Slab", serif;
  font-size: 17px;
  margin: 0;
}

.log-total {
  font-family: "IBM Plex Mono", monospace;
  color: var(--text-dim);
  font-size: 13px;
}
```

- [ ] **Step 2: Write `FilterBar.tsx`**

```tsx
import { useStore } from "../lib/store.tsx";
import "./FilterBar.css";

export function FilterBar({
  filterProjects,
  setFilterProjects,
  filterTags,
  setFilterTags,
  availableTags,
}: {
  filterProjects: Set<number>;
  setFilterProjects: (s: Set<number>) => void;
  filterTags: Set<string>;
  setFilterTags: (s: Set<string>) => void;
  availableTags: string[];
}) {
  const { activeProjects } = useStore();
  const anyActive = filterProjects.size > 0 || filterTags.size > 0;

  return (
    <div className="filter-bar">
      <div className="filter-group">
        <span className="filter-label">Project</span>
        {activeProjects.map((p) => {
          const on = filterProjects.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className={`chip-filter${on ? " active" : ""}`}
              onClick={() => {
                const next = new Set(filterProjects);
                if (on) next.delete(p.id);
                else next.add(p.id);
                setFilterProjects(next);
              }}
            >
              <span className="dot" style={{ background: p.color }} />
              {p.name}
            </button>
          );
        })}
      </div>
      <div className="filter-group">
        <span className="filter-label">Tag</span>
        {availableTags.length === 0 ? (
          <span className="filter-label none">none yet</span>
        ) : (
          availableTags.map((t) => {
            const on = filterTags.has(t);
            return (
              <button
                key={t}
                type="button"
                className={`chip-filter${on ? " active" : ""}`}
                onClick={() => {
                  const next = new Set(filterTags);
                  if (on) next.delete(t);
                  else next.add(t);
                  setFilterTags(next);
                }}
              >
                #{t}
              </button>
            );
          })
        )}
      </div>
      {anyActive && (
        <button
          type="button"
          className="filter-clear"
          onClick={() => {
            setFilterProjects(new Set());
            setFilterTags(new Set());
          }}
        >
          Clear filters ×
        </button>
      )}
    </div>
  );
}
```

`src/components/FilterBar.css`:

```css
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  margin-bottom: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--graphite-light);
}

.filter-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.filter-label {
  font-family: "IBM Plex Mono", monospace;
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 1.2px;
  color: var(--slate);
  margin-right: 2px;
}

.filter-label.none {
  text-transform: none;
  letter-spacing: 0;
}

.chip-filter {
  cursor: pointer;
  user-select: none;
  border: 1px solid var(--graphite-light);
  background: transparent;
  color: var(--text-dim);
  font-family: "IBM Plex Mono", monospace;
  font-size: 11.5px;
  padding: 5px 11px;
  border-radius: 20px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.12s ease;
}

.chip-filter:hover {
  border-color: var(--brass-dim);
  color: var(--text-hi);
}

.chip-filter.active {
  background: var(--brass);
  border-color: var(--brass);
  color: var(--ink);
  font-weight: 600;
}

.chip-filter .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.filter-clear {
  background: none;
  border: none;
  color: var(--text-dim);
  font-size: 11.5px;
  font-family: "Inter", sans-serif;
  cursor: pointer;
  text-decoration: underline;
  margin-left: auto;
}

.filter-clear:hover {
  color: var(--text-hi);
}
```

- [ ] **Step 3: Verify typecheck**

Run: `deno task build`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/components/LogHeader.tsx src/components/LogHeader.css \
        src/components/FilterBar.tsx src/components/FilterBar.css
git commit -m "feat(ui): add LogHeader and FilterBar"
```

---

## Task 12: EntryItem + EntryEditForm + EntryList

**Files:**
- Create: `src/components/EntryItem.tsx` + `src/components/EntryItem.css`
- Create: `src/components/EntryEditForm.tsx` + `src/components/EntryEditForm.css`
- Create: `src/components/EntryList.tsx` + `src/components/EntryList.css`

**Interfaces:**
- Consumes: `useStore()` (`todaySegments`, `activeProjects`, `allTags`, `refresh`); `db.ts` (`updateSegment`, `deleteSegment`, `ensureTag`, `createTask`, `listTasksForProject`); `time.ts` (`toLocalHHMM`, `fromLocalHHMM`, `minsToLabel`)
- `EntryList` owns the editing id:

  ```ts
  type EntryListProps = {
    filterProjects: Set<number>;
    filterTags: Set<string>;
  };
  ```

  Matching predicate (mirroring mockup): keep entry iff
  `(filterProjects.size === 0 || filterProjects.has(project_id))` AND
  `(filterTags.size === 0 || tags.some(t => filterTags.has(t)))`.
  The total passed to `LogHeader` is the sum over the *filtered* list, and `LogHeader.filtered` is true iff either set is non-empty.

- `EntryItem` props:

  ```ts
  type EntryItemProps = {
    entry: SegmentRow;
    onEdit: () => void;
  };
  ```

- `EntryEditForm` props:

  ```ts
  type EntryEditFormProps = {
    entry: SegmentRow;
    onCancel: () => void;
  };
  ```
  The form pulls `activeProjects` from the store, lists tasks for the chosen project in the same datalist style as `ActiveCard`, and on Save calls `updateSegment(id, {projectId, taskId, start, end, tags})` where `start`/`end` come from `fromLocalHHMM(value, new Date(start_timestamp * 1000))` (keep the day consistent with the original entry). On Delete calls `deleteSegment(id)`. Both then `await refresh()`.

- [ ] **Step 1: Write `EntryItem.tsx`**

```tsx
import type { CSSProperties } from "react";
import { minsToLabel, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import "./EntryItem.css";

export function EntryItem({
  entry,
  onEdit,
}: {
  entry: SegmentRow;
  onEdit: () => void;
}) {
  const mins = Math.max(0, Math.round((entry.end_timestamp - entry.start_timestamp) / 60));
  return (
    <div
      className="stub"
      style={{ "--proj-color": entry.project_color } as CSSProperties}
      onClick={onEdit}
    >
      <div className="stub-notch" />
      <div className="stub-main">
        <div className="stub-task">{entry.task_name || "(no task noted)"}</div>
        <div className="stub-proj">{entry.project_name}</div>
        {entry.tags.length > 0 && (
          <div className="stub-tags">
            {entry.tags.map((t) => (
              <span className="tag" key={t}>{t}</span>
            ))}
          </div>
        )}
      </div>
      <div className="stub-time">
        {toLocalHHMM(entry.start_timestamp)}–{toLocalHHMM(entry.end_timestamp)}
      </div>
      <div className="stub-dur">{minsToLabel(mins)}</div>
    </div>
  );
}
```

`src/components/EntryItem.css`:

```css
.stub {
  display: flex;
  align-items: center;
  gap: 14px;
  background: var(--panel);
  color: var(--ink);
  border-radius: 8px;
  padding: 13px 16px;
  margin-bottom: 10px;
  position: relative;
  cursor: pointer;
  transition: box-shadow 0.12s ease;
}

.stub::before {
  content: "";
  position: absolute;
  left: -1px;
  top: 0;
  bottom: 0;
  width: 6px;
  background: var(--proj-color, var(--brass));
  border-radius: 8px 0 0 8px;
}

.stub-notch {
  position: absolute;
  left: 6px;
  top: 50%;
  width: 8px;
  height: 8px;
  background: var(--graphite);
  border-radius: 50%;
  transform: translate(-50%, -50%);
}

.stub:hover {
  box-shadow: 0 0 0 1.5px var(--proj-color, var(--brass));
}

.stub-main {
  flex: 1;
  min-width: 0;
}

.stub-task {
  font-weight: 600;
  font-size: 14px;
  margin-bottom: 3px;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}

.stub-proj {
  font-size: 11.5px;
  color: #6b6455;
  font-family: "IBM Plex Mono", monospace;
}

.stub-tags {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 3px;
}

.stub-tags .tag {
  background: #e4ddc9;
  color: #514b3e;
  font-family: "IBM Plex Mono", monospace;
  font-size: 10.5px;
  padding: 3px 8px;
  border-radius: 20px;
}

.stub-time {
  font-family: "IBM Plex Mono", monospace;
  font-size: 12.5px;
  color: #6b6455;
  text-align: right;
  white-space: nowrap;
}

.stub-dur {
  font-family: "Roboto Slab", serif;
  font-weight: 600;
  font-size: 16px;
  color: var(--ink);
  text-align: right;
  min-width: 56px;
}
```

- [ ] **Step 2: Write `EntryEditForm.tsx`**

```tsx
import { useEffect, useState, type CSSProperties } from "react";
import {
  createTask,
  deleteSegment,
  listTasksForProject,
  updateSegment,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { fromLocalHHMM, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow, Task } from "../lib/types.ts";
import "./EntryEditForm.css";

export function EntryEditForm({
  entry,
  onCancel,
}: {
  entry: SegmentRow;
  onCancel: () => void;
}) {
  const { activeProjects, refresh } = useStore();
  const [projectId, setProjectId] = useState(entry.project_id);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskText, setTaskText] = useState(entry.task_name ?? "");
  const [start, setStart] = useState(toLocalHHMM(entry.start_timestamp));
  const [end, setEnd] = useState(toLocalHHMM(entry.end_timestamp));
  const [tags, setTags] = useState<string[]>(entry.tags);
  const [tagDraft, setTagDraft] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const t = await listTasksForProject(projectId);
      if (!cancelled) setTasks(t);
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  function addTag(t: string) {
    const norm = t.trim();
    if (!norm) return;
    if (!tags.includes(norm)) setTags((prev) => [...prev, norm]);
    setTagDraft("");
  }

  async function save() {
    const exact = tasks.find(
      (t) => t.name.toLowerCase() === taskText.trim().toLowerCase(),
    );
    let taskId: number | null = exact?.id ?? null;
    if (!taskId && taskText.trim()) {
      taskId = await createTask(projectId, taskText.trim());
    }
    const baselineDate = new Date(entry.start_timestamp * 1000);
    await updateSegment(entry.id, {
      projectId,
      taskId,
      start: fromLocalHHMM(start, baselineDate),
      end: fromLocalHHMM(end, baselineDate),
      tags,
    });
    await refresh();
    onCancel();
  }

  return (
    <div
      className="stub stub-edit"
      style={{ "--proj-color": entry.project_color } as CSSProperties}
    >
      <div className="edit-row">
        <select
          value={projectId}
          onChange={(e) => setProjectId(Number(e.currentTarget.value))}
        >
          {activeProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input
          className="task-input"
          type="text"
          list="edit-task-options"
          placeholder="What were you working on?"
          value={taskText}
          onChange={(e) => setTaskText(e.currentTarget.value)}
        />
        <datalist id="edit-task-options">
          {tasks.map((t) => (
            <option key={t.id} value={t.name} />
          ))}
        </datalist>
      </div>
      <div className="edit-row">
        <div className="edit-times">
          <input
            type="time"
            value={start}
            onChange={(e) => setStart(e.currentTarget.value)}
          />
          <span>–</span>
          <input
            type="time"
            value={end}
            onChange={(e) => setEnd(e.currentTarget.value)}
          />
        </div>
        <div className="edit-tag-row">
          {tags.map((t, i) => (
            <span className="tag" key={`${t}-${i}`}>
              {t}
              <button
                type="button"
                onClick={() =>
                  setTags((prev) => prev.filter((_, idx) => idx !== i))
                }
              >
                ×
              </button>
            </span>
          ))}
          <input
            className="tag-input"
            type="text"
            placeholder="+ add tag, press Enter"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTag(tagDraft);
              }
            }}
          />
        </div>
      </div>
      <div className="edit-actions">
        <button
          type="button"
          className="btn-delete"
          onClick={async () => {
            await deleteSegment(entry.id);
            await refresh();
            onCancel();
          }}
        >
          Delete entry
        </button>
        <div className="edit-actions-right">
          <button type="button" className="btn-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-save" onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
```

`src/components/EntryEditForm.css`:

```css
.stub-edit {
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  cursor: default;
  padding: 16px;
}

.stub-edit:hover {
  box-shadow: none;
}

.edit-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.edit-row select {
  min-width: 150px;
}

.edit-row .task-input {
  flex: 1;
  min-width: 160px;
}

.edit-times {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: "IBM Plex Mono", monospace;
  font-size: 12.5px;
  color: #6b6455;
}

.edit-times input[type="time"] {
  font-family: "IBM Plex Mono", monospace;
  font-size: 13px;
  padding: 7px 8px;
  border-radius: 6px;
  border: 1px solid var(--panel-edge);
  background: #fff;
  color: var(--ink);
}

.edit-tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.edit-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px dashed var(--panel-edge);
  padding-top: 12px;
}

.btn-delete {
  background: none;
  border: 1px solid var(--rust);
  color: var(--rust);
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-family: "Inter", sans-serif;
  cursor: pointer;
}

.btn-delete:hover {
  background: var(--rust);
  color: #fff;
}

.edit-actions-right {
  display: flex;
  gap: 8px;
}

.btn-cancel {
  background: none;
  border: none;
  color: #6b6455;
  font-size: 12.5px;
  font-family: "Inter", sans-serif;
  cursor: pointer;
  padding: 6px 10px;
}

.btn-cancel:hover {
  color: var(--ink);
}

.btn-save {
  background: var(--ink);
  color: var(--panel);
  border: none;
  padding: 7px 16px;
  border-radius: 6px;
  font-family: "Inter", sans-serif;
  font-weight: 600;
  font-size: 12.5px;
  cursor: pointer;
}

.btn-save:hover {
  background: #3a3527;
}
```

- [ ] **Step 3: Write `EntryList.tsx`**

```tsx
import { useState } from "react";
import { useStore } from "../lib/store.tsx";
import type { SegmentRow } from "../lib/types.ts";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { EntryItem } from "./EntryItem.tsx";
import "./EntryList.css";

function matches(
  e: SegmentRow,
  filterProjects: Set<number>,
  filterTags: Set<string>,
): boolean {
  const projOk = filterProjects.size === 0 || filterProjects.has(e.project_id);
  const tagOk =
    filterTags.size === 0 || e.tags.some((t) => filterTags.has(t));
  return projOk && tagOk;
}

export function EntryList({
  filterProjects,
  filterTags,
}: {
  filterProjects: Set<number>;
  filterTags: Set<string>;
}) {
  const { todaySegments } = useStore();
  const [editingId, setEditingId] = useState<number | null>(null);

  if (todaySegments.length === 0) {
    return (
      <div className="empty-hint">
        No entries yet — punch in above to start your first one.
      </div>
    );
  }

  const visible = todaySegments.filter((e) =>
    matches(e, filterProjects, filterTags),
  );

  if (visible.length === 0) {
    return (
      <div className="empty-hint">No entries match the current filters.</div>
    );
  }

  return (
    <div>
      {visible.map((e) =>
        editingId === e.id ? (
          <EntryEditForm
            key={e.id}
            entry={e}
            onCancel={() => setEditingId(null)}
          />
        ) : (
          <EntryItem
            key={e.id}
            entry={e}
            onEdit={() => setEditingId(e.id)}
          />
        ),
      )}
    </div>
  );
}
```

`src/components/EntryList.css`:

```css
.empty-hint {
  font-family: "IBM Plex Mono", monospace;
  font-size: 12px;
  color: var(--text-dim);
  text-align: center;
  padding: 18px;
  border: 1px dashed var(--graphite-light);
  border-radius: 8px;
}
```

- [ ] **Step 4: Verify typecheck**

Run: `deno task build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/EntryItem.tsx src/components/EntryItem.css \
        src/components/EntryEditForm.tsx src/components/EntryEditForm.css \
        src/components/EntryList.tsx src/components/EntryList.css
git commit -m "feat(ui): add EntryList, EntryItem, EntryEditForm (inline edit)"
```

---

## Task 13: Main + App wiring + full smoke

**Files:**
- Create: `src/components/Main.tsx` + `src/components/Main.css`
- Modify (rewrite): `src/App.tsx`
- Modify (rewrite): `src/main.tsx` (only if import path changes — it stays `./App`)

**Interfaces:**
- `Main` owns `filterProjects`, `filterTags`, and the `draftProjectId` shared with `Sidebar`+`ActiveCard` via props lifted to `App`. Because the active highlight must agree between the sidebar (Task 8) and the active card (Task 10), `App` holds `draftProjectId` in state and passes it to both `Sidebar` and `Main`. `Main` re-passes it to `ActiveCard` and renders `LogHeader`, `FilterBar`, `EntryList`.

- [ ] **Step 1: Write `Main.tsx`**

```tsx
import { useMemo, useState } from "react";
import { useStore } from "../lib/store.tsx";
import { ActiveCard } from "./ActiveCard.tsx";
import { EntryList } from "./EntryList.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { LogHeader } from "./LogHeader.tsx";
import "./Main.css";

export function Main({
  draftProjectId,
  setDraftProjectId,
}: {
  draftProjectId: number | null;
  setDraftProjectId: (id: number | null) => void;
}) {
  const { todaySegments, allTags, openSegment } = useStore();
  const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
  const [filterTags, setFilterTags] = useState<Set<string>>(new Set());

  const filtered = useMemo(
    () =>
      todaySegments.filter(
        (e) =>
          (filterProjects.size === 0 || filterProjects.has(e.project_id)) &&
          (filterTags.size === 0 || e.tags.some((t) => filterTags.has(t))),
      ),
    [todaySegments, filterProjects, filterTags],
  );

  const totalMins = filtered.reduce(
    (a, e) => a + (e.end_timestamp - e.start_timestamp) / 60,
    0,
  );

  return (
    <div>
      <ActiveCard
        draftProjectId={openSegment ? openSegment.project_id : draftProjectId}
        setDraftProjectId={setDraftProjectId}
      />
      <LogHeader
        totalMins={totalMins}
        filtered={filterProjects.size > 0 || filterTags.size > 0}
      />
      <FilterBar
        filterProjects={filterProjects}
        setFilterProjects={setFilterProjects}
        filterTags={filterTags}
        setFilterTags={setFilterTags}
        availableTags={allTags}
      />
      <EntryList filterProjects={filterProjects} filterTags={filterTags} />
    </div>
  );
}
```

`src/components/Main.css`:

```css
.main {
  min-width: 0;
}
```

- [ ] **Step 2: Rewrite `src/App.tsx`**

```tsx
import { useEffect, useState } from "react";
import "./App.css";
import { Header } from "./components/Header.tsx";
import { Main } from "./components/Main.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { StoreProvider, useStore } from "./lib/store.tsx";

function Layout() {
  const { activeProjects, openSegment, loading, error } = useStore();
  const [draftProjectId, setDraftProjectId] = useState<number | null>(null);

  useEffect(() => {
    if (draftProjectId == null && activeProjects.length > 0) {
      setDraftProjectId(activeProjects[0].id);
    }
  }, [activeProjects, draftProjectId]);

  const selectedId = openSegment ? openSegment.project_id : draftProjectId;

  if (loading) return <div className="app"><div className="loading-banner">Loading…</div></div>;

  return (
    <div className="app">
      {error && <div className="error-banner">{error}</div>}
      <Header />
      <div className="layout">
        <Sidebar
          selectedProjectId={selectedId}
          onSelectProject={(id) => {
            if (!openSegment) setDraftProjectId(id);
          }}
        />
        <div className="main">
          <Main
            draftProjectId={draftProjectId}
            setDraftProjectId={setDraftProjectId}
          />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Layout />
    </StoreProvider>
  );
}
```

- [ ] **Step 3: Verify full build**

Run: `deno task build`
Expected: PASS (tsc strict + vite build).

- [ ] **Step 4: Verify pure-helper tests still pass**

Run: `deno test`
Expected: all `time.test.ts` tests PASS.

- [ ] **Step 5: Smoke the running app**

Run: `deno task tauri dev`
Expected:
- Window opens; "Punch" title; projects from seed data appear with active "Acme Website Redesign"; archives fold empty initially.
- Today's log lists seeded entries that fall on today's date (some seeded rows are days ago — if none today, the empty hint shows; that's expected since test data is fixed).
- Week and All-time bars render with per-project colors.
- Selecting a project highlights the sidebar + the active-card accent.
- Clicking punch creates an open segment (card turns into stop, readout ticks). Quitting and relaunching resumes it. Punch-out closes it; a new logged entry appears at the top of Today's log.
- Editing a logged entry via inline form, changing times/project/tags, Save persists; Delete removes it.
- Filtering by project or tag narrows the list and updates the `(filtered)` total.

- [ ] **Step 6: Commit**

```bash
git add src/components/Main.tsx src/components/Main.css src/App.tsx
git commit -m "feat(ui): wire App + Main; resume + filters + sidebar sync"
```

---

## Notes for the executor

- Biome is configured (`biome.json`, tabs + double quotes). If a runnable `biome` is available, prefer `biome check --write src` before each commit; otherwise match the style manually (tabs, double quotes).
- The `deno task build` command is the canonical typecheck — it runs `tsc --noEmit` (via `tsc && vite build`) and fails on strict violations including `noUnusedLocals`/`noUnusedParameters`. Run it after every code step.
- CSS `@import "./WeekSummary.css";` inside `LifetimeSummary.css` works under Vite; both files resolve relative to the component directory.
- Task 8's Step 4 deliberately fails until Task 9; commit only at Task 9 Step 4.
- The seeded test data uses `unixepoch('now', '-N days')`, so most segments are in past days — Today's log will often be empty on first run. That is expected; punch a new entry to populate it.