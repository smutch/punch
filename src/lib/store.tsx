import { emit } from "@tauri-apps/api/event";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getOpenSegment,
  getProjectTotals,
  getTodaySegments,
  listAllProjectTags,
  listProjects,
} from "./db.ts";
import { todayBounds, weekBounds } from "./time.ts";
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
  allProjectTags: string[];
  segmentsVersion: number;
  dayVersion: number;
  refresh: () => Promise<void>;
  clearError: () => void;
  setError: (error: string | null) => void;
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
  const [allProjectTags, setAllProjectTags] = useState<string[]>([]);
  const [segmentsVersion, setSegmentsVersion] = useState(0);
  const [dayVersion, setDayVersion] = useState(0);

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
      const tb = todayBounds(new Date());
      setTodayTotals(await getProjectTotals(tb.start, tb.end));
      setAllProjectTags(await listAllProjectTags());
      setSegmentsVersion((v) => v + 1);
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

  useEffect(() => {
    if (loading) return;
    void emit(
      "active-segment",
      openSegment && {
        project_name: openSegment.project_name,
        project_color: openSegment.project_color,
        start_timestamp: openSegment.start_timestamp,
      },
    );
  }, [loading, openSegment]);

  useEffect(() => {
    let lastDay = new Date().toDateString();
    const id = setInterval(() => {
      const today = new Date().toDateString();
      if (today !== lastDay) {
        lastDay = today;
        void refresh();
        setDayVersion((v) => v + 1);
      }
    }, 60000);
    return () => clearInterval(id);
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
      allProjectTags,
      segmentsVersion,
      dayVersion,
      refresh,
      clearError: () => setError(null),
      setError,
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
      allProjectTags,
      segmentsVersion,
      dayVersion,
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
