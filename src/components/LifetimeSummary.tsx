import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import type { ProjectTotal } from "../lib/types.ts";
import "./LifetimeSummary.css";

export function LifetimeSummary({
	totals,
	loading,
	error,
}: {
	totals: ProjectTotal[];
	loading: boolean;
	error: string | null;
}) {
	const { activeProjects, archivedProjects } = useStore();
	if (loading) return <div className="bars-muted">loading…</div>;
	const all = [...activeProjects, ...archivedProjects];
	const maxMins = Math.max(60, ...totals.map((t) => t.mins ?? 0));
	return (
		<div>
			{all.map((p) => {
				const mins = totals.find((t) => t.project_id === p.id)?.mins ?? 0;
				const pct = Math.min(100, (mins / maxMins) * 100);
				return (
					<div className="bar-row" key={p.id}>
						<span className="lbl">{p.name.slice(0, 4)}</span>
						<div className="bar-track">
							<div
								className="bar-fill"
								style={{ width: `${pct}%`, background: p.color }}
							/>
						</div>
						<span className="bar-mins">{minsToLabel(mins)}</span>
					</div>
				);
			})}
			{all.length === 0 && (
				<div className="bars-muted">{error ?? "no projects"}</div>
			)}
		</div>
	);
}
