import { useMemo, useState } from "react";
import { useStore } from "../lib/store.tsx";
import { totalMins } from "../lib/time.ts";
import { useSegmentFilters } from "../lib/useSegmentFilters.ts";
import { ActiveCard } from "./ActiveCard.tsx";
import { EntryList } from "./EntryList.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { LogHeader } from "./LogHeader.tsx";
import { TagManagerModal } from "./TagManagerModal.tsx";
import "./Main.css";

export function Main({
  draftProjectId,
  setDraftProjectId,
}: {
  draftProjectId: number | null;
  setDraftProjectId: (id: number | null) => void;
}) {
  const { activeProjects, archivedProjects, todaySegments, openSegment } =
    useStore();
  const allProjects = useMemo(
    () => [...activeProjects, ...archivedProjects],
    [activeProjects, archivedProjects],
  );
  const usedProjects = useMemo(() => {
    const ids = new Set<number>();
    for (const s of todaySegments) ids.add(s.project_id);
    if (openSegment) ids.add(openSegment.project_id);
    return allProjects.filter((p) => ids.has(p.id));
  }, [todaySegments, openSegment, allProjects]);
  const {
    filterProjects,
    setFilterProjects,
    filterTags,
    setFilterTags,
    filterProjectTags,
    setFilterProjectTags,
    availableProjectTags,
    availableSegmentTags,
    filtered,
    anyActive,
  } = useSegmentFilters(todaySegments, usedProjects);
  const [managingTags, setManagingTags] = useState(false);

  return (
    <div>
      <ActiveCard
        draftProjectId={openSegment ? openSegment.project_id : draftProjectId}
        setDraftProjectId={setDraftProjectId}
      />
      <LogHeader totalMins={totalMins(filtered)} filtered={anyActive} />
      <FilterBar
        projects={usedProjects}
        filterProjects={filterProjects}
        setFilterProjects={setFilterProjects}
        filterTags={filterTags}
        setFilterTags={setFilterTags}
        availableTags={availableSegmentTags}
        filterProjectTags={filterProjectTags}
        setFilterProjectTags={setFilterProjectTags}
        availableProjectTags={availableProjectTags}
        onManageTags={() => setManagingTags(true)}
      />
      <EntryList segments={filtered} />
      {managingTags && (
        <TagManagerModal onClose={() => setManagingTags(false)} />
      )}
    </div>
  );
}
