use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WindowEvent};

mod audio;
mod blue_pages;
mod commands;
mod daijiro_ink;
mod error;
mod llm;
mod models;
mod notifications;
mod prompt;
mod storage;

pub struct TrayAvailability {
    pub available: bool,
}

#[tauri::command]
fn is_tray_available(state: tauri::State<'_, TrayAvailability>) -> bool {
    state.available
}

fn show_and_focus_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_and_focus_main(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .setup(|app| {
            let initial_config = storage::load_config(app.handle()).unwrap_or_default();
            let initial_store = storage::load_store(app.handle()).unwrap_or_default();
            app.manage(storage::AppRuntimeState::new(
                initial_config.clone(),
                initial_store,
            ));

            let app_handle_for_tray = app.handle();
            let tray_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> Result<(), Box<dyn std::error::Error>> {
                let open_item =
                    MenuItem::with_id(app_handle_for_tray, "tray_open", "Abrir Daijiro Tasks", true, None::<&str>)?;
                let focus_item =
                    MenuItem::with_id(app_handle_for_tray, "tray_focus", "Foco rápido", true, None::<&str>)?;
                let sep_item = PredefinedMenuItem::separator(app_handle_for_tray)?;
                let quit_item = MenuItem::with_id(app_handle_for_tray, "tray_quit", "Sair", true, None::<&str>)?;
                let menu = Menu::with_items(app_handle_for_tray, &[&open_item, &focus_item, &sep_item, &quit_item])?;

                let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                    .tooltip("Daijiro Tasks")
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "tray_open" => show_and_focus_main(app),
                        "tray_focus" => {
                            show_and_focus_main(app);
                            let _ = app.emit("tray-quick-focus", ());
                        }
                        "tray_quit" => app.exit(0),
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            if let Some(window) = app.get_webview_window("main") {
                                let visible = window.is_visible().unwrap_or(false);
                                let focused = window.is_focused().unwrap_or(false);
                                if visible && focused {
                                    let _ = window.hide();
                                } else {
                                    show_and_focus_main(app);
                                }
                            }
                        }
                    });

                if let Some(icon) = app_handle_for_tray.default_window_icon().cloned() {
                    tray_builder = tray_builder.icon(icon);
                }
                tray_builder.build(app_handle_for_tray)?;
                Ok(())
            }));

            let tray_available = match tray_result {
                Ok(Ok(())) => true,
                Ok(Err(err)) => {
                    eprintln!("[tray] Bandeja indisponível (erro ao inicializar): {err}");
                    false
                }
                Err(_) => {
                    eprintln!("[tray] Bandeja indisponível (panic capturado; verifique libayatana-appindicator).");
                    false
                }
            };
            app.manage(TrayAvailability {
                available: tray_available,
            });

            let launched_minimized = std::env::args().any(|arg| arg == "--minimized");
            if launched_minimized && initial_config.start_minimized && tray_available {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            } else if launched_minimized && !tray_available {
                show_and_focus_main(app.handle());
            }

            notifications::spawn_reminder_scheduler(app.handle().clone());
            blue_pages::spawn_watcher(app.handle().clone());
            daijiro_ink::spawn_watcher(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let minimize_to_tray = if let Some(rt) = app.try_state::<storage::AppRuntimeState>()
                {
                    rt.config
                        .lock()
                        .map(|g| g.minimize_to_tray)
                        .unwrap_or(true)
                } else {
                    storage::load_config(app)
                        .map(|c| c.minimize_to_tray)
                        .unwrap_or(true)
                };
                let tray_available = app
                    .try_state::<TrayAvailability>()
                    .map(|t| t.available)
                    .unwrap_or(false);
                if minimize_to_tray && tray_available {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::load_config,
            commands::save_config,
            commands::get_autostart_enabled,
            commands::set_autostart_enabled,
            is_tray_available,
            commands::test_connection,
            commands::get_store,
            commands::create_task,
            commands::create_tasks_batch,
            commands::update_task,
            commands::delete_task,
            commands::toggle_task,
            commands::clear_completed_tasks,
            commands::create_project,
            commands::update_project,
            commands::delete_project,
            commands::create_habit,
            commands::update_habit,
            commands::delete_habit,
            commands::log_habit,
            commands::create_reading_goal,
            commands::update_reading_goal,
            commands::delete_reading_goal,
            commands::reorder_daily_items,
            commands::reorder_tasks,
            commands::reorder_habits,
            commands::move_task_status,
            commands::reschedule_task,
            commands::add_task_focus_minutes,
            commands::parse_long_text,
            audio::play_sound,
            blue_pages::get_reading_progress,
            blue_pages::open_in_blue_pages,
            daijiro_ink::get_pending_ink_tasks,
            daijiro_ink::mark_ink_tasks_imported,
            notifications::send_system_notification,
            notifications::test_system_notification,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar Daijiro Tasks");
}
