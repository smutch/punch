import { useState } from "react";
import { useStore } from "../lib/store.tsx";
import type { SegmentRow } from "../lib/types.ts";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { EntryItem } from "./EntryItem.tsx";
import "./EntryList.css";

function matches(
	e: SegmentRow,
	filterProjects: Set<number>,
	filterTags: Set<string>,
): boolean {
	const projOk = filterProjects.size === 0 || filterProjects.has(e.project_id);
	const tagOk = filterTags.size === 0 || e.tags.some((t) => filterTags.has(t));
	return projOk && tagOk;
}

export function EntryList({
	filterProjects,
	filterTags,
}: {
	filterProjects: Set<number>;
	filterTags: Set<string>;
}) {
	const { todaySegments } = useStore();
	const [editingId, setEditingId] = useState<number | null>(null);

	if (todaySegments.length === 0) {
		return (
			<div className="empty-hint">
				No entries yet — punch in above to start your first one.
			</div>
		);
	}

	const visible = todaySegments.filter((e) =>
		matches(e, filterProjects, filterTags),
	);

	if (visible.length === 0) {
		return (
			<div className="empty-hint">No entries match the current filters.</div>
		);
	}

	return (
		<div>
			{visible.map((e) =>
				editingId === e.id ? (
					<EntryEditForm
						key={e.id}
						entry={e}
						onCancel={() => setEditingId(null)}
					/>
				) : (
					<EntryItem
						key={e.id}
						entry={e}
						onEdit={() => setEditingId(e.id)}
					/>
				),
			)}
		</div>
	);
}
