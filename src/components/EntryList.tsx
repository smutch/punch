import { useState } from "react";
import { punchIn, setSegmentTags } from "../lib/db.ts";
import { useStore } from "../lib/store.tsx";
import type { SegmentRow } from "../lib/types.ts";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { EntryItem } from "./EntryItem.tsx";
import "./EntryList.css";

export function EntryList({ segments }: { segments: SegmentRow[] }) {
  const { todaySegments, openSegment, refresh } = useStore();
  const [editingId, setEditingId] = useState<number | null>(null);
  const running = openSegment != null;

  async function repeat(entry: SegmentRow) {
    try {
      const id = await punchIn(entry.project_id, entry.task_id);
      if (entry.tags.length) await setSegmentTags(id, entry.tags);
      await refresh();
    } catch {
      await refresh();
    }
  }

  if (todaySegments.length === 0) {
    return (
      <div className="empty-hint">
        No entries yet — punch in above to start your first one.
      </div>
    );
  }

  if (segments.length === 0) {
    return (
      <div className="empty-hint">No entries match the current filters.</div>
    );
  }

  return (
    <div>
      {segments.map((e) =>
        editingId === e.id ? (
          <EntryEditForm
            key={e.id}
            entry={e}
            onCancel={() => setEditingId(null)}
          />
        ) : (
          <EntryItem
            key={e.id}
            entry={e}
            onEdit={() => setEditingId(e.id)}
            running={running}
            onRepeat={repeat}
          />
        ),
      )}
    </div>
  );
}
