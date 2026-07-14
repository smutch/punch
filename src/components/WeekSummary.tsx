import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import type { ProjectTotal } from "../lib/types.ts";
import "./WeekSummary.css";

const WEEK_MAX_MINS = 8 * 60;

export function WeekSummary({
	totals,
	loading,
}: {
	totals: ProjectTotal[];
	loading: boolean;
}) {
	const { activeProjects } = useStore();
	if (loading) return <div className="bars-muted">loading…</div>;
	return (
		<div>
			{activeProjects.map((p) => {
				const mins = totals.find((t) => t.project_id === p.id)?.mins ?? 0;
				const pct = Math.min(100, (mins / WEEK_MAX_MINS) * 100);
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
			{activeProjects.length === 0 && <div className="bars-muted">no projects</div>}
		</div>
	);
}
