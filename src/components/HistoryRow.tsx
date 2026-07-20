import type { CSSProperties } from "react";
import { minsToLabel, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import "./HistoryRow.css";

const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function HistoryRow({
  entry,
  onEdit,
}: {
  entry: SegmentRow;
  onEdit: () => void;
}) {
  const d = new Date(entry.start_timestamp * 1000);
  const dateStr = `${MON[d.getMonth()]} ${d.getDate()}`;
  const shown = entry.tags.slice(0, 3);
  const extra = entry.tags.length - shown.length;
  return (
    <div
      className="hrow"
      style={{ "--proj-color": entry.project_color } as CSSProperties}
      onClick={onEdit}
    >
      <span className="hrow-date">{dateStr}</span>
      <span className="hrow-time">
        {toLocalHHMM(entry.start_timestamp)}–{toLocalHHMM(entry.end_timestamp)}
      </span>
      <span className="hrow-pt">
        {entry.project_name}
        {entry.task_name ? ` · ${entry.task_name}` : ""}
      </span>
      <span className="hrow-tags">
        {shown.map((t, i) => (
          <span className="pill pill--seg" key={`${t}-${i}`}>
            {t}
          </span>
        ))}
        {extra > 0 && (
          <span
            className="pill pill--seg tag-more"
            title={entry.tags.join(", ")}
          >
            +{extra}
          </span>
        )}
      </span>
      <span className="hrow-dur">
        {minsToLabel((entry.end_timestamp - entry.start_timestamp) / 60)}
      </span>
    </div>
  );
}
