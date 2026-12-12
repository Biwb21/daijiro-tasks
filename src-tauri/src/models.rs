use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Subtask {
    pub id: String,
    pub title: String,
    pub completed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub due_date: Option<String>, // YYYY-MM-DD
    #[serde(default)]
    pub due_time: Option<String>, // HH:MM
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default = "default_priority")]
    pub priority: u8, // 1 = alta, 2 = média, 3 = baixa, 4 = padrão
    #[serde(default)]
    pub recurrence: Option<String>,
    #[serde(default)]
    pub completed: bool,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub completed_at: Option<String>,
    #[serde(default)]
    pub subtasks: Vec<Subtask>,
    #[serde(default)]
    pub sort_order: i32,
    #[serde(default)]
    pub focused_minutes: u32,
    #[serde(default)]
    pub book_path: Option<String>,
    #[serde(default)]
    pub book_auto_complete: bool,
    #[serde(default)]
    pub book_goal_type: Option<String>, // "pages" | "deadline"
    #[serde(default)]
    pub book_pages_target: Option<u32>,
    #[serde(default)]
    pub book_deadline: Option<String>, // YYYY-MM-DD
    #[serde(default)]
    pub book_days_of_week: Vec<u8>, // 0 = Seg .. 6 = Dom
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub color: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Habit {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    pub icon: String,
    pub color: String,
    pub frequency_mode: String, // "daily" | "weekdays" | "custom"
    #[serde(default)]
    pub days_of_week: Vec<u8>, // 0 = Seg .. 6 = Dom
    pub measure_type: String, // "boolean" | "counter" | "duration" | "value"
    #[serde(default)]
    pub target: Option<f64>,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(default)]
    pub reminder_time: Option<String>, // "HH:MM"
    #[serde(default)]
    pub logs: HashMap<String, f64>, // "YYYY-MM-DD" -> valor do dia
    #[serde(default)]
    pub sort_order: i32,
    #[serde(default)]
    pub book_sync_mode: Option<String>, // "any" | "book"
    #[serde(default)]
    pub book_path: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReadingGoal {
    pub id: String,
    pub book_path: String,
    #[serde(default)]
    pub title: Option<String>,
    pub goal_type: String, // "daily" | "deadline"
    #[serde(default)]
    pub daily_pages: Option<u32>,
    #[serde(default)]
    pub days_of_week: Vec<u8>, // 0 = Seg .. 6 = Dom
    #[serde(default)]
    pub deadline: Option<String>, // YYYY-MM-DD
    #[serde(default)]
    pub archived: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateReadingGoalInput {
    pub book_path: String,
    #[serde(default)]
    pub title: Option<String>,
    pub goal_type: String,
    #[serde(default)]
    pub daily_pages: Option<u32>,
    #[serde(default)]
    pub days_of_week: Vec<u8>,
    #[serde(default)]
    pub deadline: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Store {
    #[serde(default)]
    pub projects: Vec<Project>,
    #[serde(default)]
    pub tasks: Vec<Task>,
    #[serde(default)]
    pub habits: Vec<Habit>,
    #[serde(default)]
    pub daily_order: HashMap<String, Vec<String>>,
    #[serde(default)]
    pub reading_goals: Vec<ReadingGoal>,
}

pub fn normalize_task_status(raw: &str, completed: bool) -> String {
    if completed {
        "done".to_string()
    } else {
        match raw.trim() {
            "doing" => "doing".to_string(),
            _ => "todo".to_string(),
        }
    }
}

impl Store {
    pub fn normalize_statuses(&mut self) {
        for task in &mut self.tasks {
            task.status = normalize_task_status(&task.status, task.completed);
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateHabitInput {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    pub icon: String,
    pub color: String,
    pub frequency_mode: String,
    #[serde(default)]
    pub days_of_week: Vec<u8>,
    pub measure_type: String,
    #[serde(default)]
    pub target: Option<f64>,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(default)]
    pub reminder_time: Option<String>,
    #[serde(default)]
    pub book_sync_mode: Option<String>,
    #[serde(default)]
    pub book_path: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateTaskInput {
    pub title: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub due_date: Option<String>,
    #[serde(default)]
    pub due_time: Option<String>,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default = "default_priority")]
    pub priority: u8,
    #[serde(default)]
    pub recurrence: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub subtasks: Vec<String>,
    #[serde(default)]
    pub book_path: Option<String>,
    #[serde(default)]
    pub book_auto_complete: bool,
    #[serde(default)]
    pub book_goal_type: Option<String>,
    #[serde(default)]
    pub book_pages_target: Option<u32>,
    #[serde(default)]
    pub book_deadline: Option<String>,
    #[serde(default)]
    pub book_days_of_week: Vec<u8>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ToggleTaskResult {
    pub task: Task,
    pub rescheduled_to: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateProjectInput {
    pub name: String,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateProjectInput {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub color: Option<String>,
}

/// Contrato de retorno do comando `parse_long_text`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedLongText {
    #[serde(default)]
    pub projeto_sugerido: Option<String>,
    #[serde(default)]
    pub tarefas: Vec<ParsedTaskDraft>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedTaskDraft {
    pub titulo: String,
    #[serde(default)]
    pub data: Option<String>,
    #[serde(default)]
    pub horario: Option<String>,
    #[serde(default = "default_priority")]
    pub prioridade: u8,
    #[serde(default)]
    pub recorrencia: Option<String>,
    #[serde(default)]
    pub subtarefas: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProviderKind {
    Local,
    Gemini,
    Ollama,
}

impl Default for ProviderKind {
    fn default() -> Self {
        Self::Local
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeminiConfig {
    #[serde(default)]
    pub api_key: String,
    #[serde(default = "default_gemini_model")]
    pub model: String,
}

impl Default for GeminiConfig {
    fn default() -> Self {
        Self {
            api_key: String::new(),
            model: default_gemini_model(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaConfig {
    #[serde(default = "default_ollama_url")]
    pub url: String,
    #[serde(default = "default_ollama_model")]
    pub model: String,
}

impl Default for OllamaConfig {
    fn default() -> Self {
        Self {
            url: default_ollama_url(),
            model: default_ollama_model(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    #[serde(default)]
    pub provider: ProviderKind,
    #[serde(default)]
    pub gemini: GeminiConfig,
    #[serde(default)]
    pub ollama: OllamaConfig,
    #[serde(default = "default_true")]
    pub notifications_enabled: bool,
    #[serde(default = "default_true")]
    pub notify_habits: bool,
    #[serde(default = "default_true")]
    pub notify_tasks: bool,
    #[serde(default = "default_true")]
    pub notify_pomodoro: bool,
    #[serde(default)]
    pub task_reminder_lead_minutes: u32,
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    #[serde(default)]
    pub start_minimized: bool,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default)]
    pub blue_pages_binary: Option<String>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            provider: ProviderKind::default(),
            gemini: GeminiConfig::default(),
            ollama: OllamaConfig::default(),
            notifications_enabled: true,
            notify_habits: true,
            notify_tasks: true,
            notify_pomodoro: true,
            task_reminder_lead_minutes: 0,
            minimize_to_tray: true,
            start_minimized: false,
            sound_enabled: true,
            blue_pages_binary: None,
        }
    }
}

fn default_true() -> bool {
    true
}

pub fn default_priority() -> u8 {
    4
}

fn default_gemini_model() -> String {
    "gemini-2.5-flash".to_string()
}

fn default_ollama_url() -> String {
    "http://localhost:11434/api/chat".to_string()
}

fn default_ollama_model() -> String {
    "llama3.2".to_string()
}
