import { useStore } from "../lib/store.tsx";
import { LifetimeSummary } from "./LifetimeSummary.tsx";
import { ProjectList } from "./ProjectList.tsx";
import { WeekSummary } from "./WeekSummary.tsx";
import "./Sidebar.css";

export function Sidebar({
	selectedProjectId,
	onSelectProject,
}: {
	selectedProjectId: number | null;
	onSelectProject: (id: number) => void;
}) {
	const { weekTotals, lifetimeTotals, loading, error } = useStore();
	return (
		<div>
			<p className="ledger-title">Projects</p>
			<ProjectList
				selectedProjectId={selectedProjectId}
				onSelectProject={onSelectProject}
			/>
			<div className="week-summary">
				<p className="ledger-title">This week</p>
				<WeekSummary totals={weekTotals} loading={loading} />
			</div>
			<div className="lifetime-summary">
				<p className="ledger-title">All time</p>
				<LifetimeSummary totals={lifetimeTotals} loading={loading} error={error} />
			</div>
		</div>
	);
}
