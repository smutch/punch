import { useMemo, useState } from "react";
import { useStore } from "../lib/store.tsx";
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

	const { availableProjectTags, projectTagsById } = useMemo(() => {
		const all = [...activeProjects, ...archivedProjects];
		const tags = [...new Set(all.flatMap((p) => p.tags))].sort();
		const byId = new Map(all.map((p) => [p.id, p.tags]));
		return { availableProjectTags: tags, projectTagsById: byId };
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
				(filterProjectTags.size === 0 ||
					(projectTagsById.get(e.project_id) ?? [])
						.some((t) => filterProjectTags.has(t))),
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
