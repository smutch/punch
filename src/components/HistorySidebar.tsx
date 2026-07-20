import type { Project } from "../lib/types.ts";
import { DateRangeBar } from "./DateRangeBar.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { StatsBar } from "./StatsBar.tsx";
import "./HistorySidebar.css";

export function HistorySidebar({
  fromStr,
  toStr,
  onFrom,
  onTo,
  onPreset,
  showArchived,
  setShowArchived,
  totalMins,
  entries,
  projectAgg,
  tagAgg,
  chipProjects,
  filterProjects,
  setFilterProjects,
  filterTags,
  setFilterTags,
  availableTags,
  filterProjectTags,
  setFilterProjectTags,
  availableProjectTags,
}: {
  fromStr: string;
  toStr: string;
  onFrom: (s: string) => void;
  onTo: (s: string) => void;
  onPreset: (from: string, to: string) => void;
  showArchived: boolean;
  setShowArchived: (v: boolean) => void;
  totalMins: number;
  entries: number;
  projectAgg: Array<{
    projectId: number;
    projectName: string;
    color: string;
    mins: number;
  }>;
  tagAgg: Array<{ tag: string; mins: number }>;
  chipProjects: Project[];
  filterProjects: Set<number>;
  setFilterProjects: (s: Set<number>) => void;
  filterTags: Set<string>;
  setFilterTags: (s: Set<string>) => void;
  availableTags: string[];
  filterProjectTags: Set<string>;
  setFilterProjectTags: (s: Set<string>) => void;
  availableProjectTags: string[];
}) {
  return (
    <div className="history-sidebar">
      <DateRangeBar
        fromStr={fromStr}
        toStr={toStr}
        onFrom={onFrom}
        onTo={onTo}
        onPreset={onPreset}
      />
      <StatsBar
        totalMins={totalMins}
        entries={entries}
        projectAgg={projectAgg}
        tagAgg={tagAgg}
      />
      <div className="history-archived-toggle">
        <label>
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.currentTarget.checked)}
          />
          Show archived projects
        </label>
      </div>
      <FilterBar
        projects={chipProjects}
        filterProjects={filterProjects}
        setFilterProjects={setFilterProjects}
        filterTags={filterTags}
        setFilterTags={setFilterTags}
        availableTags={availableTags}
        filterProjectTags={filterProjectTags}
        setFilterProjectTags={setFilterProjectTags}
        availableProjectTags={availableProjectTags}
      />
    </div>
  );
}
