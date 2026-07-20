import { useStore } from "../lib/store.tsx";
import type { Project } from "../lib/types.ts";
import "./FilterBar.css";

function FilterChipGroup<T extends string | number>({
  label,
  items,
  selected,
  onToggle,
}: {
  label: string;
  items: { value: T; label?: string; color?: string; className?: string }[];
  selected: Set<T>;
  onToggle: (s: Set<T>) => void;
}) {
  return (
    <div className="filter-group">
      <span className="filter-label">{label}</span>
      {items.length === 0 ? (
        <span className="filter-label none">none yet</span>
      ) : (
        items.map((item) => {
          const on = selected.has(item.value);
          return (
            <button
              key={item.value}
              type="button"
              className={`chip-filter${on ? " active" : ""}${item.className ? ` ${item.className}` : ""}`}
              onClick={() => {
                const next = new Set(selected);
                if (on) next.delete(item.value);
                else next.add(item.value);
                onToggle(next);
              }}
            >
              {item.color && (
                <span className="dot" style={{ background: item.color }} />
              )}
              {item.label ?? item.value}
            </button>
          );
        })
      )}
    </div>
  );
}

export function FilterBar({
  projects,
  filterProjects,
  setFilterProjects,
  filterTags,
  setFilterTags,
  availableTags,
  filterProjectTags,
  setFilterProjectTags,
  availableProjectTags,
  onManageTags,
}: {
  projects?: Project[];
  filterProjects: Set<number>;
  setFilterProjects: (s: Set<number>) => void;
  filterTags: Set<string>;
  setFilterTags: (s: Set<string>) => void;
  availableTags: string[];
  filterProjectTags: Set<string>;
  setFilterProjectTags: (s: Set<string>) => void;
  availableProjectTags: string[];
  onManageTags?: () => void;
}) {
  const { activeProjects } = useStore();
  const projectItems = (projects ?? activeProjects).map((p) => ({
    value: p.id,
    label: p.name,
    color: p.color,
  }));
  const anyActive =
    filterProjects.size > 0 ||
    filterTags.size > 0 ||
    filterProjectTags.size > 0;

  return (
    <div className="filter-bar">
      <FilterChipGroup
        label="Project"
        items={projectItems}
        selected={filterProjects}
        onToggle={setFilterProjects}
      />
      <FilterChipGroup
        label="Segment tag"
        items={availableTags.map((t) => ({
          value: t,
          label: t,
          className: "pill pill--seg",
        }))}
        selected={filterTags}
        onToggle={setFilterTags}
      />
      <FilterChipGroup
        label="Project tag"
        items={availableProjectTags.map((t) => ({
          value: t,
          label: t,
          className: "pill pill--proj",
        }))}
        selected={filterProjectTags}
        onToggle={setFilterProjectTags}
      />
      {onManageTags && (
        <div className="filter-actions">
          <button
            type="button"
            className="filter-manage-tags"
            onClick={onManageTags}
          >
            ⚙ Manage tags
          </button>
          {anyActive && (
            <button
              type="button"
              className="filter-clear"
              onClick={() => {
                setFilterProjects(new Set());
                setFilterTags(new Set());
                setFilterProjectTags(new Set());
              }}
            >
              Clear filters ×
            </button>
          )}
        </div>
      )}
      {!onManageTags && anyActive && (
        <button
          type="button"
          className="filter-clear filter-clear--solo"
          onClick={() => {
            setFilterProjects(new Set());
            setFilterTags(new Set());
            setFilterProjectTags(new Set());
          }}
        >
          Clear filters ×
        </button>
      )}
    </div>
  );
}
