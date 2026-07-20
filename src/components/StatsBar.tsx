import { minsToLabel } from "../lib/time.ts";
import "./StatsBar.css";

export function StatsBar({
  totalMins,
  entries,
  projectAgg,
  tagAgg,
}: {
  totalMins: number;
  entries: number;
  projectAgg: Array<{
    projectId: number;
    projectName: string;
    color: string;
    mins: number;
  }>;
  tagAgg: Array<{ tag: string; mins: number }>;
}) {
  const max = projectAgg.length ? projectAgg[0].mins : 0;
  return (
    <div className="stats-bar">
      <div className="stats-head">
        <span>
          Total <strong>{minsToLabel(totalMins)}</strong>
        </span>
        <span>
          Entries <strong>{entries}</strong>
        </span>
      </div>
      <div className="stats-bars">
        {projectAgg.map((p) => {
          const pct = max > 0 ? Math.min(100, (p.mins / max) * 100) : 0;
          return (
            <div className="bar-row" key={p.projectId}>
              <span className="lbl">{p.projectName.slice(0, 4)}</span>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{ width: `${pct}%`, background: p.color }}
                />
              </div>
              <span className="bar-mins">{minsToLabel(p.mins)}</span>
            </div>
          );
        })}
      </div>
      <div className="stats-tags">
        {tagAgg.slice(0, 8).map((t) => (
          <span className="stat-tag" key={t.tag}>
            <span className="pill pill--seg">{t.tag}</span>
            <span className="stat-tag-mins">{minsToLabel(t.mins)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
