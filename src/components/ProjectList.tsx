import { type FormEvent, useState } from "react";
import { pillTextColor } from "../lib/color.ts";
import {
  archiveProject,
  createProject,
  deleteProject,
  setProjectTags,
  updateProject,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import { minsToLabel } from "../lib/time.ts";
import type { Project, ProjectTotal } from "../lib/types.ts";
import { ColorSwatches, SWATCHES } from "./ColorSwatches.tsx";
import { TagCombobox } from "./TagCombobox.tsx";
import "./ProjectList.css";

function minsFor(totals: ProjectTotal[], projectId: number): number {
  return totals.find((t) => t.project_id === projectId)?.mins ?? 0;
}

export function ProjectList({
  selectedProjectId,
  onSelectProject,
  onProjectDeleted,
}: {
  selectedProjectId: number | null;
  onSelectProject: (id: number) => void;
  onProjectDeleted?: (id: number) => void;
}) {
  const {
    activeProjects,
    archivedProjects,
    todayTotals,
    openSegment,
    allProjectTags,
    refresh,
    setError,
  } = useStore();
  const [adding, setAdding] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const pinnedIds = new Set<number>(todayTotals.map((t) => t.project_id));
  if (openSegment) pinnedIds.add(openSegment.project_id);
  const pinned = activeProjects.filter((p) => pinnedIds.has(p.id));
  const inactive = activeProjects.filter((p) => !pinnedIds.has(p.id));
  const [name, setName] = useState("");
  const [color, setColor] = useState(SWATCHES[0]);
  const [tags, setTags] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState(SWATCHES[0]);
  const [editTags, setEditTags] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const id = await createProject(name, color);
    if (tags.length > 0) await setProjectTags(id, tags);
    setName("");
    setColor(SWATCHES[0]);
    setTags([]);
    setAdding(false);
    await refresh();
    onSelectProject(id);
  }

  async function toggleArchive(p: Project) {
    await archiveProject(p.id, p.archived_at == null);
    await refresh();
  }

  async function confirmDelete(id: number) {
    try {
      await deleteProject(id);
      await refresh();
      setDeletingId(null);
      if (selectedProjectId === id) {
        onProjectDeleted?.(id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function startEdit(p: Project) {
    setEditingId(p.id);
    setEditName(p.name);
    setEditColor(p.color);
    setEditTags([...p.tags]);
  }

  async function saveEdit(id: number) {
    if (!editName.trim()) {
      setEditingId(null);
      return;
    }
    await updateProject(id, { name: editName, color: editColor });
    await setProjectTags(id, editTags);
    setEditingId(null);
    await refresh();
  }

  function item(p: Project) {
    const isActive = p.id === selectedProjectId;
    if (editingId === p.id) {
      return (
        <li
          key={p.id}
          className={`project-item editing${isActive ? " active" : ""}`}
          onClick={() => onSelectProject(p.id)}
        >
          <input
            autoFocus
            type="text"
            placeholder="Project name"
            value={editName}
            onChange={(e) => setEditName(e.currentTarget.value)}
            onClick={(e) => e.stopPropagation()}
          />
          <ColorSwatches
            value={editColor}
            onChange={(c) => setEditColor(c)}
            stopPropagation
          />
          <TagCombobox
            value={editTags}
            availableTags={allProjectTags}
            onChange={(next) => setEditTags(next)}
            stopPropagation
            variant="project"
            color={editColor}
          />
          <div className="add-actions">
            <button
              type="button"
              className="btn-save"
              onClick={(e) => {
                e.stopPropagation();
                void saveEdit(p.id);
              }}
            >
              Save
            </button>
            <button
              type="button"
              className="btn-cancel"
              onClick={(e) => {
                e.stopPropagation();
                setEditingId(null);
              }}
            >
              Cancel
            </button>
          </div>
        </li>
      );
    }
    if (deletingId === p.id) {
      return (
        <li key={p.id} className="project-item project-item--confirming">
          <div className="project-item-row1">
            <span className="dot" style={{ background: p.color }} />
            <span className="name">Delete "{p.name}"?</span>
          </div>
          <p className="delete-warning">
            All segments and tasks for this project will be deleted. This cannot
            be undone.
          </p>
          <div className="add-actions">
            <button
              type="button"
              className="btn-delete"
              onClick={(e) => {
                e.stopPropagation();
                void confirmDelete(p.id);
              }}
            >
              Delete
            </button>
            <button
              type="button"
              className="btn-cancel"
              onClick={(e) => {
                e.stopPropagation();
                setDeletingId(null);
              }}
            >
              Cancel
            </button>
          </div>
        </li>
      );
    }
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
            title={
              p.archived_at == null ? "Archive project" : "Restore project"
            }
            onClick={(e) => {
              e.stopPropagation();
              void toggleArchive(p);
            }}
          >
            {p.archived_at == null ? "×" : "↺"}
          </button>
          {p.archived_at != null && (
            <button
              className="archive-toggle delete-toggle"
              type="button"
              title="Delete project"
              onClick={(e) => {
                e.stopPropagation();
                setDeletingId(p.id);
              }}
            >
              ×
            </button>
          )}
          <button
            className="archive-toggle edit-toggle"
            type="button"
            title="Edit project"
            onClick={(e) => {
              e.stopPropagation();
              startEdit(p);
            }}
          >
            ✎
          </button>
        </div>
        {p.tags.length > 0 && (
          <div className="project-tags">
            {p.tags.map((tag) => (
              <span
                className="pill pill--proj"
                key={`${p.id}-${tag}`}
                style={{ background: p.color, color: pillTextColor(p.color) }}
              >
                {tag}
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
        {pinned.map(item)}
        {inactive.length > 0 && (
          <li className="project-more">
            <button
              type="button"
              className="project-more-toggle"
              onClick={() => setMoreOpen((v) => !v)}
            >
              {moreOpen ? "▾" : "▸"} More projects ({inactive.length})
            </button>
          </li>
        )}
        {moreOpen && inactive.map(item)}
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
          <ColorSwatches value={color} onChange={(c) => setColor(c)} />
          <TagCombobox
            value={tags}
            availableTags={allProjectTags}
            onChange={(next) => setTags(next)}
            variant="project"
            color={color}
          />
          <div className="add-actions">
            <button type="submit" className="btn-save">
              Add
            </button>
            <button
              type="button"
              className="btn-cancel"
              onClick={() => {
                setAdding(false);
                setTags([]);
              }}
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
