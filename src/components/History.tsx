import { useCallback, useEffect, useMemo, useState } from "react";
import { getSegmentsByRange } from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import {
	aggregateByProject,
	aggregateByTag,
	fromLocalDateInput,
	toLocalDateInput,
	weekBounds,
} from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import { DateRangeBar } from "./DateRangeBar.tsx";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { HistoryRow } from "./HistoryRow.tsx";
import { StatsBar } from "./StatsBar.tsx";
import "./History.css";

const DAY = 86400;

export function History({ view }: { view: "today" | "history" }) {
	const { activeProjects, archivedProjects } = useStore();
	const [fromStr, setFromStr] = useState(() =>
		toLocalDateInput(weekBounds(new Date()).start),
	);
	const [toStr, setToStr] = useState(() =>
		toLocalDateInput(Math.floor(Date.now() / 1000)),
	);
	const [rangeSegments, setRangeSegments] = useState<SegmentRow[]>([]);
	const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
	const [filterTags, setFilterTags] = useState<Set<string>>(new Set());
	const [filterProjectTags, setFilterProjectTags] = useState<Set<string>>(
		new Set(),
	);
	const [showArchived, setShowArchived] = useState(false);
	const [editingId, setEditingId] = useState<number | "new" | null>(null);

	const refreshHistory = useCallback(async () => {
		if (view !== "history") return;
		const start = fromStr ? fromLocalDateInput(fromStr) : 0;
		const end = toStr ? fromLocalDateInput(toStr) + DAY : null;
		const rows = await getSegmentsByRange(start, end);
		setRangeSegments(rows);
	}, [view, fromStr, toStr]);

	useEffect(() => {
		void refreshHistory();
	}, [refreshHistory]);

	const chipProjects = useMemo(
		() =>
			showArchived
				? [...activeProjects, ...archivedProjects]
				: activeProjects,
		[showArchived, activeProjects, archivedProjects],
	);

	const projectTagsById = useMemo(() => {
		const m = new Map<number, string[]>();
		for (const p of chipProjects) m.set(p.id, p.tags);
		return m;
	}, [chipProjects]);

	const availableProjectTags = useMemo(
		() => [...new Set(chipProjects.flatMap((p) => p.tags))].sort(),
		[chipProjects],
	);

	const availableSegmentTags = useMemo(() => {
		const s = new Set<string>();
		for (const e of rangeSegments) for (const t of e.tags) s.add(t);
		return [...s].sort();
	}, [rangeSegments]);

	const filtered = useMemo(() => {
		const archivedIds = new Set(archivedProjects.map((p) => p.id));
		return rangeSegments.filter(
			(e) =>
				(filterProjects.size === 0 || filterProjects.has(e.project_id)) &&
				(filterTags.size === 0 || e.tags.some((t) => filterTags.has(t))) &&
				(filterProjectTags.size === 0 ||
					(projectTagsById.get(e.project_id) ?? []).some((t) =>
						filterProjectTags.has(t),
					)) &&
				(showArchived || !archivedIds.has(e.project_id)),
		);
	}, [
		rangeSegments,
		filterProjects,
		filterTags,
		filterProjectTags,
		projectTagsById,
		showArchived,
		archivedProjects,
	]);

	const totalMins = filtered.reduce(
		(a, e) => a + (e.end_timestamp - e.start_timestamp) / 60,
		0,
	);
	const projectAgg = useMemo(() => aggregateByProject(filtered), [filtered]);
	const tagAgg = useMemo(() => aggregateByTag(filtered), [filtered]);

	const createDefaultProject =
		filterProjects.size === 1
			? [...filterProjects][0]
			: (activeProjects[0]?.id ?? -1);
	const createDefaultDate = fromStr
		? fromLocalDateInput(fromStr)
		: Math.floor(Date.now() / 1000);

	const onMutated = useCallback(() => {
		void refreshHistory();
	}, [refreshHistory]);

	return (
		<div className="history">
			<DateRangeBar
				fromStr={fromStr}
				toStr={toStr}
				onFrom={setFromStr}
				onTo={setToStr}
				onPreset={(f, t) => {
					setFromStr(f);
					setToStr(t);
				}}
			/>
			<StatsBar
				totalMins={totalMins}
				entries={filtered.length}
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
				availableTags={availableSegmentTags}
				filterProjectTags={filterProjectTags}
				setFilterProjectTags={setFilterProjectTags}
				availableProjectTags={availableProjectTags}
			/>
			<div className="history-toolbar">
				<button
					type="button"
					className="btn-add"
					onClick={() => setEditingId("new")}
				>
					+ Add entry
				</button>
				<span className="history-count">{filtered.length} entries</span>
			</div>
			<div className="history-list">
				{filterProjects.size === 0 &&
					filterTags.size === 0 &&
					filterProjectTags.size === 0 &&
					filtered.length === 0 &&
					editingId !== "new" && (
						<div className="empty-hint">No entries in this range.</div>
					)}
				{filtered.map((e) =>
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
			</div>
		</div>
	);
}
