import { invoke } from "@tauri-apps/api/core";
import { type DialogFilter, save } from "@tauri-apps/plugin-dialog";
import type { SegmentRow } from "./types.ts";

export type ExportFormat = "csv" | "parquet";

type ExportRow = {
  segmentId: number;
  projectName: string;
  taskName: string | null;
  tags: string;
  startIso: string;
  endIso: string | null;
  durationMinutes: number;
};

const FILTERS: DialogFilter[] = [
  { name: "CSV", extensions: ["csv"] },
  { name: "Parquet", extensions: ["parquet"] },
];

export function toExportRows(segments: SegmentRow[]): ExportRow[] {
  return segments.map((s) => ({
    segmentId: s.id,
    projectName: s.project_name,
    taskName: s.task_name,
    tags: s.tags.join(","),
    startIso: new Date(s.start_timestamp * 1000).toISOString(),
    endIso:
      s.end_timestamp == null
        ? null
        : new Date(s.end_timestamp * 1000).toISOString(),
    durationMinutes:
      Math.round(((s.end_timestamp - s.start_timestamp) / 60) * 100) / 100,
  }));
}

export async function exportSegments(segments: SegmentRow[]): Promise<void> {
  const path = await save({
    title: "Export segments",
    defaultPath: "time-tracker-export",
    filters: FILTERS,
  });
  if (!path) return;
  const format = inferFormat(path);
  const rows = toExportRows(segments);
  await invoke("export_segments", { format, path, rows });
}

function inferFormat(path: string): ExportFormat {
  return path.toLowerCase().endsWith(".parquet") ? "parquet" : "csv";
}
