export type ProviderKind = "local" | "gemini" | "ollama";

export type Priority = 1 | 2 | 3 | 4;

export type ImportMode = "auto" | "extrair" | "distribuir";

export type RecurrenceRule =
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly"
  | "weekly:mon"
  | "weekly:tue"
  | "weekly:wed"
  | "weekly:thu"
  | "weekly:fri"
  | "weekly:sat"
  | "weekly:sun";

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export type TaskStatus = "todo" | "doing" | "done";

export type TaskBookGoalType = "pages" | "deadline";

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  due_date: string | null; // YYYY-MM-DD
  due_time: string | null; // HH:MM
  project_id: string | null;
  priority: Priority;
  recurrence: RecurrenceRule | null;
  completed: boolean;
  status?: TaskStatus;
  completed_at: string | null;
  subtasks: Subtask[];
  sort_order?: number;
  focused_minutes?: number;
  book_path?: string | null;
  book_auto_complete?: boolean;
  book_goal_type?: TaskBookGoalType | null;
  book_pages_target?: number | null;
  book_deadline?: string | null;
  book_days_of_week?: number[];
  created_at: string;
}

export interface ToggleTaskResult {
  task: Task;
  rescheduled_to: string | null; // YYYY-MM-DD se tarefa recorrente foi reagendada
}

export interface Project {
  id: string;
  name: string;
  color: string;
  created_at: string;
}

export type HabitFrequencyMode = "daily" | "weekdays" | "custom";

export type HabitMeasureType = "boolean" | "counter" | "duration" | "value";

export type HabitBookSyncMode = "any" | "book";

export interface Habit {
  id: string;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  frequency_mode: HabitFrequencyMode;
  days_of_week: number[]; // 0 = Seg .. 6 = Dom
  measure_type: HabitMeasureType;
  target: number | null;
  unit: string | null;
  reminder_time: string | null; // HH:MM
  logs: Record<string, number>; // YYYY-MM-DD -> valor
  sort_order?: number;
  book_sync_mode?: HabitBookSyncMode | null;
  book_path?: string | null;
  created_at: string;
}

export interface CreateHabitInput {
  name: string;
  description?: string | null;
  icon: string;
  color: string;
  frequency_mode: HabitFrequencyMode;
  days_of_week: number[];
  measure_type: HabitMeasureType;
  target?: number | null;
  unit?: string | null;
  reminder_time?: string | null;
  book_sync_mode?: HabitBookSyncMode | null;
  book_path?: string | null;
}

export interface BluePagesBook {
  title: string;
  current_page: number;
  total_pages: number;
  percent: number;
  pages_read_today: number;
  last_read_date: string;
}

export interface BluePagesSync {
  version: number;
  updated_at: string | null;
  books: Record<string, BluePagesBook>;
}

export interface InkSyncTask {
  id: string;
  text: string;
  source_note?: string | null;
  source_path?: string | null;
  created_at?: string | number | null;
  status: string;
}

export type ReadingGoalType = "daily" | "deadline";

export interface ReadingGoal {
  id: string;
  book_path: string;
  title: string | null;
  goal_type: ReadingGoalType;
  daily_pages: number | null;
  days_of_week: number[]; // 0 = Seg .. 6 = Dom
  deadline: string | null; // YYYY-MM-DD
  archived: boolean;
  created_at: string;
}

export interface CreateReadingGoalInput {
  book_path: string;
  title?: string | null;
  goal_type: ReadingGoalType;
  daily_pages?: number | null;
  days_of_week?: number[];
  deadline?: string | null;
}

export interface Store {
  projects: Project[];
  tasks: Task[];
  habits: Habit[];
  daily_order?: Record<string, string[]>;
  reading_goals?: ReadingGoal[];
}

export interface CreateTaskInput {
  title: string;
  notes?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  project_id?: string | null;
  priority?: Priority;
  recurrence?: RecurrenceRule | null;
  status?: TaskStatus;
  subtasks?: string[];
  book_path?: string | null;
  book_auto_complete?: boolean;
  book_goal_type?: TaskBookGoalType | null;
  book_pages_target?: number | null;
  book_deadline?: string | null;
  book_days_of_week?: number[];
}

export interface CreateProjectInput {
  name: string;
  color?: string | null;
}

export interface UpdateProjectInput {
  id: string;
  name: string;
  color?: string | null;
}

export interface ParsedTaskDraft {
  titulo: string;
  data: string | null;
  horario: string | null;
  prioridade: Priority;
  recorrencia?: RecurrenceRule | null;
  projeto?: string | null;
  subtarefas: string[];
}

export interface ParsedLongText {
  projeto_sugerido: string | null;
  tarefas: ParsedTaskDraft[];
}

export interface GeminiConfig {
  api_key: string;
  model: string;
}

export interface OllamaConfig {
  url: string;
  model: string;
}

export interface AppConfig {
  provider: ProviderKind;
  gemini: GeminiConfig;
  ollama: OllamaConfig;
  notifications_enabled: boolean;
  notify_habits: boolean;
  notify_tasks: boolean;
  notify_pomodoro: boolean;
  task_reminder_lead_minutes: number;
  minimize_to_tray: boolean;
  start_minimized: boolean;
  sound_enabled: boolean;
  blue_pages_binary?: string | null;
}
