import { useState, type FormEvent } from "react";
import { archiveProject, createProject } from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import type { Project, ProjectTotal } from "../lib/types.ts";
import "./ProjectList.css";

const SWATCHES = [
	"#6FA97C", "#4C8A82", "#C79A44", "#BD5240",
	"#8A9490", "#7C8AC4", "#C47CB0", "#B5915A",
];

function minsFor(totals: ProjectTotal[], projectId: number): number {
	return totals.find((t) => t.project_id === projectId)?.mins ?? 0;
}

export function ProjectList({
	selectedProjectId,
	onSelectProject,
}: {
	selectedProjectId: number | null;
	onSelectProject: (id: number) => void;
}) {
	const { activeProjects, archivedProjects, todayTotals, refresh } = useStore();
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const [color, setColor] = useState(SWATCHES[0]);

	async function submit(e: FormEvent) {
		e.preventDefault();
		if (!name.trim()) return;
		const id = await createProject(name, color);
		setName("");
		setColor(SWATCHES[0]);
		setAdding(false);
		await refresh();
		onSelectProject(id);
	}

	async function toggleArchive(p: Project) {
		await archiveProject(p.id, p.archived_at == null);
		await refresh();
	}

	function item(p: Project) {
		const isActive = p.id === selectedProjectId;
		return (
			<li
				key={p.id}
				className={`project-item${isActive ? " active" : ""}`}
				onClick={() => onSelectProject(p.id)}
			>
				<div className="project-item-row1">
					<span className="dot" style={{ background: p.color }} />
					<span className="name">{p.name}</span>
					<span className="hrs">{minsToLabel(minsFor(todayTotals, p.id))}</span>
					<button
						className="archive-toggle"
						type="button"
						title={p.archived_at == null ? "Archive project" : "Restore project"}
						onClick={(e) => {
							e.stopPropagation();
							void toggleArchive(p);
						}}
					>
						{p.archived_at == null ? "×" : "↺"}
					</button>
				</div>
				{p.tags.length > 0 && (
					<div className="project-tags">
						{p.tags.map((tag) => (
							<span className="tag" key={`${p.id}-${tag}`}>
								#{tag}
							</span>
						))}
					</div>
				)}
			</li>
		);
	}

	return (
		<>
			<ul className="project-list">
				{activeProjects.map(item)}
				{archivedProjects.length > 0 && (
					<li className="archive-fold">Archived</li>
				)}
				{archivedProjects.map(item)}
			</ul>
			{adding ? (
				<form className="add-project-form" onSubmit={submit}>
					<input
						autoFocus
						type="text"
						placeholder="Project name"
						value={name}
						onChange={(e) => setName(e.currentTarget.value)}
					/>
					<div className="swatches">
						{SWATCHES.map((s) => (
							<button
								key={s}
								type="button"
								className={`swatch${s === color ? " selected" : ""}`}
								style={{ background: s }}
								onClick={() => setColor(s)}
								aria-label={`color ${s}`}
							/>
						))}
					</div>
					<div className="add-actions">
						<button type="submit" className="btn-save">Add</button>
						<button
							type="button"
							className="btn-cancel"
							onClick={() => setAdding(false)}
						>
							Cancel
						</button>
					</div>
				</form>
			) : (
				<button
					type="button"
					className="add-project"
					onClick={() => setAdding(true)}
				>
					+ New project
				</button>
			)}
		</>
	);
}
