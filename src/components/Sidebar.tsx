import { useState } from "react";
import { useStore } from "../lib/store.tsx";
import { ProjectList } from "./ProjectList.tsx";
import { TagManagerModal } from "./TagManagerModal.tsx";
import { WeekSummary } from "./WeekSummary.tsx";
import "./Sidebar.css";

const WEEK_MAX_MINS = 8 * 60;

export function Sidebar({
	selectedProjectId,
	onSelectProject,
}: {
	selectedProjectId: number | null;
	onSelectProject: (id: number) => void;
}) {
	const { weekTotals, lifetimeTotals, loading, error, activeProjects, archivedProjects } = useStore();
	const [managingTags, setManagingTags] = useState(false);
	const allProjects = [...activeProjects, ...archivedProjects];
	const lifetimeMax = Math.max(60, ...lifetimeTotals.map((t) => t.mins ?? 0));
	return (
		<div className="today-sidebar">
			<p className="ledger-title">Projects</p>
			<ProjectList
				selectedProjectId={selectedProjectId}
				onSelectProject={onSelectProject}
			/>
			<button
				type="button"
				className="manage-tags-btn"
				onClick={() => setManagingTags(true)}
			>
				⚙ Manage tags
			</button>
			<div className="week-summary">
				<p className="ledger-title">This week</p>
				<WeekSummary totals={weekTotals} projects={activeProjects} maxMins={WEEK_MAX_MINS} loading={loading} />
			</div>
			<div className="lifetime-summary">
				<p className="ledger-title">All time</p>
				<WeekSummary totals={lifetimeTotals} projects={allProjects} maxMins={lifetimeMax} loading={loading} error={error} />
			</div>
			{managingTags && (
				<TagManagerModal onClose={() => setManagingTags(false)} />
			)}
		</div>
	);
}
