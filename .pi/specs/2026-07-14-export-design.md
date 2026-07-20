# History View Export (alpha release)

Goal: an Export button in the History view that lets the user save all
currently-matching segments (the `filtered` set) as one row per segment, in
either CSV or Parquet, chosen via a native save dialog file-type filter.

## Scope (approved)

- "All matching records" = the currently filtered set in `History.tsx`
  (date range + project/tag/project-tag filters all applied).
- Columns (one segment per row):
  `segment_id, project_name, task_name, tags, start_iso, end_iso, duration_minutes`
  - `tags`: comma-joined, no quotes.
  - `start_iso`/`end_iso`: UTC ISO 8601 (`...Z`) via JS `Date.toISOString()`.
    `end_iso` is empty when the segment is open (no `end_timestamp`); history
    segments are completed so this is rare but handled.
  - `duration_minutes`: float minutes `(end - start)/60`.
- UX: one "Export" button in the history toolbar → native `save()` dialog with
  two filters (CSV / Parquet). Filename defaults to
  `time-tracker-export.<ext>`.
- Parquet engine: Rust `parquet` + `arrow` crates. A single
  `#[tauri::command] export_segments` writes both formats; file bytes are
  written by Rust, not the frontend.

## Architecture

```
History.tsx  ──filtered SegmentRow[]──▶  build export rows in JS
        │                                    (ISO + duration computed here,
        │                                     keeps Rust format-agnostic)
        ▼
  save() dialog (tauri-plugin-dialog) ──▶ path + extension
        │
        ▼
  invoke("export_segments", { format, path, rows })
        │
        ▼
  Rust command (src-tauri/src/lib.rs)
        ├─ CSV  → manual RFC4180-ish writer
        └─ Parquet → arrow RecordBatch + parquet::arrow::ArrowWriter
        ──▶ writes file at path, returns Result<(), String>
```

### Why compute ISO/duration in JS

The app already renders timestamps in local time and has the helpers; doing
the ISO/duration shaping in JS keeps Rust a generic table writer and avoids
pulling `chrono` into the build. Timestamps exported as UTC ISO are
unambiguous and standard for data exchange.

## Dependencies added

- Cargo: `tauri-plugin-dialog = "2"`, `parquet = "59"`, `arrow = "59"`.
- npm: `@tauri-apps/plugin-dialog`.

`parquet` and `arrow` are pinned to the same major (arrow-rs 59.x) so their
internal arrow-array/arrow-schema versions line up.

## Permissions

`src-tauri/capabilities/default.json` adds `dialog:allow-save`
(`dialog:allow-open` not needed; we only save). Default dialog perms are not
granted for save by default.