import { useEffect, useState } from "react";
import "./App.css";
import { emit } from "@tauri-apps/api/event";
import { Header } from "./components/Header.tsx";
import { History } from "./components/History.tsx";
import { Main } from "./components/Main.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { ViewTabs } from "./components/ViewTabs.tsx";
import {
  ensureNotificationPermission,
  getReminderPref,
  setReminderPref,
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
    void emit("reminders-enabled", remindersEnabled);
    if (remindersEnabled) void ensureNotificationPermission();
  }, [remindersEnabled]);

  const selectedId = openSegment ? openSegment.project_id : draftProjectId;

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
