use serde::Deserialize;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{
    image::Image,
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
};

const IDLE: &[u8] = include_bytes!("../icons/icon-tray.rgba");
const ACTIVE: &[u8] = include_bytes!("../icons/icon-tray-active.rgba");

#[derive(Deserialize, PartialEq)]
pub(crate) struct Segment {
    project_name: String,
    project_color: String,
    start_timestamp: i64,
}

pub(crate) enum Update {
    Segment(Option<Segment>),
    #[cfg(target_os = "macos")]
    Details(bool),
}

fn project_label(name: &str) -> String {
    let mut words = name.split_whitespace().peekable();
    let first = words.next().unwrap_or("");
    let label = if words.peek().is_some() {
        std::iter::once(first)
            .chain(words)
            .filter_map(|word| word.chars().next())
            .flat_map(char::to_uppercase)
            .collect()
    } else {
        first.to_owned()
    };
    if label.chars().count() > 8 {
        label.chars().take(7).chain(['…']).collect()
    } else {
        label
    }
}

fn duration_label(minutes: u64) -> String {
    if minutes < 60 {
        format!("{minutes}m")
    } else {
        format!("{}h {:02}m", minutes / 60, minutes % 60)
    }
}

impl Segment {
    fn title_and_delay(&self, now: Duration) -> (String, Duration) {
        let start = Duration::from_secs(self.start_timestamp.max(0) as u64);
        let minutes = now.saturating_sub(start).as_secs() / 60;
        let title = format!(
            "{} · {}",
            project_label(&self.project_name),
            duration_label(minutes)
        );
        let next = start + Duration::from_secs((minutes + 1) * 60);
        (title, next.saturating_sub(now))
    }
}

fn icon(color: Option<&str>) -> Image<'static> {
    let mut pixels = if color.is_some() { ACTIVE } else { IDLE }.to_vec();
    if let Some(rgb) = color
        .and_then(|s| s.strip_prefix('#'))
        .filter(|s| s.len() == 6)
        .and_then(|s| u32::from_str_radix(s, 16).ok())
    {
        // Only the dot differs between the two assets. Keep its antialiased alpha.
        for (active, idle) in pixels.chunks_exact_mut(4).zip(IDLE.chunks_exact(4)) {
            if active != idle {
                active[..3].copy_from_slice(&rgb.to_be_bytes()[1..]);
            }
        }
    }
    Image::new_owned(pixels, 180, 128)
}

pub(crate) fn setup(app: &tauri::App) -> tauri::Result<Sender<Update>> {
    let (send, receive) = mpsc::channel();
    let builder = TrayIconBuilder::with_id("punch")
        .icon(icon(None))
        .tooltip("Punch");

    #[cfg(target_os = "macos")]
    let (builder, enabled, menu) = {
        use tauri::{
            menu::{CheckMenuItem, Menu},
            Manager,
        };
        let directory = app.path().app_config_dir()?;
        let path = directory.join("tray-details");
        let enabled = std::fs::read_to_string(&path).is_ok_and(|s| s == "true");
        let item = CheckMenuItem::with_id(
            app,
            "tray-details",
            "Show project and elapsed time",
            true,
            enabled,
            None::<&str>,
        )?;
        let menu = Menu::with_items(app, &[&item])?;
        let send = send.clone();
        let builder = builder.on_menu_event(move |_, event| {
            if event.id() == item.id() {
                if let Ok(enabled) = item.is_checked() {
                    let _ = send.send(Update::Details(enabled));
                    if let Err(err) = std::fs::create_dir_all(&directory)
                        .and_then(|()| std::fs::write(&path, enabled.to_string()))
                    {
                        eprintln!("Could not save tray preference: {err}");
                    }
                }
            }
        });
        (builder, enabled, menu)
    };
    #[cfg(not(target_os = "macos"))]
    let enabled = false;
    // An attached NSStatusItem menu lets AppKit consume left clicks as well.
    let tray = builder
        .on_tray_icon_event(move |tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } => {
                super::show_main_window(tray.app_handle());
            }
            #[cfg(target_os = "macos")]
            TrayIconEvent::Click {
                button: MouseButton::Right,
                button_state: MouseButtonState::Up,
                ..
            } => {
                use tauri::Manager;
                if let Some(window) = tray.app_handle().get_webview_window("main") {
                    let _ = window.popup_menu(&menu);
                }
            }
            _ => {}
        })
        .build(app)?;
    std::thread::spawn(move || update_tray(tray, receive, enabled));
    Ok(send)
}

// The native timer keeps updating while macOS suspends the hidden webview.
fn update_tray(tray: TrayIcon, receive: Receiver<Update>, mut enabled: bool) {
    let mut segment: Option<Segment> = None;
    loop {
        let details = segment.as_ref().filter(|_| enabled);
        let update = if let Some(s) = details {
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default();
            let (title, delay) = s.title_and_delay(now);
            let _ = tray.set_title(Some(title));
            match receive.recv_timeout(delay) {
                Ok(update) => update,
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => break,
            }
        } else {
            match receive.recv() {
                Ok(update) => update,
                Err(_) => break,
            }
        };

        match update {
            Update::Segment(new) if new == segment => continue,
            Update::Segment(new) => {
                let color = new.as_ref().map(|s| s.project_color.as_str());
                let _ = tray.set_icon(Some(icon(color)));
                segment = new;
            }
            #[cfg(target_os = "macos")]
            Update::Details(value) => enabled = value,
        }
        let details = segment.as_ref().filter(|_| enabled);
        let _ = tray.set_tooltip(Some(details.map_or("Punch", |s| s.project_name.as_str())));
        if details.is_none() {
            // The macOS tray backend leaves the previous title in place for None.
            let _ = tray.set_title(Some(""));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn abbreviates_projects() {
        for (name, label) in [
            (" Climate  Adaptation Research ", "CAR"),
            ("SERIS", "SERIS"),
            ("Barnett", "Barnett"),
            ("Observatory", "Observa…"),
            ("A B C D E F G H I", "ABCDEFG…"),
        ] {
            assert_eq!(project_label(name), label);
        }
    }

    #[test]
    fn timer_uses_the_original_start_and_next_minute_boundary() {
        let segment = Segment {
            project_name: "Climate Adaptation Research".into(),
            project_color: "#123456".into(),
            start_timestamp: 17,
        };
        for (elapsed_ms, expected, delay_ms) in [
            (0, "CAR · 0m", 60_000),
            (59_999, "CAR · 0m", 1),
            (60_000, "CAR · 1m", 60_000),
            (4_020_250, "CAR · 1h 07m", 59_750),
        ] {
            let now = Duration::from_millis(17_000 + elapsed_ms);
            assert_eq!(
                segment.title_and_delay(now),
                (expected.into(), Duration::from_millis(delay_ms))
            );
        }
    }

    #[test]
    fn project_colour_only_changes_the_active_dot() {
        let image = icon(Some("#12AbEF"));
        let mut changed = 0;
        for ((pixel, active), idle) in image
            .rgba()
            .chunks_exact(4)
            .zip(ACTIVE.chunks_exact(4))
            .zip(IDLE.chunks_exact(4))
        {
            if active == idle {
                assert_eq!(pixel, idle);
            } else {
                assert_eq!(pixel, &[0x12, 0xab, 0xef, active[3]]);
                changed += 1;
            }
        }
        assert!(changed > 0);
    }

    #[test]
    fn formats_completed_minutes() {
        for (minutes, label) in [(0, "0m"), (59, "59m"), (60, "1h 00m"), (67, "1h 07m")] {
            assert_eq!(duration_label(minutes), label);
        }
    }
}
