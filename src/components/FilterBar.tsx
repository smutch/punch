import { useStore } from "../lib/store.tsx";
import "./FilterBar.css";

export function FilterBar({
	filterProjects,
	setFilterProjects,
	filterTags,
	setFilterTags,
	availableTags,
	filterProjectTags,
	setFilterProjectTags,
	availableProjectTags,
}: {
	filterProjects: Set<number>;
	setFilterProjects: (s: Set<number>) => void;
	filterTags: Set<string>;
	setFilterTags: (s: Set<string>) => void;
	availableTags: string[];
	filterProjectTags: Set<string>;
	setFilterProjectTags: (s: Set<string>) => void;
	availableProjectTags: string[];
}) {
	const { activeProjects } = useStore();
	const anyActive =
		filterProjects.size > 0 ||
		filterTags.size > 0 ||
		filterProjectTags.size > 0;

	return (
		<div className="filter-bar">
			<div className="filter-group">
				<span className="filter-label">Project</span>
				{activeProjects.map((p) => {
					const on = filterProjects.has(p.id);
					return (
						<button
							key={p.id}
							type="button"
							className={`chip-filter${on ? " active" : ""}`}
							onClick={() => {
								const next = new Set(filterProjects);
								if (on) next.delete(p.id);
								else next.add(p.id);
								setFilterProjects(next);
							}}
						>
							<span className="dot" style={{ background: p.color }} />
							{p.name}
						</button>
					);
				})}
			</div>
			<div className="filter-group">
				<span className="filter-label">Segment tag</span>
				{availableTags.length === 0 ? (
					<span className="filter-label none">none yet</span>
				) : (
					availableTags.map((t) => {
						const on = filterTags.has(t);
						return (
							<button
								key={t}
								type="button"
								className={`chip-filter${on ? " active" : ""}`}
								onClick={() => {
									const next = new Set(filterTags);
									if (on) next.delete(t);
									else next.add(t);
									setFilterTags(next);
								}}
							>
								#{t}
							</button>
						);
					})
				)}
			</div>
			<div className="filter-group">
				<span className="filter-label">Project tag</span>
				{availableProjectTags.length === 0 ? (
					<span className="filter-label none">none yet</span>
				) : (
					availableProjectTags.map((t) => {
						const on = filterProjectTags.has(t);
						return (
							<button
								key={t}
								type="button"
								className={`chip-filter${on ? " active" : ""}`}
								onClick={() => {
									const next = new Set(filterProjectTags);
									if (on) next.delete(t);
									else next.add(t);
									setFilterProjectTags(next);
								}}
							>
								#{t}
							</button>
						);
					})
				)}
			</div>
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
	);
}
