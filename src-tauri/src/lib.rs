mod commands;
mod error;
mod llm;
mod models;
mod prompt;
mod storage;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::load_config,
            commands::save_config,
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
            commands::reorder_daily_items,
            commands::reorder_tasks,
            commands::reorder_habits,
            commands::move_task_status,
            commands::reschedule_task,
            commands::add_task_focus_minutes,
            commands::parse_long_text,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar Daijiro Tasks");
}
