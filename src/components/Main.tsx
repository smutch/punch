import { useMemo, useState } from "react";
import { useStore } from "../lib/store.tsx";
import { matchProjectTags } from "../lib/project-filter.ts";
import { ActiveCard } from "./ActiveCard.tsx";
import { EntryList } from "./EntryList.tsx";
import { FilterBar } from "./FilterBar.tsx";
import { LogHeader } from "./LogHeader.tsx";
import "./Main.css";

export function Main({
	draftProjectId,
	setDraftProjectId,
}: {
	draftProjectId: number | null;
	setDraftProjectId: (id: number | null) => void;
}) {
	const {
		activeProjects,
		archivedProjects,
		todaySegments,
		openSegment,
	} = useStore();
	const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
	const [filterTags, setFilterTags] = useState<Set<string>>(new Set());
	const [filterProjectTags, setFilterProjectTags] = useState<Set<string>>(
		new Set(),
	);

	const availableProjectTags = useMemo(() => {
		const all = [...activeProjects, ...archivedProjects];
		const set = new Set<string>();
		for (const p of all) for (const t of p.tags) set.add(t);
		return [...set].sort();
	}, [activeProjects, archivedProjects]);

	const projectTagsById = useMemo(() => {
		const map = new Map<number, string[]>();
		for (const p of [...activeProjects, ...archivedProjects]) {
			map.set(p.id, p.tags);
		}
		return map;
	}, [activeProjects, archivedProjects]);

	const availableSegmentTags = useMemo(() => {
		const set = new Set<string>();
		for (const e of todaySegments) for (const t of e.tags) set.add(t);
		return [...set].sort();
	}, [todaySegments]);

	const filtered = useMemo(
		() =>
			todaySegments.filter((e) =>
				(filterProjects.size === 0 || filterProjects.has(e.project_id)) &&
				(filterTags.size === 0 || e.tags.some((t) => filterTags.has(t))) &&
				matchProjectTags(e.project_id, filterProjectTags, projectTagsById),
			),
		[
			todaySegments,
			filterProjects,
			filterTags,
			filterProjectTags,
			projectTagsById,
		],
	);

	const totalMins = filtered.reduce(
		(a, e) => a + (e.end_timestamp - e.start_timestamp) / 60,
		0,
	);

	return (
		<div>
			<ActiveCard
				draftProjectId={openSegment ? openSegment.project_id : draftProjectId}
				setDraftProjectId={setDraftProjectId}
			/>
			<LogHeader
				totalMins={totalMins}
				filtered={
					filterProjects.size > 0 ||
					filterTags.size > 0 ||
					filterProjectTags.size > 0
				}
			/>
			<FilterBar
				filterProjects={filterProjects}
				setFilterProjects={setFilterProjects}
				filterTags={filterTags}
				setFilterTags={setFilterTags}
				availableTags={availableSegmentTags}
				filterProjectTags={filterProjectTags}
				setFilterProjectTags={setFilterProjectTags}
				availableProjectTags={availableProjectTags}
			/>
			<EntryList segments={filtered} />
		</div>
	);
}
