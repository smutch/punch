use std::fs::File;
use std::io::Write;
use std::sync::Arc;

#[cfg(debug_assertions)]
const DB_URI: &str = "sqlite:punch-dev.db";
#[cfg(not(debug_assertions))]
const DB_URI: &str = "sqlite:punch.db";

use arrow::array::{Float64Array, Int64Array, StringArray};
use arrow::datatypes::{DataType, Field, Schema};
use arrow::record_batch::RecordBatch;
use parquet::arrow::arrow_writer::ArrowWriter;
use serde::Deserialize;
use tauri_plugin_sql::{Migration, MigrationKind};
use tauri::{
    Listener,
    Manager,
    RunEvent,
    WindowEvent,
    image::Image,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

// One exported segment per row. ISO timestamps and duration are shaped in JS
// so the Rust command stays a generic table writer (no chrono dep).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportRow {
	segment_id: i64,
	project_name: String,
	task_name: Option<String>,
	tags: String,
	start_iso: String,
	end_iso: Option<String>,
	duration_minutes: f64,
}

fn csv_escape(field: &str) -> String {
	if field.contains(',') || field.contains('"') || field.contains('\n') {
		format!("\"{}\"", field.replace('"', "\"\""))
	} else {
		field.to_string()
	}
}

fn write_csv(rows: &[ExportRow], path: &str) -> std::io::Result<()> {
	let mut file = File::create(path)?;
	writeln!(
		file,
		"segment_id,project_name,task_name,tags,start_iso,end_iso,duration_minutes"
	)?;
	for r in rows {
		let task = r.task_name.as_deref().unwrap_or("");
		let end = r.end_iso.as_deref().unwrap_or("");
		writeln!(
			file,
			"{},{},{},{},{},{},{}",
			r.segment_id,
			csv_escape(&r.project_name),
			csv_escape(task),
			csv_escape(&r.tags),
			csv_escape(&r.start_iso),
			csv_escape(end),
			r.duration_minutes
		)?;
	}
	Ok(())
}

fn write_parquet(rows: &[ExportRow], path: &str) -> Result<(), String> {
	let schema = Arc::new(Schema::new(vec![
		Field::new("segment_id", DataType::Int64, false),
		Field::new("project_name", DataType::Utf8, false),
		Field::new("task_name", DataType::Utf8, true),
		Field::new("tags", DataType::Utf8, false),
		Field::new("start_iso", DataType::Utf8, false),
		Field::new("end_iso", DataType::Utf8, true),
		Field::new("duration_minutes", DataType::Float64, false),
	]));

	let segment_ids = Int64Array::from(rows.iter().map(|r| r.segment_id).collect::<Vec<_>>());
	let project_names =
		StringArray::from(rows.iter().map(|r| r.project_name.as_str()).collect::<Vec<_>>());
	let task_names = StringArray::from(
		rows.iter().map(|r| r.task_name.as_deref()).collect::<Vec<Option<&str>>>(),
	);
	let tags = StringArray::from(rows.iter().map(|r| r.tags.as_str()).collect::<Vec<_>>());
	let start_isos = StringArray::from(rows.iter().map(|r| r.start_iso.as_str()).collect::<Vec<_>>());
	let end_isos = StringArray::from(
		rows.iter().map(|r| r.end_iso.as_deref()).collect::<Vec<Option<&str>>>(),
	);
	let durations = Float64Array::from(rows.iter().map(|r| r.duration_minutes).collect::<Vec<_>>());

	let batch = RecordBatch::try_new(
		schema.clone(),
		vec![
			Arc::new(segment_ids),
			Arc::new(project_names),
			Arc::new(task_names),
			Arc::new(tags),
			Arc::new(start_isos),
			Arc::new(end_isos),
			Arc::new(durations),
		],
	)
	.map_err(|e| e.to_string())?;

	let file = File::create(path).map_err(|e| e.to_string())?;
	let mut writer = ArrowWriter::try_new(file, schema, None).map_err(|e| e.to_string())?;
	writer.write(&batch).map_err(|e| e.to_string())?;
	writer.close().map_err(|e| e.to_string())?;
	Ok(())
}

#[tauri::command]
fn export_segments(format: String, path: String, rows: Vec<ExportRow>) -> Result<(), String> {
	match format.as_str() {
		"csv" => write_csv(&rows, &path).map_err(|e| e.to_string()),
		"parquet" => write_parquet(&rows, &path),
		other => Err(format!("unsupported export format: {other}")),
	}
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut migrations = vec![Migration {
        version: 1,
        description: "create_initial_tables",
        sql: include_str!("../sql/0000_init.sql"),
        kind: MigrationKind::Up,
    }];

    // Seed migration (version 2) runs only in debug builds so release binaries
    // never inject fake demo data. Caveat: a database that was ever opened under
    // a debug build has version 2 recorded in _sqlx_migrations; reopening that
    // same DB under a release build will fail sqlx validation with VersionMissing(2).
    // Fresh production installs are unaffected. To reuse a debug-seeded DB in a
    // release build, reset the database.
    if cfg!(debug_assertions) {
        migrations.push(Migration {
            version: 2,
            description: "seed_test_data",
            sql: include_str!("../sql/0001_test_data.sql"),
            kind: MigrationKind::Up,
        });
    }

    migrations.push(Migration {
        version: 3,
        description: "project_color_and_archived",
        sql: include_str!("../sql/0002_project_color.sql"),
        kind: MigrationKind::Up,
    });

    migrations.push(Migration {
        version: 4,
        description: "tag_name_unique",
        sql: include_str!("../sql/0003_tag_name_unique.sql"),
        kind: MigrationKind::Up,
    });

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DB_URI, migrations)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![export_segments])
        .setup(|app| {
            let idle_icon = app
                .default_window_icon()
                .cloned()
                .ok_or("missing default window icon")?
                .to_owned();
            let running_icon =
                Image::new_owned(include_bytes!("../icons/icon-running.rgba").to_vec(), 128, 128);

            TrayIconBuilder::with_id("punch")
                .icon(idle_icon.clone())
                .tooltip("Punch")
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } => {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    _ => {}
                })
                .build(app)?;

            // Keep the app running in the menubar when the window is closed:
            // hide instead of close. Cmd-Q / Quit still terminate normally.
            if let Some(window) = app.get_webview_window("main") {
                window.on_window_event({
                    let window = window.clone();
                    move |event| {
                        if let WindowEvent::CloseRequested { api, .. } = event {
                            api.prevent_close();
                            let _ = window.hide();
                        }
                    }
                });
            }

            let app_handle = app.handle().clone();
            app_handle.listen("timer-running", {
                let app_handle = app_handle.clone();
                move |event| {
                    let running = event.payload() == "true";
                    if let Some(window) = app_handle.get_webview_window("main") {
                        let _ =
                            window.set_badge_label(if running { Some("•".into()) } else { None });
                    }
                    if let Some(tray) = app_handle.tray_by_id("punch") {
                        let _ = tray.set_icon(if running {
                            Some(running_icon.clone())
                        } else {
                            Some(idle_icon.clone())
                        });
                    }
                }
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            // Clicking the dock icon when no window is visible reopens it.
            if let RunEvent::Reopen { .. } = event {
                if let Some(window) = app_handle.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        });
}
