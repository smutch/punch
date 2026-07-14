import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
	createTask,
	listSegmentTagsForActiveProjects,
	listTasksForProject,
	punchIn,
	punchOut,
	setSegmentTags,
	updateRunningSegment,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { fmtDuration } from "../lib/time.ts";
import type { Task } from "../lib/types.ts";
import "./ActiveCard.css";

export function ActiveCard({
	draftProjectId,
	setDraftProjectId,
}: {
	draftProjectId: number | null;
	setDraftProjectId: (id: number | null) => void;
}) {
	const { activeProjects, openSegment, refresh } = useStore();
	const running = openSegment != null;

	const [taskText, setTaskText] = useState("");
	const [tasks, setTasks] = useState<Task[]>([]);
	const [tags, setTags] = useState<string[]>([]);
	const [tagDraft, setTagDraft] = useState("");
	const [availableTags, setAvailableTags] = useState<string[]>([]);
	const [tagOpen, setTagOpen] = useState(false);
	const [tagHighlight, setTagHighlight] = useState(-1);
	const [elapsed, setElapsed] = useState(0);
	const [taskOpen, setTaskOpen] = useState(false);
	const [taskHighlight, setTaskHighlight] = useState(-1);

	const projectId = running ? openSegment!.project_id : draftProjectId;
	const color =
		activeProjects.find((p) => p.id === projectId)?.color ?? "var(--brass)";

	useEffect(() => {
		if (openSegment) {
			setTaskText(openSegment.task_name ?? "");
			setTags(openSegment.tags);
		}
	}, [openSegment?.id]);

	useEffect(() => {
		if (!projectId) {
			setTasks([]);
			return;
		}
		let cancelled = false;
		void (async () => {
			const t = await listTasksForProject(projectId);
			if (!cancelled) setTasks(t);
		})();
		return () => {
			cancelled = true;
		};
	}, [projectId]);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			const t = await listSegmentTagsForActiveProjects();
			if (!cancelled) setAvailableTags(t);
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!openSegment) {
			setElapsed(0);
			return;
		}
		const tick = () =>
			setElapsed(Math.floor(Date.now() / 1000 - openSegment.start_timestamp));
		tick();
		const id = setInterval(tick, 1000);
		return () => clearInterval(id);
	}, [openSegment]);

	const matchingTaskId = useMemo(() => {
		const exact = tasks.find(
			(t) => t.name.toLowerCase() === taskText.trim().toLowerCase(),
		);
		return exact?.id ?? null;
	}, [tasks, taskText]);

	const filteredTasks = useMemo(() => {
		const q = taskText.trim().toLowerCase();
		if (!q) return tasks;
		return tasks.filter((t) => t.name.toLowerCase().includes(q));
	}, [tasks, taskText]);

	useEffect(() => {
		setTaskHighlight(-1);
	}, [taskText, tasks]);

	const filteredTags = useMemo(() => {
		const q = tagDraft.trim().toLowerCase();
		const unused = availableTags.filter((t) => !tags.includes(t));
		if (!q) return unused;
		return unused.filter((t) => t.toLowerCase().includes(q));
	}, [availableTags, tags, tagDraft]);

	useEffect(() => {
		setTagHighlight(-1);
	}, [tagDraft, availableTags, tags]);

	async function changeProject(id: number) {
		if (running && openSegment) {
			await updateRunningSegment(openSegment.id, id, null);
			setTaskText("");
			await refresh();
		} else {
			setDraftProjectId(id);
		}
	}

	async function commitTags(next: string[]) {
		setTags(next);
		if (openSegment) {
			await setSegmentTags(openSegment.id, next);
			await refresh();
		}
	}

	function addTagByName(name: string) {
		const norm = name.trim().toLowerCase();
		if (!norm) {
			setTagDraft("");
			setTagOpen(false);
			return;
		}
		if (tags.includes(norm)) {
			setTagDraft("");
			setTagOpen(false);
			return;
		}
		const next = [...tags, norm];
		setTagDraft("");
		setTagOpen(false);
		void commitTags(next);
	}

	function removeTag(i: number) {
		const next = tags.filter((_, idx) => idx !== i);
		void commitTags(next);
	}

	async function commitTask() {
		if (!running || !openSegment || projectId == null) return;
		let taskId = matchingTaskId;
		if (!taskId && taskText.trim()) {
			taskId = await createTask(projectId, taskText.trim());
		}
		if (taskId != null || taskText.trim() === "") {
			await updateRunningSegment(openSegment.id, projectId, taskId);
			await refresh();
		}
	}

	async function commitTaskId(taskId: number | null) {
		if (!running || !openSegment || projectId == null) return;
		await updateRunningSegment(openSegment.id, projectId, taskId);
		await refresh();
	}

	function selectTask(task: Task) {
		setTaskText(task.name);
		setTaskOpen(false);
		void commitTaskId(task.id);
	}

	async function onPunch() {
		if (running && openSegment) {
			await punchOut(openSegment.id);
			setTaskText("");
			setTags([]);
			await refresh();
			return;
		}
		if (!draftProjectId) return;
		let resolvedTaskId = matchingTaskId;
		if (!resolvedTaskId && taskText.trim()) {
			resolvedTaskId = await createTask(draftProjectId, taskText.trim());
		}
		const segId = await punchIn(draftProjectId, resolvedTaskId ?? null);
		if (tags.length) {
			await setSegmentTags(segId, tags);
		}
		await refresh();
	}

	return (
		<div
			className="active-card"
			style={{ "--active-color": color } as CSSProperties}
		>
			<div className="row-top">
				<select
					value={projectId ?? ""}
					onChange={(e) => void changeProject(Number(e.currentTarget.value))}
				>
					<option value="" disabled>
						Select project…
					</option>
					{activeProjects.map((p) => (
						<option key={p.id} value={p.id}>
							{p.name}
						</option>
					))}
				</select>
				<div className="task-input-wrap">
					<input
						className="task-input"
						type="text"
						placeholder="What are you working on? (optional)"
						value={taskText}
						onChange={(e) => {
							setTaskText(e.currentTarget.value);
							setTaskOpen(true);
						}}
						onFocus={() => setTaskOpen(true)}
						onBlur={() => {
							setTaskOpen(false);
							void commitTask();
						}}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								if (
									taskOpen &&
									taskHighlight >= 0 &&
									filteredTasks[taskHighlight]
								) {
									selectTask(filteredTasks[taskHighlight]);
								} else {
									setTaskOpen(false);
									void commitTask();
								}
							} else if (e.key === "ArrowDown") {
								e.preventDefault();
								if (!taskOpen) setTaskOpen(true);
								setTaskHighlight((h) =>
									Math.min(h + 1, filteredTasks.length - 1),
								);
							} else if (e.key === "ArrowUp") {
								e.preventDefault();
								setTaskHighlight((h) => Math.max(h - 1, -1));
							} else if (e.key === "Escape") {
								setTaskOpen(false);
							}
						}}
					/>
					{taskOpen && filteredTasks.length > 0 && (
						<ul className="task-dropdown">
							{filteredTasks.map((t, i) => (
								<li
									key={t.id}
									className={taskHighlight === i ? "highlighted" : ""}
									onMouseDown={(e) => e.preventDefault()}
									onClick={() => selectTask(t)}
								>
									{t.name}
								</li>
							))}
						</ul>
					)}
				</div>
			</div>

			<div className="tag-row">
				{tags.map((t, i) => (
					<span className="tag" key={`${t}-${i}`}>
						{t}
						<button type="button" onClick={() => removeTag(i)}>
							×
						</button>
					</span>
				))}
				<div className="tag-input-wrap">
					<input
						className="tag-input"
						type="text"
						placeholder="+ add tag, press Enter"
						value={tagDraft}
						onChange={(e) => {
							setTagDraft(e.currentTarget.value);
							setTagOpen(true);
						}}
						onFocus={() => setTagOpen(true)}
						onBlur={() => setTagOpen(false)}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								if (
									tagOpen &&
									tagHighlight >= 0 &&
									filteredTags[tagHighlight]
								) {
									addTagByName(filteredTags[tagHighlight]);
								} else {
									addTagByName(tagDraft);
								}
							} else if (e.key === "ArrowDown") {
								e.preventDefault();
								if (!tagOpen) setTagOpen(true);
								setTagHighlight((h) =>
									Math.min(h + 1, filteredTags.length - 1),
								);
							} else if (e.key === "ArrowUp") {
								e.preventDefault();
								setTagHighlight((h) => Math.max(h - 1, -1));
							} else if (e.key === "Escape") {
								setTagOpen(false);
							}
						}}
					/>
					{tagOpen && filteredTags.length > 0 && (
						<ul className="tag-dropdown">
							{filteredTags.map((t, i) => (
								<li
									key={t}
									className={tagHighlight === i ? "highlighted" : ""}
									onMouseDown={(e) => e.preventDefault()}
									onClick={() => addTagByName(t)}
								>
									{t}
								</li>
							))}
						</ul>
					)}
				</div>
			</div>

			<div className="timer-zone">
				<div>
					<div className="timer-readout">
						{running ? fmtDuration(elapsed) : "00:00:00"}
					</div>
					<div className="timer-sub">
						{running
							? `running · ${activeProjects.find((p) => p.id === projectId)?.name ?? ""}`
							: "not running"}
					</div>
				</div>
				<button
					type="button"
					className={`punch-btn${running ? " running" : ""}`}
					onClick={() => void onPunch()}
					disabled={!running && draftProjectId == null}
				>
					<span className="glyph" />
				</button>
			</div>
		</div>
	);
}
