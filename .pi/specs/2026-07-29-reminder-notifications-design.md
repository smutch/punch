# Reminder Notifications ("Start your timer")

**Date:** 2026-07-29
**Status:** Approved, pending implementation

## Goal

While the app is running, if no segment has been active for 10 minutes, show an
opt-in system notification reminding the user to punch in:

> **Title:** Punch
> **Body:** No Punch segment is active. Should you be tracking this?

Clicking the notification brings the app to the foreground / opens the window
(the OS default for a desktop notification on macOS). No requirement to switch
to the Today view specifically.

## Decisions (from brainstorming)

- **Toggle location:** a bell toggle button in the existing `Header`, next to
  the date block. Active = filled/highlighted (`--brass`), inactive = muted
  outline (`--text-dim`).
- **Idle basis:** "since app launch or last segment end, whichever is later."
  Implemented by tracking only transitions that happen while the app is
  running (see "Idle clock") so historical segments never need to be queried.
- **Repeat:** once, then silent until the app is focused or a segment starts
  (the user's explicit choice over a repeating nag). The act of focusing after
  a reminder also resets the "shown" flag, so the next reminder requires
  another full 10-minute idle.
- **Click behavior:** rely on the OS Desktop default — clicking the
  notification activates/reopens the app. The existing `RunEvent::Reopen`
  handler in `lib.rs` already `unminimize() + show() + set_focus()`s the main
  window (same path the dock icon uses), so a hidden window is revealed on
  activation. No JS click handler is required (the plugin's `onAction` /
  action callback is mobile-only on desktop).
- **Persistence:** `remindersEnabled` in `localStorage` under key
  `punch.reminders.enabled`. No DB migration — one boolean does not justify a
  migration, and `localStorage` is the native/stdlib path.
- **Plugin:** add `tauri-plugin-notification` (Rust crate + JS npm package) and
  the `notification:default` capability.

## Idle clock

State held in refs inside an effect in `src/App.tsx`:

- `idleSinceRef: number | null` — epoch ms of when the current idle period
  began.
- `reminderShownRef: boolean` — whether a reminder has already fired for the
  current idle period.

Transitions:

- **App launch, no open segment:** `idleSinceRef = Date.now()`,
  `reminderShownRef = false`.
- **App launch, open segment exists:** `idleSinceRef = null` (a segment is
  running → not idle).
- **Segment starts** (`openSegment` null → non-null): `idleSinceRef = null`,
  `reminderShownRef = false`.
- **Segment ends** (`openSegment` non-null → null): `idleSinceRef = Date.now()`,
  `reminderShownRef = false` (start counting the 10 minutes from punch-out).
- **App window focused:** `reminderShownRef = false` (reset, allowing a new
  reminder after another full idle period). `idleSinceRef` is **not** reset on
  focus — focus does not restart the idle clock. (Ponytail: this means a user
  who flips back to a still-idle app won't immediately be re-nagged, but won't
  get credit for "working" just by glancing at the window.)

A 30-second `setInterval` evaluates the reminder predicate (see "Pure logic").

## Pure logic (testable)

`src/lib/reminders.ts` exports a pure predicate:

```ts
export function shouldRemind(args: {
  remindersEnabled: boolean;
  permissionGranted: boolean;
  openSegment: unknown | null;
  idleSince: number | null;   // epoch ms, null = not idle
  reminderShown: boolean;
  now: number;               // epoch ms
  thresholdMs: number;       // 10 * 60_000
}): boolean;
```

Returns `true` iff: enabled, permission granted, no open segment, `idleSince`
set, `now - idleSince >= thresholdMs`, and `!reminderShown`.

Text constants and localStorage helpers also live in this module:

- `REMINDER_TITLE = "Punch"`
- `REMINDER_BODY = "No Punch segment is active. Should you be tracking this?"`
- `getReminderPref(): boolean` (reads localStorage, default `false`)
- `setReminderPref(value: boolean): void`
- `ensureNotificationPermission(): Promise<boolean>` — `isPermissionGranted`
  → `requestPermission` if needed.
- `sendReminder(): Promise<void>` — guards on permission then `sendNotification`.

`src/lib/reminders.test.ts` — Deno tests for `shouldRemind` (covers: disabled,
no permission, open segment, idle not elapsed, already shown, elapsed + shown?,
elapsed + not shown → fires). Test file excluded from tsc.

## UI

`Header` gains a bell toggle button rendered in the right side of the header
(after `.date-block`), styled with `--brass`/`--text-dim`. Props:
`remindersEnabled: boolean`, `onToggleReminders: () => void`. The toggle is
 purely visual state from `App`; no store involvement.

## Wiring

`src/App.tsx`:

- Local `useState` `remindersEnabled` initialized from `getReminderPref()`,
  persisted via a `useEffect` calling `setReminderPref` on change.
- Passed to `Header` with a toggle callback. Toggling on triggers
  `ensureNotificationPermission()`; if denied, the toggle still flips but
  `shouldRemind`'s permission guard prevents notifications.
- An effect owns the two refs + the 30s interval + `openSegment` transition
  tracking + the window `FocusChanged` listener (focus only resets
  `reminderShown`).

## Files / changes

1. `src-tauri/Cargo.toml` — add `tauri-plugin-notification = "2"`.
2. `src-tauri/src/lib.rs` — `.plugin(tauri_plugin_notification::init())`.
3. `src-tauri/capabilities/default.json` — add `"notification:default"`.
4. `deno.json` — add `@tauri-apps/plugin-notification` import map entry.
5. `src/lib/reminders.ts` (new) — predicate + helpers + constants.
6. `src/lib/reminders.test.ts` (new) — Deno tests for the predicate.
7. `src/components/Header.tsx` + `Header.css` — bell toggle.
8. `src/App.tsx` — `remindersEnabled` state, persistence, reminder effect.

## Non-goals

- Switching to the Today view on notification click — explicitly dropped
  (rely on OS activation + existing `Reopen` window reveal).
- A DB-backed settings table — `localStorage` suffices for one boolean.
- Repeating nag — single nudge per idle period per user choice.
- A tray-menu toggle — Header toggle chosen instead.
- Notifications while the segment is running — by definition not idle.

## Open verification (during implementation)

Confirm that clicking a macOS desktop notification while the main window is
hidden actually routes through the existing `RunEvent::Reopen` handler (or
otherwise that the window reappears). If the hidden-window case does not
reveal via the current path, add a small Rust step to show+focus the window on
app activation. Verify by running `deno task tauri dev`, punching out, hiding
the window (`Cmd+W`), waiting 10 minutes (or temporarily lowering the
threshold for testing), and clicking the notification.