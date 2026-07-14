import { useEffect, useState, type CSSProperties } from "react";
import {
	createTask,
	deleteSegment,
	listTasksForProject,
	updateSegment,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { fromLocalHHMM, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow, Task } from "../lib/types.ts";
import "./EntryEditForm.css";

export function EntryEditForm({
	entry,
	onCancel,
}: {
	entry: SegmentRow;
	onCancel: () => void;
}) {
	const { activeProjects, refresh } = useStore();
	const [projectId, setProjectId] = useState(entry.project_id);
	const [tasks, setTasks] = useState<Task[]>([]);
	const [taskText, setTaskText] = useState(entry.task_name ?? "");
	const [start, setStart] = useState(toLocalHHMM(entry.start_timestamp));
	const [end, setEnd] = useState(toLocalHHMM(entry.end_timestamp));
	const [tags, setTags] = useState<string[]>(entry.tags);
	const [tagDraft, setTagDraft] = useState("");
	const [err, setErr] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			const t = await listTasksForProject(projectId);
			if (!cancelled) setTasks(t);
		})();
		return () => {
			cancelled = true;
		};
	}, [projectId]);

	function addTag(t: string) {
		const norm = t.trim();
		if (!norm) return;
		if (!tags.includes(norm)) setTags((prev) => [...prev, norm]);
		setTagDraft("");
	}

	async function save() {
		if (!start || !end) {
			setErr("Enter start and end times.");
			return;
		}
		const baselineDate = new Date(entry.start_timestamp * 1000);
		const startSec = fromLocalHHMM(start, baselineDate);
		const endSec = fromLocalHHMM(end, baselineDate);
		if (!(startSec > 0) || !(endSec > 0)) {
			setErr("Invalid time value.");
			return;
		}
		if (endSec < startSec) {
			setErr("End time must be after start time.");
			return;
		}
		setErr(null);
		const exact = tasks.find(
			(t) => t.name.toLowerCase() === taskText.trim().toLowerCase(),
		);
		let taskId: number | null = exact?.id ?? null;
		if (!taskId && taskText.trim()) {
			taskId = await createTask(projectId, taskText.trim());
		}
		await updateSegment(entry.id, {
			projectId,
			taskId,
			start: startSec,
			end: endSec,
			tags,
		});
		await refresh();
		onCancel();
	}

	return (
		<div
			className="stub stub-edit"
			style={{ "--proj-color": entry.project_color } as CSSProperties}
		>
			<div className="edit-row">
				<select
					value={projectId}
					onChange={(e) => setProjectId(Number(e.currentTarget.value))}
				>
					{activeProjects.map((p) => (
						<option key={p.id} value={p.id}>
							{p.name}
						</option>
					))}
				</select>
				<input
					className="task-input"
					type="text"
					list="edit-task-options"
					placeholder="What were you working on?"
					value={taskText}
					onChange={(e) => setTaskText(e.currentTarget.value)}
				/>
				<datalist id="edit-task-options">
					{tasks.map((t) => (
						<option key={t.id} value={t.name} />
					))}
				</datalist>
			</div>
			<div className="edit-row">
				<div className="edit-times">
					<input
						type="time"
						value={start}
						onChange={(e) => setStart(e.currentTarget.value)}
					/>
					<span>–</span>
					<input
						type="time"
						value={end}
						onChange={(e) => setEnd(e.currentTarget.value)}
					/>
				</div>
				<div className="edit-tag-row">
					{tags.map((t, i) => (
						<span className="tag" key={`${t}-${i}`}>
							{t}
							<button
								type="button"
								onClick={() =>
									setTags((prev) => prev.filter((_, idx) => idx !== i))
								}
							>
								×
							</button>
						</span>
					))}
					<input
						className="tag-input"
						type="text"
						placeholder="+ add tag, press Enter"
						value={tagDraft}
						onChange={(e) => setTagDraft(e.currentTarget.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								addTag(tagDraft);
							}
						}}
					/>
				</div>
			</div>
			<div className="edit-actions">
				<button
					type="button"
					className="btn-delete"
					onClick={async () => {
						await deleteSegment(entry.id);
						await refresh();
						onCancel();
					}}
				>
					Delete entry
				</button>
				{err && <span className="edit-error">{err}</span>}
				<div className="edit-actions-right">
					<button type="button" className="btn-cancel" onClick={onCancel}>
						Cancel
					</button>
					<button
						type="button"
						className="btn-save"
						onClick={() => void save()}
					>
						Save
					</button>
				</div>
			</div>
		</div>
	);
}
