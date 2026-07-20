import type { CSSProperties } from "react";
import { minsToLabel, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import "./EntryItem.css";

export function EntryItem({
  entry,
  onEdit,
}: {
  entry: SegmentRow;
  onEdit: () => void;
}) {
  return (
    <div
      className="stub"
      style={{ "--proj-color": entry.project_color } as CSSProperties}
      onClick={onEdit}
    >
      <div className="stub-notch" />
      <div className="stub-main">
        <div className="stub-task">{entry.task_name || "(no task noted)"}</div>
        <div className="stub-proj">{entry.project_name}</div>
        {entry.tags.length > 0 && (
          <div className="stub-tags">
            {entry.tags.map((t) => (
              <span className="pill pill--seg" key={t}>
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="stub-time">
        {toLocalHHMM(entry.start_timestamp)}–{toLocalHHMM(entry.end_timestamp)}
      </div>
      <div className="stub-dur">
        {minsToLabel((entry.end_timestamp - entry.start_timestamp) / 60)}
      </div>
    </div>
  );
}
