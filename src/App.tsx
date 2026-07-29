import { useEffect, useRef, useState } from "react";
import "./App.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Header } from "./components/Header.tsx";
import { History } from "./components/History.tsx";
import { Main } from "./components/Main.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { ViewTabs } from "./components/ViewTabs.tsx";
import {
  ensureNotificationPermission,
  getReminderPref,
  REMINDER_THRESHOLD_MS,
  REMINDER_TICK_MS,
  sendReminder,
  setReminderPref,
  shouldRemind,
} from "./lib/reminders.ts";
import { StoreProvider, useStore } from "./lib/store.tsx";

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
      if (fire) {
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
    let cancelled = false;
    getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (focused) reminderShownRef.current = false;
      })
      .then((u) => {
        if (cancelled) {
          u();
        } else {
          unlisten = u;
        }
      });
    return () => {
      cancelled = true;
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
