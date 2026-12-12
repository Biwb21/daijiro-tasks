use std::collections::HashMap;

use chrono::{Datelike, Duration, Local, Months, NaiveDate, Utc, Weekday};
use tauri::AppHandle;
use uuid::Uuid;

use crate::error::AppError;
use crate::llm::{self, LongTextRequest};
use crate::models::{
    normalize_task_status, AppConfig, CreateHabitInput, CreateProjectInput,
    CreateReadingGoalInput, CreateTaskInput, Habit, ParsedLongText, Project, ReadingGoal, Store,
    Subtask, Task, ToggleTaskResult, UpdateProjectInput,
};
use crate::prompt::{
    build_long_text_prompt, normalize_date, normalize_recurrence, normalize_time,
    parse_long_text_response,
};
use crate::storage;

const PROJECT_PALETTE: &[&str] = &[
    "#8ea6cc", "#79a7e3", "#69c991", "#d9a857", "#e07a7a", "#a796d9", "#5fb8c7", "#d99564",
];

#[tauri::command]
pub fn load_config(app: AppHandle) -> Result<AppConfig, AppError> {
    storage::load_config(&app)
}

#[tauri::command]
pub fn save_config(app: AppHandle, config: AppConfig) -> Result<(), AppError> {
    storage::save_config(&app, &config)
}

#[tauri::command]
pub fn get_autostart_enabled(app: AppHandle) -> Result<bool, AppError> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch()
        .is_enabled()
        .map_err(|e| AppError::Storage(format!("Falha ao consultar autostart: {e}")))
}

#[tauri::command]
pub fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, AppError> {
    use tauri_plugin_autostart::ManagerExt;
    if enabled {
        app.autolaunch()
            .enable()
            .map_err(|e| AppError::Storage(format!("Falha ao ativar autostart: {e}")))?;
    } else {
        app.autolaunch()
            .disable()
            .map_err(|e| AppError::Storage(format!("Falha ao desativar autostart: {e}")))?;
    }
    app.autolaunch()
        .is_enabled()
        .map_err(|e| AppError::Storage(format!("Falha ao consultar autostart: {e}")))
}

#[tauri::command]
pub async fn test_connection(config: AppConfig) -> Result<String, AppError> {
    let provider = llm::create_provider(&config)?;
    provider.test_connection().await
}

#[tauri::command]
pub fn get_store(app: AppHandle) -> Result<Store, AppError> {
    storage::load_store(&app)
}

fn build_task_from_input(input: CreateTaskInput) -> Result<Task, AppError> {
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::Validation(
            "O título da tarefa não pode estar vazio.".to_string(),
        ));
    }

    let priority = match input.priority {
        1..=4 => input.priority,
        _ => 4,
    };

    let subtasks: Vec<Subtask> = input
        .subtasks
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(|t| Subtask {
            id: Uuid::new_v4().to_string(),
            title: t,
            completed: false,
        })
        .collect();

    let (
        book_path,
        book_auto_complete,
        book_goal_type,
        book_pages_target,
        book_deadline,
        book_days_of_week,
    ) = sanitize_task_book_fields(
        input.book_path,
        input.book_auto_complete,
        input.book_goal_type,
        input.book_pages_target,
        input.book_deadline,
        input.book_days_of_week,
    );

    Ok(Task {
        id: Uuid::new_v4().to_string(),
        title,
        notes: input
            .notes
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty()),
        due_date: normalize_date(input.due_date),
        due_time: normalize_time(input.due_time),
        project_id: input.project_id.filter(|p| !p.trim().is_empty()),
        priority,
        recurrence: normalize_recurrence(input.recurrence),
        completed: false,
        status: match input.status.as_deref().map(str::trim) {
            Some("doing") => "doing".to_string(),
            _ => "todo".to_string(),
        },
        completed_at: None,
        subtasks,
        sort_order: 0,
        focused_minutes: 0,
        book_path,
        book_auto_complete,
        book_goal_type,
        book_pages_target,
        book_deadline,
        book_days_of_week,
        created_at: Utc::now().to_rfc3339(),
    })
}

fn sanitize_task_book_fields(
    book_path: Option<String>,
    book_auto_complete: bool,
    book_goal_type: Option<String>,
    book_pages_target: Option<u32>,
    book_deadline: Option<String>,
    book_days_of_week: Vec<u8>,
) -> (
    Option<String>,
    bool,
    Option<String>,
    Option<u32>,
    Option<String>,
    Vec<u8>,
) {
    let clean_path = book_path
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());

    if clean_path.is_none() {
        return (None, false, None, None, None, Vec::new());
    }

    let clean_goal_type = match book_goal_type.as_deref().map(str::trim) {
        Some("pages") => Some("pages".to_string()),
        Some("deadline") => Some("deadline".to_string()),
        _ => None,
    };

    let clean_pages = match clean_goal_type.as_deref() {
        Some("pages") => Some(book_pages_target.filter(|v| *v >= 1).unwrap_or(15)),
        _ => book_pages_target.filter(|v| *v >= 1),
    };

    let clean_deadline = match clean_goal_type.as_deref() {
        Some("deadline") => normalize_date(book_deadline),
        _ => None,
    };

    let mut clean_days: Vec<u8> = book_days_of_week.into_iter().filter(|d| *d <= 6).collect();
    clean_days.sort_unstable();
    clean_days.dedup();

    (
        clean_path,
        book_auto_complete,
        clean_goal_type,
        clean_pages,
        clean_deadline,
        clean_days,
    )
}

#[tauri::command]
pub fn create_task(app: AppHandle, input: CreateTaskInput) -> Result<Task, AppError> {
    let mut store = storage::load_store(&app)?;
    let mut task = build_task_from_input(input)?;
    let next_order = store.tasks.iter().map(|t| t.sort_order).max().unwrap_or(0) + 1;
    task.sort_order = next_order;
    store.tasks.push(task.clone());
    storage::save_store(&app, &store)?;
    Ok(task)
}

#[tauri::command]
pub fn create_tasks_batch(
    app: AppHandle,
    inputs: Vec<CreateTaskInput>,
) -> Result<Vec<Task>, AppError> {
    if inputs.is_empty() {
        return Ok(Vec::new());
    }
    let mut store = storage::load_store(&app)?;
    let mut next_order = store.tasks.iter().map(|t| t.sort_order).max().unwrap_or(0) + 1;
    let mut created = Vec::with_capacity(inputs.len());
    for input in inputs {
        let mut task = build_task_from_input(input)?;
        task.sort_order = next_order;
        next_order += 1;
        store.tasks.push(task.clone());
        created.push(task);
    }
    storage::save_store(&app, &store)?;
    Ok(created)
}

#[tauri::command]
pub fn update_task(app: AppHandle, mut task: Task) -> Result<Task, AppError> {
    task.title = task.title.trim().to_string();
    if task.title.is_empty() {
        return Err(AppError::Validation(
            "O título da tarefa não pode estar vazio.".to_string(),
        ));
    }
    task.due_date = normalize_date(task.due_date);
    task.due_time = normalize_time(task.due_time);
    task.priority = match task.priority {
        1..=4 => task.priority,
        _ => 4,
    };
    task.recurrence = normalize_recurrence(task.recurrence);
    task.status = normalize_task_status(&task.status, task.completed);
    task.notes = task
        .notes
        .map(|n| n.trim().to_string())
        .filter(|n| !n.is_empty());
    let (
        book_path,
        book_auto_complete,
        book_goal_type,
        book_pages_target,
        book_deadline,
        book_days_of_week,
    ) = sanitize_task_book_fields(
        task.book_path,
        task.book_auto_complete,
        task.book_goal_type,
        task.book_pages_target,
        task.book_deadline,
        task.book_days_of_week,
    );
    task.book_path = book_path;
    task.book_auto_complete = book_auto_complete;
    task.book_goal_type = book_goal_type;
    task.book_pages_target = book_pages_target;
    task.book_deadline = book_deadline;
    task.book_days_of_week = book_days_of_week;

    let mut store = storage::load_store(&app)?;
    let slot = store
        .tasks
        .iter_mut()
        .find(|t| t.id == task.id)
        .ok_or_else(|| AppError::Validation("Tarefa não encontrada.".to_string()))?;
    *slot = task.clone();
    storage::save_store(&app, &store)?;
    Ok(task)
}

#[tauri::command]
pub fn delete_task(app: AppHandle, id: String) -> Result<(), AppError> {
    let mut store = storage::load_store(&app)?;
    store.tasks.retain(|t| t.id != id);
    let key = format!("task:{id}");
    for keys in store.daily_order.values_mut() {
        keys.retain(|k| k != &key);
    }
    store.daily_order.retain(|_, keys| !keys.is_empty());
    storage::save_store(&app, &store)?;
    Ok(())
}

fn compute_next_occurrence(base: NaiveDate, rule: &str) -> NaiveDate {
    match rule {
        "daily" => base + Duration::days(1),
        "weekdays" => {
            let mut next = base + Duration::days(1);
            while matches!(next.weekday(), Weekday::Sat | Weekday::Sun) {
                next += Duration::days(1);
            }
            next
        }
        "weekly" => base + Duration::days(7),
        "monthly" => base
            .checked_add_months(Months::new(1))
            .unwrap_or(base + Duration::days(30)),
        "weekly:mon" | "weekly:tue" | "weekly:wed" | "weekly:thu" | "weekly:fri"
        | "weekly:sat" | "weekly:sun" => {
            let target = match rule {
                "weekly:mon" => Weekday::Mon,
                "weekly:tue" => Weekday::Tue,
                "weekly:wed" => Weekday::Wed,
                "weekly:thu" => Weekday::Thu,
                "weekly:fri" => Weekday::Fri,
                "weekly:sat" => Weekday::Sat,
                _ => Weekday::Sun,
            };
            let base_num = base.weekday().num_days_from_monday() as i64;
            let target_num = target.num_days_from_monday() as i64;
            let mut delta = (target_num - base_num).rem_euclid(7);
            if delta == 0 {
                delta = 7;
            }
            base + Duration::days(delta)
        }
        _ => base + Duration::days(1),
    }
}

fn compute_next_occurrence_for_weekdays(base: NaiveDate, days: &[u8]) -> NaiveDate {
    for offset in 1..=7 {
        let candidate = base + Duration::days(offset);
        let dow = candidate.weekday().num_days_from_monday() as u8;
        if days.contains(&dow) {
            return candidate;
        }
    }
    base + Duration::days(1)
}

fn apply_task_completion(task: &mut Task) -> Option<String> {
    if task.recurrence.is_some() || !task.book_days_of_week.is_empty() {
        let today = Local::now().date_naive();
        let current_due = task
            .due_date
            .as_deref()
            .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok());
        // Usa a maior data entre a data da tarefa e hoje para evitar ficar presa no passado
        let base = match current_due {
            Some(d) if d >= today => d,
            _ => today,
        };
        let next_date = if !task.book_days_of_week.is_empty() {
            compute_next_occurrence_for_weekdays(base, &task.book_days_of_week)
        } else if let Some(rule) = task.recurrence.as_deref() {
            compute_next_occurrence(base, rule)
        } else {
            base + Duration::days(1)
        };
        let next_iso = next_date.format("%Y-%m-%d").to_string();

        task.due_date = Some(next_iso.clone());
        task.completed = false;
        task.status = "todo".to_string();
        task.completed_at = None;
        for sub in &mut task.subtasks {
            sub.completed = false;
        }
        Some(next_iso)
    } else {
        task.completed = true;
        task.status = "done".to_string();
        task.completed_at = Some(Utc::now().to_rfc3339());
        None
    }
}

#[tauri::command]
pub fn toggle_task(app: AppHandle, id: String) -> Result<ToggleTaskResult, AppError> {
    let mut store = storage::load_store(&app)?;
    let task = store
        .tasks
        .iter_mut()
        .find(|t| t.id == id)
        .ok_or_else(|| AppError::Validation("Tarefa não encontrada.".to_string()))?;

    let rescheduled_to = if !task.completed {
        apply_task_completion(task)
    } else {
        task.completed = false;
        task.status = "todo".to_string();
        task.completed_at = None;
        None
    };

    let updated = task.clone();
    storage::save_store(&app, &store)?;
    Ok(ToggleTaskResult {
        task: updated,
        rescheduled_to,
    })
}

#[tauri::command]
pub fn move_task_status(
    app: AppHandle,
    task_id: String,
    new_status: String,
    ordered_ids: Vec<String>,
) -> Result<ToggleTaskResult, AppError> {
    let clean_status = match new_status.trim() {
        "todo" => "todo",
        "doing" => "doing",
        "done" => "done",
        _ => {
            return Err(AppError::Validation(
                "Status inválido. Use 'todo', 'doing' ou 'done'.".to_string(),
            ))
        }
    };

    let mut store = storage::load_store(&app)?;
    let idx = store
        .tasks
        .iter()
        .position(|t| t.id == task_id)
        .ok_or_else(|| AppError::Validation("Tarefa não encontrada.".to_string()))?;

    let rescheduled_to = match clean_status {
        "done" => {
            if !store.tasks[idx].completed {
                apply_task_completion(&mut store.tasks[idx])
            } else {
                store.tasks[idx].status = "done".to_string();
                None
            }
        }
        "doing" => {
            store.tasks[idx].completed = false;
            store.tasks[idx].completed_at = None;
            store.tasks[idx].status = "doing".to_string();
            None
        }
        _ => {
            store.tasks[idx].completed = false;
            store.tasks[idx].completed_at = None;
            store.tasks[idx].status = "todo".to_string();
            None
        }
    };

    let updated = store.tasks[idx].clone();

    if !ordered_ids.is_empty() {
        let order_map: HashMap<String, i32> = ordered_ids
            .into_iter()
            .enumerate()
            .map(|(i, id)| (id, (i + 1) as i32))
            .collect();
        for task in &mut store.tasks {
            if let Some(&ord) = order_map.get(&task.id) {
                task.sort_order = ord;
            }
        }
    }

    storage::save_store(&app, &store)?;
    Ok(ToggleTaskResult {
        task: updated,
        rescheduled_to,
    })
}

#[tauri::command]
pub fn reschedule_task(
    app: AppHandle,
    task_id: String,
    new_date: Option<String>,
) -> Result<Task, AppError> {
    let mut store = storage::load_store(&app)?;
    let normalized = normalize_date(new_date);
    let prev_date: Option<String>;
    let updated: Task;

    {
        let task = store
            .tasks
            .iter_mut()
            .find(|t| t.id == task_id)
            .ok_or_else(|| AppError::Validation("Tarefa não encontrada.".to_string()))?;

        prev_date = task.due_date.clone();
        task.due_date = normalized.clone();
        updated = task.clone();
    }

    if prev_date != normalized {
        if let Some(old_date) = prev_date {
            let key = format!("task:{task_id}");
            if let Some(keys) = store.daily_order.get_mut(&old_date) {
                keys.retain(|k| k != &key);
                if keys.is_empty() {
                    store.daily_order.remove(&old_date);
                }
            }
        }
    }

    storage::save_store(&app, &store)?;
    Ok(updated)
}

#[tauri::command]
pub fn clear_completed_tasks(app: AppHandle) -> Result<usize, AppError> {
    let mut store = storage::load_store(&app)?;
    let removed_keys: std::collections::HashSet<String> = store
        .tasks
        .iter()
        .filter(|t| t.completed)
        .map(|t| format!("task:{}", t.id))
        .collect();
    let before = store.tasks.len();
    store.tasks.retain(|t| !t.completed);
    let removed = before.saturating_sub(store.tasks.len());
    if !removed_keys.is_empty() {
        for keys in store.daily_order.values_mut() {
            keys.retain(|k| !removed_keys.contains(k));
        }
        store.daily_order.retain(|_, keys| !keys.is_empty());
    }
    storage::save_store(&app, &store)?;
    Ok(removed)
}

#[tauri::command]
pub fn create_project(app: AppHandle, input: CreateProjectInput) -> Result<Project, AppError> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::Validation(
            "O nome do projeto não pode estar vazio.".to_string(),
        ));
    }

    let mut store = storage::load_store(&app)?;
    if let Some(existing) = store
        .projects
        .iter()
        .find(|p| p.name.eq_ignore_ascii_case(&name))
    {
        return Ok(existing.clone());
    }

    let color = input
        .color
        .map(|c| c.trim().to_string())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| {
            PROJECT_PALETTE[store.projects.len() % PROJECT_PALETTE.len()].to_string()
        });

    let project = Project {
        id: Uuid::new_v4().to_string(),
        name,
        color,
        created_at: Utc::now().to_rfc3339(),
    };
    store.projects.push(project.clone());
    storage::save_store(&app, &store)?;
    Ok(project)
}

#[tauri::command]
pub fn update_project(app: AppHandle, input: UpdateProjectInput) -> Result<Project, AppError> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::Validation(
            "O nome do projeto não pode estar vazio.".to_string(),
        ));
    }

    let mut store = storage::load_store(&app)?;
    let project = store
        .projects
        .iter_mut()
        .find(|p| p.id == input.id)
        .ok_or_else(|| AppError::Validation("Projeto não encontrado.".to_string()))?;

    project.name = name;
    if let Some(color) = input.color.filter(|c| !c.trim().is_empty()) {
        project.color = color;
    }

    let updated = project.clone();
    storage::save_store(&app, &store)?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_project(app: AppHandle, id: String) -> Result<(), AppError> {
    let mut store = storage::load_store(&app)?;
    store.projects.retain(|p| p.id != id);
    for task in &mut store.tasks {
        if task.project_id.as_deref() == Some(id.as_str()) {
            task.project_id = None;
        }
    }
    storage::save_store(&app, &store)?;
    Ok(())
}

fn sanitize_habit_fields(
    name: String,
    description: Option<String>,
    icon: String,
    color: String,
    frequency_mode: String,
    days_of_week: Vec<u8>,
    measure_type: String,
    target: Option<f64>,
    unit: Option<String>,
    reminder_time: Option<String>,
) -> Result<
    (
        String,
        Option<String>,
        String,
        String,
        String,
        Vec<u8>,
        String,
        Option<f64>,
        Option<String>,
        Option<String>,
    ),
    AppError,
> {
    let clean_name = name.trim().to_string();
    if clean_name.is_empty() {
        return Err(AppError::Validation(
            "O nome do hábito não pode estar vazio.".to_string(),
        ));
    }

    let clean_desc = description
        .map(|d| d.trim().to_string())
        .filter(|d| !d.is_empty());

    let clean_icon = {
        let ic = icon.trim();
        if ic.is_empty() {
            "check".to_string()
        } else {
            ic.to_string()
        }
    };

    let clean_color = {
        let c = color.trim();
        if c.is_empty() {
            "#62b882".to_string()
        } else {
            c.to_string()
        }
    };

    let clean_freq = match frequency_mode.trim().to_lowercase().as_str() {
        "daily" => "daily".to_string(),
        "weekdays" => "weekdays".to_string(),
        _ => "custom".to_string(),
    };

    let mut clean_days: Vec<u8> = match clean_freq.as_str() {
        "daily" => vec![0, 1, 2, 3, 4, 5, 6],
        "weekdays" => vec![0, 1, 2, 3, 4],
        _ => days_of_week.into_iter().filter(|d| *d <= 6).collect(),
    };
    clean_days.sort_unstable();
    clean_days.dedup();
    if clean_days.is_empty() {
        clean_days = vec![0, 1, 2, 3, 4, 5, 6];
    }

    let clean_measure = match measure_type.trim().to_lowercase().as_str() {
        "counter" => "counter".to_string(),
        "duration" => "duration".to_string(),
        "value" => "value".to_string(),
        _ => "boolean".to_string(),
    };

    let clean_target = match clean_measure.as_str() {
        "boolean" => Some(1.0),
        "counter" => Some(
            target
                .filter(|v| v.is_finite() && *v > 0.0)
                .unwrap_or(3.0),
        ),
        "duration" => Some(
            target
                .filter(|v| v.is_finite() && *v > 0.0)
                .unwrap_or(30.0),
        ),
        "value" => Some(
            target
                .filter(|v| v.is_finite() && *v > 0.0)
                .unwrap_or(1.0),
        ),
        _ => Some(1.0),
    };

    let clean_unit = match clean_measure.as_str() {
        "duration" => Some(
            unit.map(|u| u.trim().to_string())
                .filter(|u| !u.is_empty())
                .unwrap_or_else(|| "min".to_string()),
        ),
        "value" => unit
            .map(|u| u.trim().to_string())
            .filter(|u| !u.is_empty()),
        _ => None,
    };

    let clean_reminder = normalize_time(reminder_time);

    Ok((
        clean_name,
        clean_desc,
        clean_icon,
        clean_color,
        clean_freq,
        clean_days,
        clean_measure,
        clean_target,
        clean_unit,
        clean_reminder,
    ))
}

fn normalize_book_sync(
    mode: Option<String>,
    path: Option<String>,
) -> (Option<String>, Option<String>) {
    let clean_path = path
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    match mode.as_deref().map(str::trim) {
        Some("any") => (Some("any".to_string()), None),
        Some("book") => match clean_path {
            Some(p) => (Some("book".to_string()), Some(p)),
            None => (None, None),
        },
        _ => (None, None),
    }
}

#[tauri::command]
pub fn create_habit(app: AppHandle, input: CreateHabitInput) -> Result<Habit, AppError> {
    let (
        name,
        description,
        icon,
        color,
        frequency_mode,
        days_of_week,
        measure_type,
        target,
        unit,
        reminder_time,
    ) = sanitize_habit_fields(
        input.name,
        input.description,
        input.icon,
        input.color,
        input.frequency_mode,
        input.days_of_week,
        input.measure_type,
        input.target,
        input.unit,
        input.reminder_time,
    )?;

    let (book_sync_mode, book_path) =
        normalize_book_sync(input.book_sync_mode, input.book_path);

    let mut store = storage::load_store(&app)?;
    let next_order = store.habits.iter().map(|h| h.sort_order).max().unwrap_or(0) + 1;
    let habit = Habit {
        id: Uuid::new_v4().to_string(),
        name,
        description,
        icon,
        color,
        frequency_mode,
        days_of_week,
        measure_type,
        target,
        unit,
        reminder_time,
        logs: HashMap::new(),
        sort_order: next_order,
        book_sync_mode,
        book_path,
        created_at: Utc::now().to_rfc3339(),
    };
    store.habits.push(habit.clone());
    storage::save_store(&app, &store)?;
    Ok(habit)
}

#[tauri::command]
pub fn update_habit(app: AppHandle, habit: Habit) -> Result<Habit, AppError> {
    let (
        name,
        description,
        icon,
        color,
        frequency_mode,
        days_of_week,
        measure_type,
        target,
        unit,
        reminder_time,
    ) = sanitize_habit_fields(
        habit.name,
        habit.description,
        habit.icon,
        habit.color,
        habit.frequency_mode,
        habit.days_of_week,
        habit.measure_type,
        habit.target,
        habit.unit,
        habit.reminder_time,
    )?;

    let (book_sync_mode, book_path) =
        normalize_book_sync(habit.book_sync_mode, habit.book_path);

    let mut store = storage::load_store(&app)?;
    let slot = store
        .habits
        .iter_mut()
        .find(|h| h.id == habit.id)
        .ok_or_else(|| AppError::Validation("Hábito não encontrado.".to_string()))?;

    slot.name = name;
    slot.description = description;
    slot.icon = icon;
    slot.color = color;
    slot.frequency_mode = frequency_mode;
    slot.days_of_week = days_of_week;
    slot.measure_type = measure_type;
    slot.target = target;
    slot.unit = unit;
    slot.reminder_time = reminder_time;
    slot.book_sync_mode = book_sync_mode;
    slot.book_path = book_path;

    let updated = slot.clone();
    storage::save_store(&app, &store)?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_habit(app: AppHandle, id: String) -> Result<(), AppError> {
    let mut store = storage::load_store(&app)?;
    store.habits.retain(|h| h.id != id);
    let key = format!("habit:{id}");
    for keys in store.daily_order.values_mut() {
        keys.retain(|k| k != &key);
    }
    store.daily_order.retain(|_, keys| !keys.is_empty());
    storage::save_store(&app, &store)?;
    Ok(())
}

#[tauri::command]
pub fn reorder_daily_items(
    app: AppHandle,
    date: String,
    ordered_keys: Vec<String>,
) -> Result<(), AppError> {
    let clean_date = normalize_date(Some(date)).ok_or_else(|| {
        AppError::Validation("Data inválida para ordenação diária (use YYYY-MM-DD).".to_string())
    })?;

    let mut seen = std::collections::HashSet::new();
    let mut clean_keys = Vec::with_capacity(ordered_keys.len());
    for raw in ordered_keys {
        let trimmed = raw.trim().to_string();
        if !trimmed.is_empty() && seen.insert(trimmed.clone()) {
            clean_keys.push(trimmed);
        }
    }

    let mut store = storage::load_store(&app)?;
    if clean_keys.is_empty() {
        store.daily_order.remove(&clean_date);
    } else {
        store.daily_order.insert(clean_date, clean_keys);
    }
    storage::save_store(&app, &store)?;
    Ok(())
}

#[tauri::command]
pub fn reorder_tasks(app: AppHandle, ordered_ids: Vec<String>) -> Result<(), AppError> {
    let mut store = storage::load_store(&app)?;
    let order_map: HashMap<String, i32> = ordered_ids
        .into_iter()
        .enumerate()
        .map(|(idx, id)| (id, (idx + 1) as i32))
        .collect();
    for task in &mut store.tasks {
        if let Some(&ord) = order_map.get(&task.id) {
            task.sort_order = ord;
        }
    }
    storage::save_store(&app, &store)?;
    Ok(())
}

#[tauri::command]
pub fn reorder_habits(app: AppHandle, ordered_ids: Vec<String>) -> Result<(), AppError> {
    let mut store = storage::load_store(&app)?;
    let order_map: HashMap<String, i32> = ordered_ids
        .into_iter()
        .enumerate()
        .map(|(idx, id)| (id, (idx + 1) as i32))
        .collect();
    for habit in &mut store.habits {
        if let Some(&ord) = order_map.get(&habit.id) {
            habit.sort_order = ord;
        }
    }
    store.habits.sort_by_key(|h| h.sort_order);
    storage::save_store(&app, &store)?;
    Ok(())
}

#[tauri::command]
pub fn add_task_focus_minutes(
    app: AppHandle,
    task_id: String,
    minutes: u32,
) -> Result<Task, AppError> {
    let mut store = storage::load_store(&app)?;
    let task = store
        .tasks
        .iter_mut()
        .find(|t| t.id == task_id)
        .ok_or_else(|| AppError::Validation("Tarefa não encontrada.".to_string()))?;
    if minutes > 0 {
        task.focused_minutes = task.focused_minutes.saturating_add(minutes);
    }
    let updated = task.clone();
    storage::save_store(&app, &store)?;
    Ok(updated)
}

#[tauri::command]
pub fn log_habit(
    app: AppHandle,
    habit_id: String,
    date: String,
    value: f64,
) -> Result<Habit, AppError> {
    let clean_date = normalize_date(Some(date)).ok_or_else(|| {
        AppError::Validation("Data inválida para registro de hábito (use YYYY-MM-DD).".to_string())
    })?;

    if !value.is_finite() {
        return Err(AppError::Validation(
            "Valor numérico inválido para o hábito.".to_string(),
        ));
    }

    let mut store = storage::load_store(&app)?;
    let habit = store
        .habits
        .iter_mut()
        .find(|h| h.id == habit_id)
        .ok_or_else(|| AppError::Validation("Hábito não encontrado.".to_string()))?;

    if value <= 0.0 {
        habit.logs.remove(&clean_date);
    } else {
        let rounded = (value * 100.0).round() / 100.0;
        habit.logs.insert(clean_date, rounded);
    }

    let updated = habit.clone();
    storage::save_store(&app, &store)?;
    Ok(updated)
}

fn sanitize_reading_goal_fields(
    book_path: String,
    title: Option<String>,
    goal_type: String,
    daily_pages: Option<u32>,
    days_of_week: Vec<u8>,
    deadline: Option<String>,
) -> Result<
    (
        String,
        Option<String>,
        String,
        Option<u32>,
        Vec<u8>,
        Option<String>,
    ),
    AppError,
> {
    let clean_path = book_path.trim().to_string();
    if clean_path.is_empty() {
        return Err(AppError::Validation(
            "Informe o caminho do livro antes de salvar a meta.".to_string(),
        ));
    }

    let clean_title = title
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty());

    let clean_type = match goal_type.trim() {
        "deadline" => "deadline".to_string(),
        _ => "daily".to_string(),
    };

    if clean_type == "deadline" {
        let clean_deadline = normalize_date(deadline).ok_or_else(|| {
            AppError::Validation(
                "Informe uma data limite válida para a meta por prazo (YYYY-MM-DD).".to_string(),
            )
        })?;
        return Ok((
            clean_path,
            clean_title,
            clean_type,
            None,
            Vec::new(),
            Some(clean_deadline),
        ));
    }

    let pages = match daily_pages {
        Some(0) => {
            return Err(AppError::Validation(
                "A meta diária deve ser de pelo menos 1 página.".to_string(),
            ));
        }
        Some(v) => v,
        None => 15,
    };

    let mut clean_days: Vec<u8> = days_of_week.into_iter().filter(|d| *d <= 6).collect();
    clean_days.sort_unstable();
    clean_days.dedup();
    if clean_days.is_empty() {
        clean_days = vec![0, 1, 2, 3, 4, 5, 6];
    }

    Ok((
        clean_path,
        clean_title,
        clean_type,
        Some(pages),
        clean_days,
        None,
    ))
}

#[tauri::command]
pub fn create_reading_goal(
    app: AppHandle,
    input: CreateReadingGoalInput,
) -> Result<ReadingGoal, AppError> {
    let (book_path, title, goal_type, daily_pages, days_of_week, deadline) =
        sanitize_reading_goal_fields(
            input.book_path,
            input.title,
            input.goal_type,
            input.daily_pages,
            input.days_of_week,
            input.deadline,
        )?;

    let mut store = storage::load_store(&app)?;
    let goal = ReadingGoal {
        id: Uuid::new_v4().to_string(),
        book_path,
        title,
        goal_type,
        daily_pages,
        days_of_week,
        deadline,
        archived: false,
        created_at: Utc::now().to_rfc3339(),
    };
    store.reading_goals.push(goal.clone());
    storage::save_store(&app, &store)?;
    Ok(goal)
}

#[tauri::command]
pub fn update_reading_goal(app: AppHandle, goal: ReadingGoal) -> Result<ReadingGoal, AppError> {
    let (book_path, title, goal_type, daily_pages, days_of_week, deadline) =
        sanitize_reading_goal_fields(
            goal.book_path,
            goal.title,
            goal.goal_type,
            goal.daily_pages,
            goal.days_of_week,
            goal.deadline,
        )?;

    let mut store = storage::load_store(&app)?;
    let slot = store
        .reading_goals
        .iter_mut()
        .find(|g| g.id == goal.id)
        .ok_or_else(|| AppError::Validation("Meta de leitura não encontrada.".to_string()))?;

    slot.book_path = book_path;
    slot.title = title;
    slot.goal_type = goal_type;
    slot.daily_pages = daily_pages;
    slot.days_of_week = days_of_week;
    slot.deadline = deadline;
    slot.archived = goal.archived;

    let updated = slot.clone();
    storage::save_store(&app, &store)?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_reading_goal(app: AppHandle, id: String) -> Result<(), AppError> {
    let mut store = storage::load_store(&app)?;
    store.reading_goals.retain(|g| g.id != id);
    storage::save_store(&app, &store)?;
    Ok(())
}

#[tauri::command]
pub async fn parse_long_text(
    app: AppHandle,
    texto: String,
    modo: String,
    data_inicio: Option<String>,
    destino: String,
) -> Result<ParsedLongText, AppError> {
    let trimmed = texto.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Cole ou digite um texto antes de interpretar.".to_string(),
        ));
    }

    let today = Local::now().date_naive();
    let start_date = match data_inicio.as_deref().map(str::trim) {
        Some(s) if !s.is_empty() => NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| {
            AppError::Validation("Data de início inválida. Use o formato YYYY-MM-DD.".to_string())
        })?,
        _ => today,
    };

    let config = storage::load_config(&app)?;
    let provider = llm::create_provider(&config)?;
    let system_prompt = build_long_text_prompt(&modo, today, start_date, &destino)?;

    let req = LongTextRequest {
        texto: trimmed.to_string(),
        modo,
        today,
        data_inicio: start_date,
        destino: destino.clone(),
        system_prompt,
    };

    let raw_response = provider.parse_long_text(&req).await?;
    parse_long_text_response(&raw_response, &destino)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).unwrap()
    }

    #[test]
    fn computes_next_recurrence_dates() {
        // Sexta 2026-12-11 -> weekdays pula para segunda 2026-12-14
        assert_eq!(
            compute_next_occurrence(d(2026, 12, 11), "weekdays"),
            d(2026, 12, 14)
        );
        // Daily
        assert_eq!(
            compute_next_occurrence(d(2026, 12, 6), "daily"),
            d(2026, 12, 7)
        );
        // Weekly on Monday -> next Monday
        assert_eq!(
            compute_next_occurrence(d(2026, 12, 7), "weekly:mon"),
            d(2026, 12, 14)
        );
        // Monthly end-of-month clamping (Jan 31 -> Feb 28)
        assert_eq!(
            compute_next_occurrence(d(2026, 1, 31), "monthly"),
            d(2026, 2, 28)
        );
    }

    #[test]
    fn legacy_store_json_without_habits_or_order_loads_cleanly() {
        let legacy_json = r#"{"projects":[],"tasks":[{"id":"t1","title":"Antiga","created_at":"2026-01-01T00:00:00Z"},{"id":"t2","title":"Feita","completed":true,"created_at":"2026-01-01T00:00:00Z"}]}"#;
        let mut parsed: Store = serde_json::from_str(legacy_json).expect("legacy store must parse");
        parsed.normalize_statuses();
        assert!(parsed.habits.is_empty());
        assert!(parsed.daily_order.is_empty());
        assert!(parsed.reading_goals.is_empty());
        assert_eq!(parsed.tasks[0].sort_order, 0);
        assert_eq!(parsed.tasks[0].focused_minutes, 0);
        assert_eq!(parsed.tasks[0].status, "todo");
        assert_eq!(parsed.tasks[1].status, "done");
        assert!(parsed.tasks[0].book_goal_type.is_none());
        assert!(parsed.tasks[0].book_days_of_week.is_empty());
    }

    #[test]
    fn computes_next_occurrence_for_custom_reading_weekdays() {
        // Sexta 2026-12-11 com dias Seg(0), Qua(2), Sex(4) -> avança para Segunda 2026-12-14
        assert_eq!(
            compute_next_occurrence_for_weekdays(d(2026, 12, 11), &[0, 2, 4]),
            d(2026, 12, 14)
        );
    }
}
