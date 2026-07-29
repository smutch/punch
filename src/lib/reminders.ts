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
  await sendNotification({ title: REMINDER_TITLE, body: REMINDER_BODY });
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
