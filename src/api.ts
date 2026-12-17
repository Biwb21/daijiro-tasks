import { invoke } from "@tauri-apps/api/core";
import type {
  AppConfig,
  BluePagesSync,
  CreateHabitInput,
  CreateProjectInput,
  CreateReadingGoalInput,
  CreateTaskInput,
  Habit,
  ImportMode,
  InkSyncTask,
  ParsedLongText,
  Project,
  ReadingGoal,
  Store,
  Task,
  ToggleTaskResult,
  UpdateProjectInput,
} from "./types";

export async function loadConfig(): Promise<AppConfig> {
  return invoke<AppConfig>("load_config");
}

export async function saveConfig(config: AppConfig): Promise<void> {
  return invoke<void>("save_config", { config });
}

export async function testConnection(config: AppConfig): Promise<string> {
  return invoke<string>("test_connection", { config });
}

export async function getStore(): Promise<Store> {
  return invoke<Store>("get_store");
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  return invoke<Task>("create_task", { input });
}

export async function createTasksBatch(
  inputs: CreateTaskInput[]
): Promise<Task[]> {
  return invoke<Task[]>("create_tasks_batch", { inputs });
}

export async function updateTask(task: Task): Promise<Task> {
  return invoke<Task>("update_task", { task });
}

export async function deleteTask(id: string): Promise<void> {
  return invoke<void>("delete_task", { id });
}

export async function toggleTask(id: string): Promise<ToggleTaskResult> {
  return invoke<ToggleTaskResult>("toggle_task", { id });
}

export async function clearCompletedTasks(): Promise<number> {
  return invoke<number>("clear_completed_tasks");
}

export async function createProject(
  input: CreateProjectInput
): Promise<Project> {
  return invoke<Project>("create_project", { input });
}

export async function updateProject(
  input: UpdateProjectInput
): Promise<Project> {
  return invoke<Project>("update_project", { input });
}

export async function deleteProject(id: string): Promise<void> {
  return invoke<void>("delete_project", { id });
}

export async function createHabit(input: CreateHabitInput): Promise<Habit> {
  return invoke<Habit>("create_habit", { input });
}

export async function updateHabit(habit: Habit): Promise<Habit> {
  return invoke<Habit>("update_habit", { habit });
}

export async function deleteHabit(id: string): Promise<void> {
  return invoke<void>("delete_habit", { id });
}

export async function logHabit(
  habitId: string,
  date: string,
  value: number
): Promise<Habit> {
  return invoke<Habit>("log_habit", { habitId, date, value });
}

export async function createReadingGoal(
  input: CreateReadingGoalInput
): Promise<ReadingGoal> {
  return invoke<ReadingGoal>("create_reading_goal", { input });
}

export async function updateReadingGoal(
  goal: ReadingGoal
): Promise<ReadingGoal> {
  return invoke<ReadingGoal>("update_reading_goal", { goal });
}

export async function deleteReadingGoal(id: string): Promise<void> {
  return invoke<void>("delete_reading_goal", { id });
}

export async function reorderDailyItems(
  date: string,
  orderedKeys: string[]
): Promise<void> {
  return invoke<void>("reorder_daily_items", { date, orderedKeys });
}

export async function reorderTasks(orderedIds: string[]): Promise<void> {
  return invoke<void>("reorder_tasks", { orderedIds });
}

export async function reorderHabits(orderedIds: string[]): Promise<void> {
  return invoke<void>("reorder_habits", { orderedIds });
}

export async function addTaskFocusMinutes(
  taskId: string,
  minutes: number
): Promise<Task> {
  return invoke<Task>("add_task_focus_minutes", { taskId, minutes });
}

export async function moveTaskStatus(
  taskId: string,
  newStatus: "todo" | "doing" | "done",
  orderedIds: string[]
): Promise<import("./types").ToggleTaskResult> {
  return invoke<import("./types").ToggleTaskResult>("move_task_status", {
    taskId,
    newStatus,
    orderedIds,
  });
}

export async function rescheduleTask(
  taskId: string,
  newDate: string | null
): Promise<Task> {
  return invoke<Task>("reschedule_task", { taskId, newDate });
}

export async function sendSystemNotificationNative(
  title: string,
  body: string
): Promise<void> {
  return invoke<void>("send_system_notification", { title, body });
}

export async function testSystemNotification(): Promise<void> {
  return invoke<void>("test_system_notification");
}

export async function getAutostartEnabled(): Promise<boolean> {
  return invoke<boolean>("get_autostart_enabled");
}

export async function setAutostartEnabled(enabled: boolean): Promise<boolean> {
  return invoke<boolean>("set_autostart_enabled", { enabled });
}

export async function isTrayAvailable(): Promise<boolean> {
  return invoke<boolean>("is_tray_available");
}

export type SoundKind =
  | "focus_complete"
  | "break_complete"
  | "task_done"
  | "pet"
  | "reminder";

export async function playSoundNative(kind: SoundKind): Promise<void> {
  return invoke<void>("play_sound", { kind });
}

export async function getReadingProgress(): Promise<BluePagesSync> {
  return invoke<BluePagesSync>("get_reading_progress");
}

export async function getPendingInkTasks(): Promise<InkSyncTask[]> {
  return invoke<InkSyncTask[]>("get_pending_ink_tasks");
}

export async function markInkTasksImported(ids: string[]): Promise<number> {
  return invoke<number>("mark_ink_tasks_imported", { ids });
}

export async function openInBluePages(
  filePath: string,
  page?: number | null,
  customBinary?: string | null
): Promise<void> {
  return invoke<void>("open_in_blue_pages", {
    filePath,
    page: page ?? null,
    customBinary: customBinary ?? null,
  });
}

export async function parseLongText(
  texto: string,
  modo: ImportMode,
  dataInicio: string | null,
  destino: string
): Promise<ParsedLongText> {
  return invoke<ParsedLongText>("parse_long_text", {
    texto,
    modo,
    dataInicio,
    destino,
  });
}
