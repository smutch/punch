import { minsToLabel } from "../lib/time.ts";
import "./LogHeader.css";

export function LogHeader({
  totalMins,
  filtered,
}: {
  totalMins: number;
  filtered: boolean;
}) {
  return (
    <div className="log-header">
      <h2>Today’s log</h2>
      <span className="log-total">
        {minsToLabel(totalMins)} logged{filtered ? " (filtered)" : ""}
      </span>
    </div>
  );
}
