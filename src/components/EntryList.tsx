import { useState } from "react";
import { useStore } from "../lib/store.tsx";
import type { SegmentRow } from "../lib/types.ts";
import { EntryEditForm } from "./EntryEditForm.tsx";
import { EntryItem } from "./EntryItem.tsx";
import "./EntryList.css";

export function EntryList({ segments }: { segments: SegmentRow[] }) {
  const { todaySegments, openSegment } = useStore();
  const [editingId, setEditingId] = useState<number | null>(null);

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
            running={openSegment !== null}
            onRepeat={() => {}}
          />
        ),
      )}
    </div>
  );
}
