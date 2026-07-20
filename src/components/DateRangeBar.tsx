import { DAY, monthBounds, toLocalDateInput, weekBounds } from "../lib/time.ts";
import "./DateRangeBar.css";

export function DateRangeBar({
  fromStr,
  toStr,
  onFrom,
  onTo,
  onPreset,
}: {
  fromStr: string;
  toStr: string;
  onFrom: (s: string) => void;
  onTo: (s: string) => void;
  onPreset: (from: string, to: string) => void;
}) {
  return (
    <div className="date-range-bar">
      <label className="dr-field">
        From
        <input
          type="date"
          value={fromStr}
          onChange={(e) => onFrom(e.currentTarget.value)}
        />
      </label>
      <label className="dr-field">
        To
        <input
          type="date"
          value={toStr}
          onChange={(e) => onTo(e.currentTarget.value)}
        />
      </label>
      <div className="preset-group">
        <button
          type="button"
          onClick={() => {
            const today = toLocalDateInput(Math.floor(Date.now() / 1000));
            onPreset(today, today);
          }}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => {
            const now = new Date();
            const today = toLocalDateInput(Math.floor(now.getTime() / 1000));
            const wb = weekBounds(now);
            onPreset(toLocalDateInput(wb.start), today);
          }}
        >
          Week
        </button>
        <button
          type="button"
          onClick={() => {
            const mb = monthBounds(new Date());
            onPreset(
              toLocalDateInput(mb.start),
              toLocalDateInput(mb.end - DAY),
            );
          }}
        >
          Month
        </button>
        <button type="button" onClick={() => onPreset("", "")}>
          All
        </button>
      </div>
    </div>
  );
}
