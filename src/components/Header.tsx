import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import "./Header.css";

export function Header() {
  const { weekTotals } = useStore();
  const totalMins = weekTotals.reduce((a, t) => a + t.mins, 0);
  const today = new Date();
  const label = today.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
  return (
    <header>
      <div className="brand">
        <div className="brand-mark" />
        <div>
          <h1>Punch</h1>
          <span>Time &amp; project ledger</span>
        </div>
      </div>
      <div className="date-block">
        <strong>{label}</strong>
        week total <span>{minsToLabel(totalMins)}</span>
      </div>
    </header>
  );
}
