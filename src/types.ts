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
}

export interface Store {
  projects: Project[];
  tasks: Task[];
  habits: Habit[];
  daily_order?: Record<string, string[]>;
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
}
