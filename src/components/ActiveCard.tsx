import { type CSSProperties, useEffect, useState } from "react";
import {
  getPreviousSegmentEnd,
  listSegmentTagsForActiveProjects,
  listTasksForProject,
  punchIn,
  punchOut,
  resolveOrCreateTask,
  resumeSegment,
  setSegmentTags,
  updateRunningSegment,
  updateRunningSegmentStart,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { fmtDuration, fromLocalHHMM, toLocalHHMM } from "../lib/time.ts";
import type { SegmentRow, Task } from "../lib/types.ts";
import { TagCombobox } from "./TagCombobox.tsx";
import { TaskInput } from "./TaskInput.tsx";
import "./ActiveCard.css";

export function ActiveCard({
  draftProjectId,
  setDraftProjectId,
}: {
  draftProjectId: number | null;
  setDraftProjectId: (id: number | null) => void;
}) {
  const { activeProjects, todaySegments, openSegment, refresh } = useStore();
  const running = openSegment != null;

  // Ordered by end time because todaySegments is sorted by start, and
  // hand-edited entries can make the two orders differ.
  const latest = running
    ? null
    : todaySegments.reduce<SegmentRow | null>(
        (a, s) => (!a || s.end_timestamp > a.end_timestamp ? s : a),
        null,
      );
  const lastSegment =
    latest && activeProjects.some((p) => p.id === latest.project_id)
      ? latest
      : null;

  const [taskText, setTaskText] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [editingStart, setEditingStart] = useState(false);
  const [startDraft, setStartDraft] = useState("");
  const [startError, setStartError] = useState("");
  const [previousEnd, setPreviousEnd] = useState<number | null>(null);

  const projectId = openSegment ? openSegment.project_id : draftProjectId;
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

  function openStartTimeEditor() {
    if (!openSegment) return;
    setStartDraft(toLocalHHMM(openSegment.start_timestamp));
    setStartError("");
    setPreviousEnd(null);
    setEditingStart(true);
    void getPreviousSegmentEnd(
      openSegment.id,
      openSegment.start_timestamp,
    ).then(setPreviousEnd, () => setPreviousEnd(null));
  }

  async function commitStartTime(draft = startDraft) {
    if (!openSegment) return;
    const start = fromLocalHHMM(
      draft,
      new Date(openSegment.start_timestamp * 1000),
    );
    if (Number.isNaN(start)) {
      setStartError("invalid time");
      return;
    }
    if (start > Math.floor(Date.now() / 1000)) {
      setStartError("can't start in the future");
      return;
    }
    await updateRunningSegmentStart(openSegment.id, start);
    setEditingStart(false);
    setStartError("");
    await refresh();
  }

  function cancelStartTime() {
    setEditingStart(false);
    setStartError("");
  }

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

  async function commitTask() {
    if (!running || !openSegment || projectId == null) return;
    const taskId = await resolveOrCreateTask(projectId, taskText, tasks);
    await updateRunningSegment(openSegment.id, projectId, taskId);
    await refresh();
  }

  async function onResume() {
    if (!lastSegment) return;
    await resumeSegment(lastSegment.id);
    await refresh();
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
    const resolvedTaskId = await resolveOrCreateTask(
      draftProjectId,
      taskText,
      tasks,
    );
    const segId = await punchIn(draftProjectId, resolvedTaskId);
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
        {/* TaskInput, not <datalist>: see TaskInput.tsx for why. */}
        <TaskInput
          value={taskText}
          options={tasks.map((t) => t.name)}
          onChange={setTaskText}
          onSubmit={() => {
            void commitTask();
            void onPunch();
          }}
          onBlur={() => void commitTask()}
          placeholder="What are you working on? (optional)"
        />
      </div>

      <TagCombobox
        variant="segment"
        value={tags}
        availableTags={availableTags}
        onChange={(next) => void commitTags(next)}
      />

      <div className="timer-zone">
        <div>
          <div className="timer-readout">
            {running ? fmtDuration(elapsed) : "00:00:00"}
          </div>
          {editingStart && running ? (
            <div className="sub-start-edit">
              {previousEnd != null && (
                <button
                  type="button"
                  className="previous-end"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void commitStartTime(toLocalHHMM(previousEnd))}
                  title="Use the previous segment's end time"
                >
                  use previous end
                </button>
              )}
              {previousEnd != null && (
                <span className="previous-end-separator">·</span>
              )}
              <input
                type="text"
                className="start-input"
                value={startDraft}
                pattern="[0-9]{2}:[0-9]{2}"
                placeholder="HH:MM"
                maxLength={5}
                title="24-hour HH:MM"
                onChange={(e) => setStartDraft(e.currentTarget.value)}
                onBlur={() => void commitStartTime()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void commitStartTime();
                  else if (e.key === "Escape") cancelStartTime();
                }}
                autoFocus
              />
              {startError && <span className="start-error">{startError}</span>}
            </div>
          ) : (
            <div className="timer-sub">
              {running ? (
                <button
                  type="button"
                  className="sub-start"
                  onClick={openStartTimeEditor}
                  title="Edit start time"
                >
                  {`started ${toLocalHHMM(openSegment.start_timestamp)}`}
                  <span className="sub-pencil" aria-hidden>
                    ✎
                  </span>
                </button>
              ) : lastSegment ? (
                <button
                  type="button"
                  className="resume-btn"
                  style={
                    {
                      "--resume-color": lastSegment.project_color,
                    } as CSSProperties
                  }
                  onClick={() => void onResume()}
                  title="Reopen the last entry; the time since it stopped counts"
                >
                  <span className="resume-glyph" aria-hidden />
                  {`resume ${lastSegment.task_name || lastSegment.project_name} · stopped ${toLocalHHMM(lastSegment.end_timestamp)}`}
                </button>
              ) : (
                "not running"
              )}
            </div>
          )}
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
