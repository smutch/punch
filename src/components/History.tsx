import { useCallback, useEffect, useMemo, useState } from "react";
import { getSegmentsByRange } from "../lib/db.ts";
import { exportSegments } from "../lib/export.ts";
import { pageCount, paginate } from "../lib/filter.ts";
import { useStore } from "../lib/store.tsx";
import {
  aggregateByProject,
  aggregateByTag,
  DAY,
  fromLocalDateInput,
  toLocalDateInput,
  totalMins,
  weekBounds,
} from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import { useSegmentFilters } from "../lib/useSegmentFilters.ts";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { HistoryRow } from "./HistoryRow.tsx";
import { HistorySidebar } from "./HistorySidebar.tsx";
import "./History.css";

export function History() {
  const { activeProjects, archivedProjects, segmentsVersion, dayVersion } =
    useStore();
  const [fromStr, setFromStr] = useState(() =>
    toLocalDateInput(weekBounds(new Date()).start),
  );
  const [toStr, setToStr] = useState(() =>
    toLocalDateInput(Math.floor(Date.now() / 1000)),
  );

  useEffect(() => {
    const now = new Date();
    const wb = weekBounds(now);
    setFromStr(toLocalDateInput(wb.start));
    setToStr(toLocalDateInput(Math.floor(now.getTime() / 1000)));
  }, [dayVersion]);
  const [rangeSegments, setRangeSegments] = useState<SegmentRow[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [editingId, setEditingId] = useState<number | "new" | null>(null);

  const refreshHistory = useCallback(async () => {
    const start = fromStr ? fromLocalDateInput(fromStr) : 0;
    const end = toStr ? fromLocalDateInput(toStr) + DAY : null;
    const rows = await getSegmentsByRange(start, end);
    setRangeSegments(rows);
  }, [fromStr, toStr]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory, segmentsVersion]);

  const chipProjects = useMemo(
    () =>
      showArchived ? [...activeProjects, ...archivedProjects] : activeProjects,
    [showArchived, activeProjects, archivedProjects],
  );

  const visibleSegments = useMemo(() => {
    if (showArchived) return rangeSegments;
    const archivedIds = new Set(archivedProjects.map((p) => p.id));
    return rangeSegments.filter((e) => !archivedIds.has(e.project_id));
  }, [rangeSegments, showArchived, archivedProjects]);

  // availableSegmentTags derives from visibleSegments when showArchived is off, so tags appearing only on archived-project segments are not offered as filter chips.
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
  } = useSegmentFilters(visibleSegments, chipProjects);

  const projectAgg = useMemo(() => aggregateByProject(filtered), [filtered]);
  const tagAgg = useMemo(() => aggregateByTag(filtered), [filtered]);

  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;
  const lastPage = pageCount(filtered.length, PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [
    fromStr,
    toStr,
    showArchived,
    filterProjects,
    filterTags,
    filterProjectTags,
    segmentsVersion,
  ]);

  const [exporting, setExporting] = useState(false);

  const createDefaultProject =
    filterProjects.size === 1
      ? [...filterProjects][0]
      : (activeProjects[0]?.id ?? -1);
  const createDefaultDate = toStr
    ? fromLocalDateInput(toStr)
    : Math.floor(Date.now() / 1000);

  const onMutated = useCallback(() => {
    return refreshHistory();
  }, [refreshHistory]);

  return (
    <div className="layout">
      <HistorySidebar
        fromStr={fromStr}
        toStr={toStr}
        onFrom={setFromStr}
        onTo={setToStr}
        onPreset={(f, t) => {
          setFromStr(f);
          setToStr(t);
        }}
        showArchived={showArchived}
        setShowArchived={setShowArchived}
        totalMins={totalMins(filtered)}
        entries={filtered.length}
        projectAgg={projectAgg}
        tagAgg={tagAgg}
        chipProjects={chipProjects}
        filterProjects={filterProjects}
        setFilterProjects={setFilterProjects}
        filterTags={filterTags}
        setFilterTags={setFilterTags}
        availableTags={availableSegmentTags}
        filterProjectTags={filterProjectTags}
        setFilterProjectTags={setFilterProjectTags}
        availableProjectTags={availableProjectTags}
      />
      <div className="main">
        <div className="history">
          <div className="history-toolbar">
            <button
              type="button"
              className="btn-add"
              onClick={() => setEditingId("new")}
            >
              + Add entry
            </button>
            <span className="history-count">{filtered.length} entries</span>
            <button
              type="button"
              className="btn-export"
              disabled={exporting || filtered.length === 0}
              onClick={async () => {
                setExporting(true);
                try {
                  await exportSegments(filtered);
                } catch (err) {
                  console.error("export failed", err);
                } finally {
                  setExporting(false);
                }
              }}
            >
              {exporting ? "Exporting…" : "Export"}
            </button>
          </div>
          <div className="history-list">
            {filtered.length === 0 && editingId !== "new" && (
              <div className="empty-hint">
                {anyActive
                  ? "No entries match the selected filters."
                  : "No entries in this range."}
              </div>
            )}
            {editingId === "new" && (
              <EntryEditForm
                entry={null}
                defaultProjectId={createDefaultProject}
                defaultDate={createDefaultDate}
                projects={chipProjects}
                onMutated={onMutated}
                onCancel={() => setEditingId(null)}
              />
            )}
            {paginate(filtered, page, PAGE_SIZE).map((e) =>
              editingId === e.id ? (
                <EntryEditForm
                  key={e.id}
                  entry={e}
                  projects={chipProjects}
                  onMutated={onMutated}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <HistoryRow
                  key={e.id}
                  entry={e}
                  onEdit={() => setEditingId(e.id)}
                />
              ),
            )}
          </div>
          {filtered.length > PAGE_SIZE && (
            <div className="history-pager">
              <button
                type="button"
                className="btn-page"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>
              <span className="page-info">
                Page {page} of {lastPage}
              </span>
              <button
                type="button"
                className="btn-page"
                disabled={page >= lastPage}
                onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
