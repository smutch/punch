import "./ViewTabs.css";

export function ViewTabs({
  view,
  onView,
}: {
  view: "today" | "history";
  onView: (v: "today" | "history") => void;
}) {
  return (
    <div className="view-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={view === "today"}
        className={view === "today" ? "active" : ""}
        onClick={() => onView("today")}
      >
        Today
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "history"}
        className={view === "history" ? "active" : ""}
        onClick={() => onView("history")}
      >
        History
      </button>
    </div>
  );
}
