import { type RefObject, useEffect, useRef, useState } from "react";
import {
  deleteTag,
  findTagByName,
  listAllTagsWithCounts,
  mergeTags,
  renameTag,
} from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import type { TagWithCounts } from "../lib/types.ts";
import "./TagManagerModal.css";

type RowState =
  | { kind: "idle" }
  | { kind: "editing"; draft: string }
  | { kind: "confirm-delete" }
  | { kind: "confirm-merge"; targetId: number; targetName: string };

function TagRow({
  tag,
  onMutated,
  closingRef,
}: {
  tag: TagWithCounts;
  onMutated: () => Promise<void>;
  closingRef: RefObject<boolean>;
}) {
  const [state, setState] = useState<RowState>({ kind: "idle" });

  async function commitRename() {
    if (closingRef.current) {
      closingRef.current = false;
      setState({ kind: "idle" });
      return;
    }
    if (state.kind !== "editing") return;
    const norm = state.draft.trim().toLowerCase();
    if (!norm || norm === tag.name) {
      setState({ kind: "idle" });
      return;
    }
    const existingId = await findTagByName(norm);
    if (existingId !== null && existingId !== tag.id) {
      setState({
        kind: "confirm-merge",
        targetId: existingId,
        targetName: norm,
      });
    } else {
      await renameTag(tag.id, norm);
      await onMutated();
      setState({ kind: "idle" });
    }
  }

  async function confirmMerge() {
    if (state.kind !== "confirm-merge") return;
    await mergeTags(tag.id, state.targetId);
    await onMutated();
  }

  async function confirmDelete() {
    await deleteTag(tag.id);
    await onMutated();
  }

  if (state.kind === "editing") {
    return (
      <li className="tag-mgr-row tag-mgr-row--editing">
        <input
          autoFocus
          className="tag-mgr-input"
          value={state.draft}
          onChange={(e) =>
            setState({ kind: "editing", draft: e.currentTarget.value })
          }
          onBlur={() => void commitRename()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void commitRename();
            } else if (e.key === "Escape") {
              e.nativeEvent.stopImmediatePropagation();
              setState({ kind: "idle" });
            }
          }}
        />
        <span className="tag-mgr-counts">
          {tag.project_count} projects · {tag.segment_count} segments
        </span>
      </li>
    );
  }

  if (state.kind === "confirm-delete") {
    return (
      <li className="tag-mgr-row tag-mgr-row--confirming">
        <span className="tag-mgr-name">{tag.name}</span>
        <span className="tag-mgr-confirm-msg">
          Used on {tag.project_count} projects and {tag.segment_count} segments.
          Delete?
        </span>
        <div className="tag-mgr-actions">
          <button
            type="button"
            className="tag-mgr-btn tag-mgr-btn--danger"
            onClick={() => void confirmDelete()}
          >
            Delete
          </button>
          <button
            type="button"
            className="tag-mgr-btn tag-mgr-btn--cancel"
            onClick={() => setState({ kind: "idle" })}
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }

  if (state.kind === "confirm-merge") {
    return (
      <li className="tag-mgr-row tag-mgr-row--confirming">
        <span className="tag-mgr-name">{tag.name}</span>
        <span className="tag-mgr-confirm-msg">
          "{state.targetName}" already exists — merge both tags? All usages will
          be combined.
        </span>
        <div className="tag-mgr-actions">
          <button
            type="button"
            className="tag-mgr-btn tag-mgr-btn--merge"
            onClick={() => void confirmMerge()}
          >
            Merge
          </button>
          <button
            type="button"
            className="tag-mgr-btn tag-mgr-btn--cancel"
            onClick={() => setState({ kind: "idle" })}
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="tag-mgr-row">
      <button
        type="button"
        className="tag-mgr-name tag-mgr-name--clickable"
        onClick={() => setState({ kind: "editing", draft: tag.name })}
      >
        {tag.name}
      </button>
      <span className="tag-mgr-counts">
        {tag.project_count} projects · {tag.segment_count} segments
      </span>
      <button
        type="button"
        className="tag-mgr-delete"
        title="Delete tag"
        onClick={() => {
          if (tag.project_count === 0 && tag.segment_count === 0) {
            void deleteTag(tag.id).then(onMutated);
          } else {
            setState({ kind: "confirm-delete" });
          }
        }}
      >
        Delete
      </button>
    </li>
  );
}

export function TagManagerModal({ onClose }: { onClose: () => void }) {
  const { refresh } = useStore();
  const [tags, setTags] = useState<TagWithCounts[]>([]);
  const closingRef = useRef(false);

  async function loadTags() {
    setTags(await listAllTagsWithCounts());
  }

  useEffect(() => {
    void loadTags();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function onMutated() {
    await refresh();
    await loadTags();
  }

  return (
    <div className="tag-mgr-scrim" onClick={onClose}>
      <div className="tag-mgr-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tag-mgr-header">
          <div>
            <h2>Manage Tags</h2>
            <p className="tag-mgr-helper">Click a tag to rename it.</p>
          </div>
          <button
            type="button"
            className="tag-mgr-close"
            aria-label="Close"
            onMouseDown={() => {
              closingRef.current = true;
            }}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <ul className="tag-mgr-list">
          {tags.length === 0 && <li className="tag-mgr-empty">No tags yet.</li>}
          {tags.map((tag) => (
            <TagRow
              key={tag.id}
              tag={tag}
              onMutated={onMutated}
              closingRef={closingRef}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}
