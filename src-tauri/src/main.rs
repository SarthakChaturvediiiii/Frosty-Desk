// Hide the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Duration;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize};
use tauri_plugin_opener::OpenerExt;

// Payment page opened by the Buy a license menu item.
const BUY_URL: &str = "https://rzp.io/rzp/eaZjU9mn";

/// Clicks pass through the overlay, except while the cursor is over a snowball or snowman.
#[tauri::command]
fn set_interactive(window: tauri::WebviewWindow, on: bool) {
    let _ = window.set_ignore_cursor_events(!on);
}

/// Tells the page where the taskbar starts so snow can settle on top of it.
#[tauri::command]
fn get_geometry(window: tauri::WebviewWindow) -> serde_json::Value {
    let scale = window.scale_factor().unwrap_or(1.0);
    let mut taskbar_top: Option<f64> = None;
    if let Ok(Some(monitor)) = window.current_monitor() {
        let work = monitor.work_area();
        let bottom = (work.position.y + work.size.height as i32) - monitor.position().y;
        taskbar_top = Some(bottom as f64 / scale);
    }
    serde_json::json!({ "taskbarTop": taskbar_top })
}

/// Opens the license window (enter a key, or buy one). Built on a helper thread,
/// because creating a window from the event loop thread can hang on Windows.
fn show_license(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        if let Some(w) = app.get_webview_window("license") {
            let _ = w.show();
            let _ = w.set_focus();
            return;
        }
        let _ = tauri::WebviewWindowBuilder::new(&app, "license", tauri::WebviewUrl::App("license.html".into()))
            .title("Frosty Desk license")
            .inner_size(480.0, 330.0)
            .resizable(false)
            .always_on_top(true)
            .center()
            .build();
    });
}

#[tauri::command]
fn open_license(app: tauri::AppHandle) {
    show_license(app);
}

#[tauri::command]
fn open_buy(app: tauri::AppHandle) {
    let _ = app.opener().open_url(BUY_URL, None::<&str>);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![set_interactive, get_geometry, open_license, open_buy])
        .setup(|app| {
            // Cover the whole primary screen with the transparent window.
            let win = app.get_webview_window("main").expect("main window missing");
            if let Ok(Some(monitor)) = win.primary_monitor() {
                let pos = monitor.position();
                let size = monitor.size();
                let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
                // One pixel short of full height so Windows does not treat it as exclusive fullscreen.
                let _ = win.set_size(PhysicalSize::new(size.width, size.height.saturating_sub(1)));
            }
            let _ = win.set_ignore_cursor_events(true);
            let _ = win.show();

            // The page cannot see the mouse while clicks pass through, so send it the cursor position.
            let poll = win.clone();
            std::thread::spawn(move || {
                let mut last = (f64::NAN, f64::NAN);
                loop {
                    std::thread::sleep(Duration::from_millis(16));
                    if let (Ok(cur), Ok(origin), Ok(scale)) =
                        (poll.cursor_position(), poll.outer_position(), poll.scale_factor())
                    {
                        let x = (cur.x - origin.x as f64) / scale;
                        let y = (cur.y - origin.y as f64) / scale;
                        if x != last.0 || y != last.1 {
                            last = (x, y);
                            let _ = poll.emit("cursor", serde_json::json!({ "x": x, "y": y }));
                        }
                    }
                }
            });

            // Tray menu: the only controls the app needs.
            let snow = CheckMenuItem::with_id(app, "snow", "Snow and snowballs", true, true, None::<&str>)?;
            let tree = CheckMenuItem::with_id(app, "tree", "Christmas tree", true, true, None::<&str>)?;
            let count = CheckMenuItem::with_id(app, "count", "New Year countdown", true, true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let enter = MenuItem::with_id(app, "license", "Enter license key...", true, None::<&str>)?;
            let buy = MenuItem::with_id(app, "buy", "Buy a license", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Frosty Desk", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&snow, &tree, &count, &sep, &enter, &buy, &quit])?;

            let mut tray = TrayIconBuilder::new()
                .tooltip("Frosty Desk")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    id @ ("snow" | "tree" | "count") => {
                        let _ = app.emit("toggle", id);
                    }
                    "license" => show_license(app.clone()),
                    "buy" => {
                        let _ = app.opener().open_url(BUY_URL, None::<&str>);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Frosty Desk");
}
