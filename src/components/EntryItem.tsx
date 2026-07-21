import type { CSSProperties } from "react";
import { minsToLabel, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow } from "../lib/types.ts";
import "./EntryItem.css";

export function EntryItem({
  entry,
  onEdit,
  running,
  onRepeat,
}: {
  entry: SegmentRow;
  onEdit: () => void;
  running: boolean;
  onRepeat: (entry: SegmentRow) => void;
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
      <button
        type="button"
        className="stub-repeat"
        title="Repeat this entry"
        aria-label="Repeat this entry"
        disabled={running}
        onClick={(e) => {
          e.stopPropagation();
          onRepeat(entry);
        }}
      >
        ↻
      </button>
      <div className="stub-time">
        {toLocalHHMM(entry.start_timestamp)}–{toLocalHHMM(entry.end_timestamp)}
      </div>
      <div className="stub-dur">
        {minsToLabel((entry.end_timestamp - entry.start_timestamp) / 60)}
      </div>
    </div>
  );
}
