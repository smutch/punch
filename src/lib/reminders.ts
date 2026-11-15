import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";

const STORAGE_KEY = "punch.reminders.enabled";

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
