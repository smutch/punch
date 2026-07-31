import { type CSSProperties, useEffect, useState } from "react";
import {
  createSegment,
  deleteSegment,
  listSegmentTagsForActiveProjects,
  listTasksForProject,
  resolveOrCreateTask,
  updateSegment,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import {
  fromLocalDateInput,
  fromLocalHHMM,
  toLocalDateInput,
  toLocalHHMM,
} from "../lib/time.ts";
import type { Project, SegmentRow, Task } from "../lib/types.ts";
import { TagCombobox } from "./TagCombobox.tsx";
import { TaskInput } from "./TaskInput.tsx";
import "./EntryEditForm.css";

export function EntryEditForm({
  entry,
  defaultProjectId,
  defaultDate,
  projects,
  onMutated,
  onCancel,
}: {
  entry: SegmentRow | null;
  defaultProjectId?: number;
  defaultDate?: number;
  projects?: Project[];
  onMutated?: () => void;
  onCancel: () => void;
}) {
  const { activeProjects, refresh } = useStore();
  const [projectId, setProjectId] = useState<number>(
    entry?.project_id ??
      defaultProjectId ??
      (projects ?? activeProjects)[0]?.id ??
      -1,
  );
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskText, setTaskText] = useState(entry?.task_name ?? "");
  const [dateStr, setDateStr] = useState(
    toLocalDateInput(
      entry
        ? entry.start_timestamp
        : (defaultDate ?? Math.floor(Date.now() / 1000)),
    ),
  );
  const [start, setStart] = useState(
    entry
      ? toLocalHHMM(entry.start_timestamp)
      : toLocalHHMM(Math.floor(Date.now() / 1000 - 1800)),
  );
  const [end, setEnd] = useState(
    entry
      ? toLocalHHMM(entry.end_timestamp)
      : toLocalHHMM(Math.floor(Date.now() / 1000)),
  );
  const [tags, setTags] = useState<string[]>(entry?.tags ?? []);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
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

  async function save() {
    if (!start || !end || !dateStr) {
      setErr("Enter date, start and end times.");
      return;
    }
    const baselineDate = new Date(fromLocalDateInput(dateStr) * 1000);
    const startSec = fromLocalHHMM(start, baselineDate);
    const endSec = fromLocalHHMM(end, baselineDate);
    if (!(startSec > 0) || !(endSec > 0)) {
      setErr("Invalid time value.");
      return;
    }
    if (endSec <= startSec) {
      setErr("End time must be after start time.");
      return;
    }
    setErr(null);
    const taskId = await resolveOrCreateTask(projectId, taskText, tasks);
    if (entry) {
      await updateSegment(entry.id, {
        projectId,
        taskId,
        start: startSec,
        end: endSec,
        tags,
      });
    } else {
      await createSegment({
        projectId,
        taskId,
        start: startSec,
        end: endSec,
        tags,
      });
    }
    await refresh();
    await onMutated?.();
    onCancel();
  }

  const projectsList = projects ?? activeProjects;
  const color = entry
    ? entry.project_color
    : (projectsList.find((p) => p.id === projectId)?.color ?? "#c79a44");

  return (
    <div
      className="stub stub-edit"
      style={{ "--proj-color": color } as CSSProperties}
    >
      <div className="edit-row">
        <select
          value={projectId}
          onChange={(e) => setProjectId(Number(e.currentTarget.value))}
        >
          {projectsList.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {/* TaskInput, not <datalist>: see TaskInput.tsx for why. */}
        <TaskInput
          value={taskText}
          options={tasks.map((t) => t.name)}
          onChange={setTaskText}
          placeholder="What were you working on?"
        />
      </div>
      <div className="edit-row">
        <input
          className="date-input"
          type="date"
          value={dateStr}
          onChange={(e) => setDateStr(e.currentTarget.value)}
        />
        <div className="edit-times">
          <input
            type="text"
            className="time-input"
            value={start}
            pattern="[0-9]{2}:[0-9]{2}"
            placeholder="HH:MM"
            maxLength={5}
            title="24-hour HH:MM"
            onChange={(e) => setStart(e.currentTarget.value)}
          />
          <span>–</span>
          <input
            type="text"
            className="time-input"
            value={end}
            pattern="[0-9]{2}:[0-9]{2}"
            placeholder="HH:MM"
            maxLength={5}
            title="24-hour HH:MM"
            onChange={(e) => setEnd(e.currentTarget.value)}
          />
        </div>
        <TagCombobox
          variant="segment"
          value={tags}
          availableTags={availableTags}
          onChange={setTags}
        />
      </div>
      <div className="edit-actions">
        {entry && (
          <button
            type="button"
            className="btn-delete"
            onClick={async () => {
              await deleteSegment(entry.id);
              await refresh();
              await onMutated?.();
              onCancel();
            }}
          >
            Delete entry
          </button>
        )}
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
