use std::fs::File;
use std::io::Write;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[cfg(debug_assertions)]
const DB_URI: &str = "sqlite:punch-dev.db";
#[cfg(not(debug_assertions))]
const DB_URI: &str = "sqlite:punch.db";

use arrow::array::{Float64Array, Int64Array, StringArray};
use arrow::datatypes::{DataType, Field, Schema};
use arrow::record_batch::RecordBatch;
use parquet::arrow::arrow_writer::ArrowWriter;
use serde::Deserialize;
#[cfg(not(target_os = "macos"))]
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_sql::{Migration, MigrationKind};
use tauri::{
    Listener,
    Manager,
    RunEvent,
    WindowEvent,
    image::Image,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle,
};

const REMINDER_BODY: &str = "No Punch segment is active. Should you be tracking this?";

fn show_main_window(app: &AppHandle) {
	if let Some(window) = app.get_webview_window("main") {
		let _ = window.unminimize();
		let _ = window.show();
		let _ = window.set_focus();
	}
}

// The notification plugin cannot report clicks, so on macOS we use notify-rust's
// UNUserNotificationCenter backend directly and wait for the response on a
// separate thread. The older NSUserNotification backend reports the
// notification as closed before the user can click it.
#[cfg(target_os = "macos")]
fn send_reminder(app: &AppHandle) {
	let app = app.clone();
	std::thread::spawn(move || {
		let _ = notify_rust::request_auth_blocking();
		if let Ok(handle) = notify_rust::Notification::new()
			.summary("Punch")
			.body(REMINDER_BODY)
			.show()
		{
			handle.wait_for_action(|action| {
				if action == "default" {
					let main = app.clone();
					let _ = app.run_on_main_thread(move || show_main_window(&main));
				}
			});
		}
	});
}

#[cfg(not(target_os = "macos"))]
fn send_reminder(app: &AppHandle) {
	let _ = app.notification().builder().title("Punch").body(REMINDER_BODY).show();
}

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

const REMINDER_INTERVAL: Duration = Duration::from_secs(10 * 60);
const REMINDER_TICK: Duration = Duration::from_secs(30);

// Reminders are timed in Rust because macOS throttles webview JS timers while
// the window is hidden, which is the app's normal state in the menu bar.
#[derive(Default)]
struct ReminderState {
	enabled: bool,
	// Start of the current idle period, or the time of the last reminder in it.
	// None while a segment is running.
	idle_since: Option<Instant>,
}

impl ReminderState {
	fn set_running(&mut self, running: bool, now: Instant) {
		if running {
			self.idle_since = None;
		} else if self.idle_since.is_none() {
			self.idle_since = Some(now);
		}
	}

	// Returns true when a reminder is due and restarts the interval.
	fn take_due(&mut self, now: Instant) -> bool {
		match self.idle_since {
			Some(since) if self.enabled && now.duration_since(since) >= REMINDER_INTERVAL => {
				self.idle_since = Some(now);
				true
			}
			_ => false,
		}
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
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![export_segments])
        .setup(|app| {
            let idle_icon = Image::new_owned(include_bytes!("../icons/icon-tray.rgba").to_vec(), 180, 128);
            let running_icon =
                Image::new_owned(include_bytes!("../icons/icon-tray-active.rgba").to_vec(), 180, 128);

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
                        show_main_window(tray.app_handle());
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
            let reminders = Arc::new(Mutex::new(ReminderState::default()));

            app_handle.listen("reminders-enabled", {
                let reminders = reminders.clone();
                move |event| {
                    reminders.lock().unwrap().enabled = event.payload() == "true";
                }
            });

            std::thread::spawn({
                let app_handle = app_handle.clone();
                let reminders = reminders.clone();
                move || loop {
                    std::thread::sleep(REMINDER_TICK);
                    if reminders.lock().unwrap().take_due(Instant::now()) {
                        send_reminder(&app_handle);
                    }
                }
            });

            app_handle.listen("timer-running", {
                let app_handle = app_handle.clone();
                move |event| {
                    let running = event.payload() == "true";
                    reminders.lock().unwrap().set_running(running, Instant::now());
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
                show_main_window(app_handle);
            }
        });
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn reminder_repeats_while_idle() {
		let t0 = Instant::now();
		let mut s = ReminderState { enabled: true, idle_since: None };
		s.set_running(false, t0);
		assert!(!s.take_due(t0 + REMINDER_INTERVAL - Duration::from_secs(1)));
		assert!(s.take_due(t0 + REMINDER_INTERVAL));
		assert!(!s.take_due(t0 + REMINDER_INTERVAL + Duration::from_secs(1)));
		assert!(s.take_due(t0 + 2 * REMINDER_INTERVAL));
	}

	#[test]
	fn repeated_idle_events_keep_idle_start() {
		let t0 = Instant::now();
		let mut s = ReminderState { enabled: true, idle_since: None };
		s.set_running(false, t0);
		s.set_running(false, t0 + Duration::from_secs(300));
		assert!(s.take_due(t0 + REMINDER_INTERVAL));
	}

	#[test]
	fn no_reminder_when_running_or_disabled() {
		let t0 = Instant::now();
		let mut s = ReminderState { enabled: true, idle_since: None };
		s.set_running(false, t0);
		s.set_running(true, t0);
		assert!(!s.take_due(t0 + 2 * REMINDER_INTERVAL));
		s.set_running(false, t0);
		s.enabled = false;
		assert!(!s.take_due(t0 + 2 * REMINDER_INTERVAL));
	}
}
