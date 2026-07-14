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
	const { todaySegments, allTags, openSegment } = useStore();
	const [filterProjects, setFilterProjects] = useState<Set<number>>(new Set());
	const [filterTags, setFilterTags] = useState<Set<string>>(new Set());

	const filtered = useMemo(
		() =>
			todaySegments.filter(
				(e) =>
					(filterProjects.size === 0 || filterProjects.has(e.project_id)) &&
					(filterTags.size === 0 || e.tags.some((t) => filterTags.has(t))),
			),
		[todaySegments, filterProjects, filterTags],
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
				filtered={filterProjects.size > 0 || filterTags.size > 0}
			/>
			<FilterBar
				filterProjects={filterProjects}
				setFilterProjects={setFilterProjects}
				filterTags={filterTags}
				setFilterTags={setFilterTags}
				availableTags={allTags}
			/>
			<EntryList filterProjects={filterProjects} filterTags={filterTags} />
		</div>
	);
}
