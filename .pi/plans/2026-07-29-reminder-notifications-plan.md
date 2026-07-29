# Reminder Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an opt-in Header bell toggle that fires a macOS system notification ("No Punch segment is active. Should you be tracking this?") when no segment has been active for 10 minutes; clicking the notification brings the app to the foreground.

**Architecture:** The Tauri `notification` plugin sends normal-from JS. A pure `shouldRemind()` predicate in `src/lib/reminders.ts` (TDD-tested) decides when to fire. `src/App.tsx` owns an idle clock in refs (restarted on segment start/end and app launch) plus a 30 s interval + a window-focus listener that resets the "already shown" flag. The preference lives in `localStorage`; the bell toggle lives in the existing `Header`.

**Tech Stack:** Tauri v2 `tauri-plugin-notification` (Rust + `@tauri-apps/plugin-notification` npm), React 19, TypeScript strict, Deno tasks, Biome, plain CSS.

## Global Constraints

- Tabs for indent, double-quoted strings (Biome config in `biome.json`). TypeScript strict with `noUnusedLocals`/`noUnusedParameters` — remove unused vars.
- `*.test.ts` files are excluded from the tsc build; they start with `/// <reference lib="deno.ns" />` and import from `jsr:@std/assert`.
- Frontend-direct DB/OS access lives behind typed functions; no new SQLite migrations for this feature (preference is `localStorage`).
- Exact reminder copy (verbatim): `REMINDER_TITLE = "Punch"`, `REMINDER_BODY = "No Punch segment is active. Should you be tracking this?"`.
- Threshold: `10 * 60_000` ms. Tick interval: `30_000` ms.
- Design tokens (from `src/App.css`): `--brass: #c79a44;`, `--text-dim: #b7beb9;`, `--text-hi: #f4f0e6;`, `--graphite-light: #3b403d;`.
- Notification permission handled via `isPermissionGranted()` → `requestPermission()` (mandatory on macOS first run).

**Spec:** `.pi/specs/2026-07-29-reminder-notifications-design.md`

---

### Task 1: Wire up tauri-plugin-notification

**Files:**
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/src/lib.rs`
- Modify: `src-tauri/capabilities/default.json`
- Modify: `deno.json`

**Interfaces:**
- Produces: the `@tauri-apps/plugin-notification` JS package resolvable from frontend imports; plugin registered so `sendNotification`/`isPermissionGranted`/`requestPermission` work at runtime.

- [ ] **Step 1: Add the Rust crate dependency**

In `src-tauri/Cargo.toml`, add to `[dependencies]` (next to the other Tauri plugins):

```toml
tauri-plugin-notification = "2"
```

- [ ] **Step 2: Register the plugin in Rust**

In `src-tauri/src/lib.rs`, inside `tauri::Builder::default()…` (right after `.plugin(tauri_plugin_dialog::init())`), add:

```rust
        .plugin(tauri_plugin_notification::init())
```

- [ ] **Step 3: Add the notification capability permission**

In `src-tauri/capabilities/default.json`, add `"notification:default"` to the `"permissions"` array (after `"dialog:allow-save"`):

```json
    "dialog:allow-save",
    "notification:default"
  ]
```

- [ ] **Step 4: Add the JS package to the Deno import map**

In `deno.json`, add to `"imports"` (alphabetical, after the `plugin-opener` line):

```json
    "@tauri-apps/plugin-notification": "npm:@tauri-apps/plugin-notification@^2",
```

- [ ] **Step 5: Build-check Rust**

Run: `cd src-tauri && cargo check`
Expected: compiles with the new crate (may download the crate the first time). No errors.

- [ ] **Step 6: Lint/typecheck frontend**

Run: `cd .. && deno task check`
Expected: Biome passes. (No JS yet uses the plugin, so nothing else to verify.)

- [ ] **Step 7: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/src/lib.rs src-tauri/capabilities/default.json deno.json
git commit -m "feat: wire up tauri-plugin-notification"
```

---

### Task 2: reminders.ts — pure predicate + helpers (TDD)

**Files:**
- Create: `src/lib/reminders.test.ts`
- Create: `src/lib/reminders.ts`

**Interfaces:**
- Produces (exact signatures used by later tasks):
  - `export const REMINDER_TITLE = "Punch"`
  - `export const REMINDER_BODY = "No Punch segment is active. Should you be tracking this?"`
  - `export const REMINDER_THRESHOLD_MS = 10 * 60_000`
  - `export const REMINDER_TICK_MS = 30_000`
  - `export function getReminderPref(): boolean`
  - `export function setReminderPref(value: boolean): void`
  - `export async function ensureNotificationPermission(): Promise<boolean>`
  - `export async function sendReminder(): Promise<void>`
  - `export function shouldRemind(args: { remindersEnabled: boolean; permissionGranted: boolean; hasOpenSegment: boolean; idleSince: number | null; reminderShown: boolean; now: number; thresholdMs: number; }): boolean`

- [ ] **Step 1: Write the failing test**

Create `src/lib/reminders.test.ts`:

```ts
/// <reference lib="deno.ns" />
import { assert, assertFalse } from "jsr:@std/assert";
import { shouldRemind } from "./reminders.ts";

const NOW = 1_700_000_000_000;
const base = {
  remindersEnabled: true,
  permissionGranted: true,
  hasOpenSegment: false,
  idleSince: NOW - 11 * 60_000,
  reminderShown: false,
  now: NOW,
  thresholdMs: 10 * 60_000,
};

Deno.test("shouldRemind fires after threshold idle", () => {
  assert(shouldRemind(base));
});

Deno.test("shouldRemind blocked when disabled", () => {
  assertFalse(shouldRemind({ ...base, remindersEnabled: false }));
});

Deno.test("shouldRemind blocked without permission", () => {
  assertFalse(shouldRemind({ ...base, permissionGranted: false }));
});

Deno.test("shouldRemind blocked with an open segment", () => {
  assertFalse(shouldRemind({ ...base, hasOpenSegment: true }));
});

Deno.test("shouldRemind blocked when not idle (idleSince null)", () => {
  assertFalse(shouldRemind({ ...base, idleSince: null }));
});

Deno.test("shouldRemind blocked before threshold", () => {
  assertFalse(shouldRemind({ ...base, idleSince: NOW - 5 * 60_000 }));
});

Deno.test("shouldRemind blocked when already shown", () => {
  assertFalse(shouldRemind({ ...base, reminderShown: true }));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `deno test src/lib/reminders.test.ts`
Expected: FAIL — `Cannot resolve module "./reminders.ts"` / `shouldRemind is not defined`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/reminders.ts`:

```ts
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

const STORAGE_KEY = "punch.reminders.enabled";

export const REMINDER_TITLE = "Punch";
export const REMINDER_BODY =
  "No Punch segment is active. Should you be tracking this?";
export const REMINDER_THRESHOLD_MS = 10 * 60_000;
export const REMINDER_TICK_MS = 30_000;

export function getReminderPref(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setReminderPref(value: boolean): void {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, "1");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // localStorage may be unavailable; preference is best-effort.
  }
}

export async function ensureNotificationPermission(): Promise<boolean> {
  let granted = await isPermissionGranted();
  if (!granted) {
    const perm = await requestPermission();
    granted = perm === "granted";
  }
  return granted;
}

export async function sendReminder(): Promise<void> {
  const granted = await ensureNotificationPermission();
  if (!granted) return;
  sendNotification({ title: REMINDER_TITLE, body: REMINDER_BODY });
}

export function shouldRemind(args: {
  remindersEnabled: boolean;
  permissionGranted: boolean;
  hasOpenSegment: boolean;
  idleSince: number | null;
  reminderShown: boolean;
  now: number;
  thresholdMs: number;
}): boolean {
  return (
    args.remindersEnabled &&
    args.permissionGranted &&
    !args.hasOpenSegment &&
    args.idleSince !== null &&
    args.now - args.idleSince >= args.thresholdMs &&
    !args.reminderShown
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `deno test src/lib/reminders.test.ts`
Expected: 7 tests PASS.

- [ ] **Step 5: Lint/typecheck**

Run: `deno task check && deno task build`
Expected: Biome clean; tsc clean (test file excluded from tsc). The `reminders.ts` import of `@tauri-apps/plugin-notification` resolves via the import map added in Task 1.

- [ ] **Step 6: Commit**

```bash
git add src/lib/reminders.ts src/lib/reminders.test.ts
git commit -m "feat: add reminder predicate and notification helpers"
```

---

### Task 3: Header bell toggle

**Files:**
- Modify: `src/components/Header.tsx`
- Modify: `src/components/Header.css`

**Interfaces:**
- Consumes: `Header` is rendered by `Layout` in `src/App.tsx`.
- Produces: `<Header remindersEnabled={boolean} onToggleReminders={() => void} />`.

- [ ] **Step 1: Update Header component**

Replace `src/components/Header.tsx` with:

```tsx
import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import "./Header.css";

export function Header({
  remindersEnabled,
  onToggleReminders,
}: {
  remindersEnabled: boolean;
  onToggleReminders: () => void;
}) {
  const { weekTotals } = useStore();
  const totalMins = weekTotals.reduce((a, t) => a + t.mins, 0);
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
      <div className="header-right">
        <div className="date-block">
          <strong>{label}</strong>
          week total <span>{minsToLabel(totalMins)}</span>
        </div>
        <button
          type="button"
          className={"reminder-toggle" + (remindersEnabled ? " on" : "")}
          aria-pressed={remindersEnabled}
          aria-label={
            remindersEnabled ? "Disable punch reminders" : "Enable punch reminders"
          }
          title={
            remindersEnabled ? "Disable punch reminders" : "Enable punch reminders"
          }
          onClick={onToggleReminders}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 2a1.5 1.5 0 0 0-1.5 1.5v.7C7.79 4.86 6 7.27 6 10v4l-1.6 2.2A1 1 0 0 0 5.2 18h13.6a1 1 0 0 0 .8-1.8L18 14v-4c0-2.73-1.79-5.14-4.5-5.8v-.7A1.5 1.5 0 0 0 12 2Zm0 20a2.5 2.5 0 0 0 2.45-2H9.55A2.5 2.5 0 0 0 12 22Z"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: Update Header CSS**

Append to `src/components/Header.css`:

```css
.header-right {
  display: flex;
  align-items: center;
  gap: 14px;
}

.reminder-toggle {
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--text-dim);
  padding: 4px;
  display: inline-flex;
  line-height: 0;
}

.reminder-toggle:hover {
  color: var(--text-hi);
}

.reminder-toggle.on {
  color: var(--brass);
}

.reminder-toggle svg {
  width: 18px;
  height: 18px;
  display: block;
}

@media (prefers-reduced-motion: no-preference) {
  .reminder-toggle {
    transition: color 120ms ease;
  }
}
```

- [ ] **Step 3: Lint/typecheck**

Run: `deno task check && deno task build`
Expected: Build fails — `src/App.tsx` still renders `<Header />` without the two new required props. That error is fixed in Task 4; for now, confirm Biome passes the changed files:

Run: `deno task check`
Expected: Biome clean.

(Do not commit yet — Task 4 fixes the build. tsc is expected to fail until Task 4 passes the props.)

- [ ] **Step 4: Commit (Header changes only)**

```bash
git add src/components/Header.tsx src/components/Header.css
git commit -m "feat: add reminder bell toggle to Header"
```

---

### Task 4: App.tsx wiring — state, persistence, reminder effect

**Files:**
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `Header` new props (Task 3); `getReminderPref`, `setReminderPref`, `ensureNotificationPermission`, `sendReminder`, `shouldRemind`, `REMINDER_THRESHOLD_MS`, `REMINDER_TICK_MS` (Task 2); `useStore().openSegment`.
- Produces: working end-to-end reminder feature.

- [ ] **Step 1: Update imports and Layout**

Replace `src/App.tsx` with:

```tsx
import { useEffect, useRef, useState } from "react";
import "./App.css";
import { Header } from "./components/Header.tsx";
import { History } from "./components/History.tsx";
import { Main } from "./components/Main.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { ViewTabs } from "./components/ViewTabs.tsx";
import {
  REMINDER_THRESHOLD_MS,
  REMINDER_TICK_MS,
  ensureNotificationPermission,
  getReminderPref,
  sendReminder,
  setReminderPref,
  shouldRemind,
} from "./lib/reminders.ts";
import { StoreProvider, useStore } from "./lib/store.tsx";
import { getCurrentWindow } from "@tauri-apps/api/window";

function Layout() {
  const { activeProjects, openSegment, loading, error } = useStore();
  const [draftProjectId, setDraftProjectId] = useState<number | null>(null);
  const [view, setView] = useState<"today" | "history">("today");
  const [remindersEnabled, setRemindersEnabled] = useState(getReminderPref);

  useEffect(() => {
    if (draftProjectId == null && activeProjects.length > 0) {
      setDraftProjectId(activeProjects[0].id);
    }
  }, [activeProjects, draftProjectId]);

  useEffect(() => {
    setReminderPref(remindersEnabled);
    if (remindersEnabled) void ensureNotificationPermission();
  }, [remindersEnabled]);

  const selectedId = openSegment ? openSegment.project_id : draftProjectId;

  const openSegmentRef = useRef(openSegment);
  openSegmentRef.current = openSegment;
  const remindersEnabledRef = useRef(remindersEnabled);
  remindersEnabledRef.current = remindersEnabled;

  const idleSinceRef = useRef<number | null>(null);
  const reminderShownRef = useRef(false);
  const permissionRef = useRef(false);
  const prevOpenRef = useRef(false);

  // Reminder timing: idle clock + 30s tick + focus reset.
  useEffect(() => {
    const open = openSegment != null;
    idleSinceRef.current = open ? null : Date.now();
    reminderShownRef.current = false;
    prevOpenRef.current = open;

    const id = setInterval(() => {
      const nowOpen = openSegmentRef.current != null;
      if (nowOpen !== prevOpenRef.current) {
        idleSinceRef.current = nowOpen ? null : Date.now();
        reminderShownRef.current = false;
        prevOpenRef.current = nowOpen;
      }
      const fire = shouldRemind({
        remindersEnabled: remindersEnabledRef.current,
        permissionGranted: permissionRef.current,
        hasOpenSegment: openSegmentRef.current != null,
        idleSince: idleSinceRef.current,
        reminderShown: reminderShownRef.current,
        now: Date.now(),
        thresholdMs: REMINDER_THRESHOLD_MS,
      });
      if (fire && idleSinceRef.current !== null) {
        reminderShownRef.current = true;
        void sendReminder();
      }
    }, REMINDER_TICK_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    void ensureNotificationPermission().then((g) => {
      permissionRef.current = g;
    });
  }, [remindersEnabled]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (focused) reminderShownRef.current = false;
      })
      .then((u) => {
        unlisten = u;
      });
    return () => {
      unlisten?.();
    };
  }, []);

  if (loading) {
    return (
      <div className="app">
        <div className="loading-banner">Loading…</div>
      </div>
    );
  }

  return (
    <div className="app">
      {error && <div className="error-banner">{error}</div>}
      <Header
        remindersEnabled={remindersEnabled}
        onToggleReminders={() => setRemindersEnabled((v) => !v)}
      />
      <ViewTabs view={view} onView={setView} />
      <div className="view view-today" hidden={view !== "today"}>
        <div className="layout">
          <Sidebar
            selectedProjectId={selectedId}
            onSelectProject={(id) => {
              if (!openSegment) setDraftProjectId(id);
            }}
            onProjectDeleted={(id) => {
              if (draftProjectId === id) setDraftProjectId(null);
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
      <div className="view view-history" hidden={view !== "history"}>
        <History />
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

- [ ] **Step 2: Lint/typecheck/build**

Run: `deno task check && deno task build`
Expected: Biome clean; tsc clean. No unused locals/params.

- [ ] **Step 3: Run the pure tests (regression)**

Run: `deno task test`
Expected: existing tests + the 7 `reminders.test.ts` tests all PASS.

- [ ] **Step 4: Commit**

```bash
git add src/App.tsx
git commit -m "feat: wire reminder toggle, idle clock, and notifications into App"
```

---

### Task 5: Manual + runtime verification

**Files:** none.

- [ ] **Step 1: Run the full app**

Run: `deno task tauri dev`
Expected: app window opens, no Rust or console errors; the notification plugin initializes.

- [ ] **Step 2: Verify the bell toggle persists**

Click the bell in the header → it turns brass (`--brass`). Restart the app (`Cmd+Q` relaunch). The bell is still brass on reload (preference read from `localStorage`).

- [ ] **Step 3: Verify notification permission prompt**

First enable should trigger the macOS notification permission prompt. Grant it. (If already granted, no prompt.)

- [ ] **Step 4: Verify a reminder fires after idle**

Temporarily lower the threshold to test quickly: in `src/lib/reminders.ts` swap `REMINDER_THRESHOLD_MS = 10 * 60_000` to `REMINDER_THRESHOLD_MS = 20_000` (20 s) **in a throwaway edit you do not commit**. With the bell enabled and no open segment, wait ~20–30 s. The notification "No Punch segment is active. Should you be tracking this?" appears. Punch in → no further notifications while running. Punch out → after the (lowered) threshold, exactly one more notification fires (not a repeating nag).

- [ ] **Step 5: Verify click reveals the app (hidden-window case)**

Hide the window (`Cmd+W`, which hides per `lib.rs`'s prevent-close handler). Wait for a reminder to fire. Click the notification. The main window reappears and is focused (routing through the existing `RunEvent::Reopen` handler in `lib.rs`).

**Open verification (from spec):** If clicking the notification while the window is hidden does NOT reveal it via `RunEvent::Reopen`, add a small Rust step that shows + focuses the window on app activation (e.g. listen for the main window's activation). Record the result here before marking complete.

- [ ] **Step 6: Restore the real threshold**

Revert the throwaway `REMINDER_THRESHOLD_MS` change to `10 * 60_000`. Run `deno task check && deno task build` to confirm clean. No commit needed (no tracked change); ensure `git status` is clean of the threshold edit.

- [ ] **Step 7: Final verification**

Run: `deno task check && deno task build && deno task test`
Expected: all green.