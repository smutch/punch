import { minsToLabel } from "../lib/time.ts";
import type { Project, ProjectTotal } from "../lib/types.ts";
import "./WeekSummary.css";

export function WeekSummary({
  totals,
  projects,
  maxMins,
  loading,
  error = null,
}: {
  totals: ProjectTotal[];
  projects: Project[];
  maxMins: number;
  loading: boolean;
  error?: string | null;
}) {
  if (loading) return <div className="bars-muted">loading…</div>;
  return (
    <div>
      {projects.map((p) => {
        const mins = totals.find((t) => t.project_id === p.id)?.mins ?? 0;
        const pct = Math.min(100, (mins / maxMins) * 100);
        return mins > 0 ? (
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
        ) : null;
      })}
      {projects.length === 0 && (
        <div className="bars-muted">{error ?? "no projects"}</div>
      )}
    </div>
  );
}
