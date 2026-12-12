use std::collections::HashSet;
use std::time::Duration as StdDuration;

use chrono::{Datelike, Local, Timelike};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::error::AppError;
use crate::models::{AppConfig, Habit, Store};
use crate::storage::{self, AppRuntimeState};

#[derive(Debug, Clone, Serialize)]
pub struct ReminderEventPayload {
    pub kind: String, // "habit" | "task"
    pub id: String,
    pub title: String,
    pub body: String,
}

pub fn send_native_notification(title: &str, body: &str) {
    #[cfg(target_os = "linux")]
    {
        if let Err(err) = notify_rust::Notification::new()
            .appname("Daijiro Tasks")
            .summary(title)
            .body(body)
            .icon("daijiro-tasks")
            .timeout(notify_rust::Timeout::Milliseconds(6000))
            .show()
        {
            eprintln!("[notifications] Falha ao enviar notificação nativa: {err}");
        }
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (title, body);
    }
}

fn read_current_config(app: &AppHandle) -> AppConfig {
    if let Some(rt) = app.try_state::<AppRuntimeState>() {
        if let Ok(guard) = rt.config.lock() {
            return guard.clone();
        }
    }
    storage::load_config(app).unwrap_or_default()
}

fn read_current_store(app: &AppHandle) -> Option<Store> {
    if let Some(rt) = app.try_state::<AppRuntimeState>() {
        if let Ok(guard) = rt.store.lock() {
            return Some(guard.clone());
        }
    }
    storage::load_store(app).ok()
}

#[tauri::command]
pub fn send_system_notification(
    app: AppHandle,
    title: String,
    body: String,
) -> Result<(), AppError> {
    let config = read_current_config(&app);
    if !config.notifications_enabled || !config.notify_pomodoro {
        return Ok(());
    }
    std::thread::spawn(move || {
        send_native_notification(&title, &body);
    });
    Ok(())
}

#[tauri::command]
pub fn test_system_notification() -> Result<(), AppError> {
    std::thread::spawn(|| {
        send_native_notification(
            "Daijiro Tasks",
            "Notificações do sistema ativadas! Daijiro está de olho nos seus horários.",
        );
    });
    Ok(())
}

pub fn parse_hhmm_minutes(raw: &str) -> Option<u32> {
    let trimmed = raw.trim();
    let (h_str, m_str) = trimmed.split_once(':')?;
    let h: u32 = h_str.parse().ok()?;
    let m: u32 = m_str.parse().ok()?;
    if h > 23 || m > 59 {
        return None;
    }
    Some(h * 60 + m)
}

pub fn compute_reminder_minute(due_minute: u32, lead_minutes: u32) -> u32 {
    due_minute.saturating_sub(lead_minutes.min(180))
}

pub fn is_within_trigger_window(now_minute: u32, trigger_minute: u32) -> bool {
    now_minute >= trigger_minute && now_minute <= trigger_minute.saturating_add(1)
}

fn format_habit_num(val: f64) -> String {
    if (val - val.round()).abs() < 1e-6 {
        format!("{}", val.round() as i64)
    } else {
        format!("{val:.1}")
    }
}

fn habit_goal(habit: &Habit) -> f64 {
    if habit.measure_type == "boolean" {
        1.0
    } else {
        habit.target.unwrap_or(1.0).max(0.0001)
    }
}

fn format_habit_reminder_body(habit: &Habit, logged: f64) -> String {
    if habit.measure_type == "boolean" {
        return "Lembrete do seu hábito de hoje.".to_string();
    }
    let goal = habit_goal(habit);
    let unit_suffix = match habit.unit.as_deref().map(str::trim) {
        Some(u) if !u.is_empty() => format!(" {u}"),
        _ if habit.measure_type == "duration" => " min".to_string(),
        _ => String::new(),
    };
    format!(
        "Hora de registrar hoje ({} / {}{})",
        format_habit_num(logged),
        format_habit_num(goal),
        unit_suffix
    )
}

fn process_due_reminders(app: &AppHandle, notified_keys: &mut HashSet<String>) {
    let config = read_current_config(app);
    if !config.notifications_enabled {
        return;
    }

    let Some(store) = read_current_store(app) else {
        return;
    };

    let now = Local::now();
    let today_iso = now.format("%Y-%m-%d").to_string();
    let today_dow = now.weekday().num_days_from_monday() as u8;
    let now_minute = now.hour() * 60 + now.minute();

    if config.notify_habits {
        for habit in &store.habits {
            let Some(ref reminder_hhmm) = habit.reminder_time else {
                continue;
            };
            if !habit.days_of_week.contains(&today_dow) {
                continue;
            }
            let Some(target_minute) = parse_hhmm_minutes(reminder_hhmm) else {
                continue;
            };
            if !is_within_trigger_window(now_minute, target_minute) {
                continue;
            }

            let logged = habit.logs.get(&today_iso).copied().unwrap_or(0.0);
            let goal = habit_goal(habit);
            if logged >= goal - 1e-9 {
                continue;
            }

            let key = format!("habit:{}:{}:{}", habit.id, today_iso, reminder_hhmm);
            if !notified_keys.insert(key) {
                continue;
            }

            let title = format!("Hábito: {}", habit.name);
            let body = format_habit_reminder_body(habit, logged);
            send_native_notification(&title, &body);
            if config.sound_enabled {
                crate::audio::play("reminder");
            } else {
                eprintln!("[daijiro-audio] Lembrete de hábito silenciado (sound_enabled = false).");
            }
            let _ = app.emit(
                "reminder-triggered",
                ReminderEventPayload {
                    kind: "habit".to_string(),
                    id: habit.id.clone(),
                    title,
                    body,
                },
            );
        }
    }

    if config.notify_tasks {
        let lead = config.task_reminder_lead_minutes.min(180);
        for task in &store.tasks {
            if task.completed || task.status == "done" {
                continue;
            }
            if task.due_date.as_deref() != Some(today_iso.as_str()) {
                continue;
            }
            let Some(ref due_hhmm) = task.due_time else {
                continue;
            };
            let Some(due_minute) = parse_hhmm_minutes(due_hhmm) else {
                continue;
            };
            let trigger_minute = compute_reminder_minute(due_minute, lead);
            if !is_within_trigger_window(now_minute, trigger_minute) {
                continue;
            }

            let key = format!("task:{}:{}:{}:{}", task.id, today_iso, due_hhmm, lead);
            if !notified_keys.insert(key) {
                continue;
            }

            let title = if lead > 0 {
                format!("Em {} min ({}): {}", lead, due_hhmm, task.title)
            } else {
                format!("Tarefa às {}: {}", due_hhmm, task.title)
            };

            let mut body_parts: Vec<String> = Vec::new();
            if let Some(ref pid) = task.project_id {
                if let Some(proj) = store.projects.iter().find(|p| &p.id == pid) {
                    body_parts.push(format!("#{}", proj.name));
                }
            }
            if (1..=3).contains(&task.priority) {
                body_parts.push(format!("P{}", task.priority));
            }
            let body = if body_parts.is_empty() {
                "Agendada para agora no Daijiro Tasks.".to_string()
            } else {
                body_parts.join(" · ")
            };

            send_native_notification(&title, &body);
            if config.sound_enabled {
                crate::audio::play("reminder");
            } else {
                eprintln!("[daijiro-audio] Lembrete de tarefa silenciado (sound_enabled = false).");
            }
            let _ = app.emit(
                "reminder-triggered",
                ReminderEventPayload {
                    kind: "task".to_string(),
                    id: task.id.clone(),
                    title,
                    body,
                },
            );
        }
    }
}

pub fn spawn_reminder_scheduler(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last_day = Local::now().format("%Y-%m-%d").to_string();
        let mut notified_keys: HashSet<String> = HashSet::new();

        loop {
            let current_day = Local::now().format("%Y-%m-%d").to_string();
            if current_day != last_day {
                notified_keys.clear();
                last_day = current_day;
            }

            process_due_reminders(&app, &mut notified_keys);
            std::thread::sleep(StdDuration::from_secs(20));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hhmm_and_lead_windows() {
        assert_eq!(parse_hhmm_minutes("08:30"), Some(510));
        assert_eq!(parse_hhmm_minutes("23:59"), Some(1439));
        assert_eq!(parse_hhmm_minutes("24:00"), None);
        assert_eq!(parse_hhmm_minutes("bad"), None);

        assert_eq!(compute_reminder_minute(840, 10), 830); // 14:00 - 10m = 13:50
        assert_eq!(compute_reminder_minute(5, 15), 0); // clamped safely at midnight

        assert!(is_within_trigger_window(830, 830));
        assert!(is_within_trigger_window(831, 830));
        assert!(!is_within_trigger_window(829, 830));
        assert!(!is_within_trigger_window(832, 830));
    }
}
