import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import "./Header.css";

export function Header({
  remindersEnabled,
  onToggleReminders,
}: {
  remindersEnabled: boolean;
  onToggleReminders: () => void;
}) {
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
      <div className="header-right">
        <div className="date-block">
          <strong>{label}</strong>
          week total <span>{minsToLabel(totalMins)}</span>
        </div>
        <button
          type="button"
          className={"reminder-toggle" + (remindersEnabled ? " on" : "")}
          aria-pressed={remindersEnabled}
          aria-label={
            remindersEnabled
              ? "Disable punch reminders"
              : "Enable punch reminders"
          }
          title={
            remindersEnabled
              ? "Disable punch reminders"
              : "Enable punch reminders"
          }
          onClick={onToggleReminders}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 2a1.5 1.5 0 0 0-1.5 1.5v.7C7.79 4.86 6 7.27 6 10v4l-1.6 2.2A1 1 0 0 0 5.2 18h13.6a1 1 0 0 0 .8-1.8L18 14v-4c0-2.73-1.79-5.14-4.5-5.8v-.7A1.5 1.5 0 0 0 12 2Zm0 20a2.5 2.5 0 0 0 2.45-2H9.55A2.5 2.5 0 0 0 12 22Z"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
