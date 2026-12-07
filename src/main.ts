import "@fontsource/vt323/400.css";
import "./styles.css";
import {
  clearCompletedTasks,
  createHabit,
  createProject,
  createTask,
  createTasksBatch,
  deleteHabit,
  deleteProject,
  deleteTask,
  getStore,
  loadConfig,
  logHabit,
  parseLongText,
  saveConfig,
  testConnection,
  toggleTask,
  updateHabit,
  updateProject,
  updateTask,
} from "./api";
import {
  computeHabitStreak,
  EXTRA_HABIT_ICONS,
  formatHabitFrequencyLabel,
  formatHabitNumber,
  getHabitGoal,
  getHabitValue,
  getLast7DaysCells,
  HABIT_COLORS,
  HABIT_WEEKDAY_LABELS,
  hexToRgba,
  isHabitCompletedOn,
  isHabitScheduledOn,
  PRIMARY_HABIT_ICONS,
  renderHabitIconSvg,
} from "./habitCatalog";
import {
  addDays,
  diffDaysISO,
  formatDateISO,
  formatHumanDate,
  formatMonthHeading,
  formatRecurrenceLabel,
  formatShortDDMM,
  formatUpcomingGroupTitle,
  getTodayISO,
  parseISODate,
  parseLocalBatchText,
  parseQuickTask,
  RECURRENCE_LABELS,
} from "./naturalParser";
import type {
  AppConfig,
  CreateHabitInput,
  CreateTaskInput,
  Habit,
  HabitFrequencyMode,
  HabitMeasureType,
  ImportMode,
  Priority,
  Project,
  ProviderKind,
  RecurrenceRule,
  Store,
  Task,
} from "./types";

type ActiveView =
  | { kind: "inbox" }
  | { kind: "today" }
  | { kind: "upcoming" }
  | { kind: "habits" }
  | { kind: "completed" }
  | { kind: "project"; projectId: string };

interface HabitDraftState {
  editingId: string | null;
  name: string;
  description: string;
  icon: string;
  color: string;
  frequency_mode: HabitFrequencyMode;
  days_of_week: number[];
  measure_type: HabitMeasureType;
  target: string;
  unit: string;
  reminder_time: string;
  showMoreIcons: boolean;
  saving: boolean;
  error: string | null;
}

interface PreviewDraftItem {
  key: string;
  included: boolean;
  titulo: string;
  data: string | null;
  horario: string | null;
  prioridade: Priority;
  recorrencia: RecurrenceRule | null;
  projeto: string | null;
  subtarefas: string[];
}

interface CustomSelectOption {
  value: string;
  label: string;
  dotColor?: string;
}

interface AppState {
  sidebarCollapsed: boolean;
  view: ActiveView;
  store: Store;

  // Typography preferences
  fontSize: number;
  fontFamily: "sans" | "mono";

  // Quick Add state
  quickInput: string;

  // Task UI state
  editingTaskId: string | null;
  expandedTaskId: string | null;
  confirmClearCompleted: boolean;

  // Project UI state
  addingProject: boolean;
  renamingProjectId: string | null;
  confirmDeleteProjectId: string | null;

  // Habits UI & Modal state
  todayHabitsCollapsed: boolean;
  editingHabitValueKey: string | null; // "${context}:${habitId}"
  confirmDeleteHabitId: string | null;
  habitModalOpen: boolean;
  habitDraft: HabitDraftState;
  activeReminderHabitId: string | null;

  // 2-step Long Text Import Modal state
  importOpen: boolean;
  importStep: 1 | 2;
  importText: string;
  importMode: ImportMode;
  importStartDate: string;
  importDestination: string; // "auto" | "inbox" | projectId
  importLoading: boolean;
  importError: string | null;
  importSuggestedProject: string | null;
  importCreateSuggestedProject: boolean;
  importDrafts: PreviewDraftItem[];
  importSaving: boolean;

  // Settings Modal state
  config: AppConfig;
  settingsOpen: boolean;
  draftConfig: AppConfig;
  showApiKey: boolean;
  isTesting: boolean;
  isSavingConfig: boolean;
  testResult: { ok: boolean; message: string } | null;

  // Custom dropdown state
  openDropdownId: string | null;

  toast: { message: string; kind: "info" | "success" | "error" } | null;
}

const DEFAULT_CONFIG: AppConfig = {
  provider: "local",
  gemini: {
    api_key: "",
    model: "gemini-2.5-flash",
  },
  ollama: {
    url: "http://localhost:11434/api/chat",
    model: "llama3.2",
  },
};

function loadSavedFontSize(): number {
  const raw = window.localStorage.getItem("daijiro_font_size");
  const parsed = raw ? Number.parseInt(raw, 10) : 14;
  return Number.isFinite(parsed) ? Math.min(20, Math.max(12, parsed)) : 14;
}

function loadSavedFontFamily(): "sans" | "mono" {
  return window.localStorage.getItem("daijiro_font_family") === "mono"
    ? "mono"
    : "sans";
}

function createDefaultHabitDraft(): HabitDraftState {
  return {
    editingId: null,
    name: "",
    description: "",
    icon: "book",
    color: "#62b882",
    frequency_mode: "daily",
    days_of_week: [0, 1, 2, 3, 4, 5, 6],
    measure_type: "boolean",
    target: "3",
    unit: "km",
    reminder_time: "",
    showMoreIcons: false,
    saving: false,
    error: null,
  };
}

const state: AppState = {
  sidebarCollapsed: false,
  view: { kind: "today" },
  store: { projects: [], tasks: [], habits: [] },

  fontSize: loadSavedFontSize(),
  fontFamily: loadSavedFontFamily(),

  quickInput: "",

  editingTaskId: null,
  expandedTaskId: null,
  confirmClearCompleted: false,

  addingProject: false,
  renamingProjectId: null,
  confirmDeleteProjectId: null,

  todayHabitsCollapsed: false,
  editingHabitValueKey: null,
  confirmDeleteHabitId: null,
  habitModalOpen: false,
  habitDraft: createDefaultHabitDraft(),
  activeReminderHabitId: null,

  importOpen: false,
  importStep: 1,
  importText: "",
  importMode: "auto",
  importStartDate: getTodayISO(),
  importDestination: "auto",
  importLoading: false,
  importError: null,
  importSuggestedProject: null,
  importCreateSuggestedProject: true,
  importDrafts: [],
  importSaving: false,

  config: structuredClone(DEFAULT_CONFIG),
  settingsOpen: false,
  draftConfig: structuredClone(DEFAULT_CONFIG),
  showApiKey: false,
  isTesting: false,
  isSavingConfig: false,
  testResult: null,

  openDropdownId: null,

  toast: null,
};

let toastTimer: number | null = null;
const notifiedHabitKeys = new Set<string>();
const appRoot = document.getElementById("app") as HTMLDivElement;

function applyTypographyPrefs(): void {
  document.documentElement.style.setProperty(
    "--doc-font-size",
    `${state.fontSize}px`
  );
  document.body.classList.toggle("font-mono-doc", state.fontFamily === "mono");
  window.localStorage.setItem("daijiro_font_size", String(state.fontSize));
  window.localStorage.setItem("daijiro_font_family", state.fontFamily);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return String(err);
}

function showToast(
  message: string,
  kind: "info" | "success" | "error" = "info"
): void {
  state.toast = { message, kind };
  renderToast();
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    renderToast();
  }, 3000);
}

function renderToast(): void {
  const existing = document.getElementById("app-toast");
  if (existing) existing.remove();
  if (!state.toast) return;
  const div = document.createElement("div");
  div.id = "app-toast";
  div.className = `toast ${state.toast.kind}`;
  div.textContent = state.toast.message;
  document.body.appendChild(div);
}

function providerShortLabel(p: ProviderKind): string {
  if (p === "local") return "Motor Local";
  if (p === "gemini") return "Gemini";
  return "Ollama";
}

function providerStatusLabel(p: ProviderKind): string {
  if (p === "local") return "Daijiro · Motor Local (Offline)";
  if (p === "gemini")
    return `Daijiro · Gemini (${state.config.gemini.model || "gemini"})`;
  return `Daijiro · Ollama (${state.config.ollama.model || "local"})`;
}

function findProject(projectId: string | null): Project | undefined {
  if (!projectId) return undefined;
  return state.store.projects.find((p) => p.id === projectId);
}

function findProjectByName(name: string): Project | undefined {
  const target = name.trim().toLowerCase();
  return state.store.projects.find((p) => p.name.trim().toLowerCase() === target);
}

function sortTasksChronologically(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const da = a.due_date ?? "9999-99-99";
    const db = b.due_date ?? "9999-99-99";
    if (da !== db) return da.localeCompare(db);
    const ta = a.due_time ?? "99:99";
    const tb = b.due_time ?? "99:99";
    if (ta !== tb) return ta.localeCompare(tb);
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.created_at.localeCompare(b.created_at);
  });
}

function getPendingTasks(): Task[] {
  return state.store.tasks.filter((t) => !t.completed);
}

function getCompletedTasks(): Task[] {
  return state.store.tasks
    .filter((t) => t.completed)
    .sort((a, b) =>
      (b.completed_at ?? b.created_at).localeCompare(
        a.completed_at ?? a.created_at
      )
    );
}

function getCounts(): {
  inbox: number;
  today: number;
  overdue: number;
  upcoming: number;
  habitsPendingToday: number;
  completed: number;
  totalPending: number;
} {
  const now = new Date();
  const todayIso = getTodayISO(now);
  const pending = getPendingTasks();
  let inbox = 0;
  let today = 0;
  let overdue = 0;
  let upcoming = 0;

  for (const t of pending) {
    if (!t.project_id) inbox += 1;
    if (t.due_date) {
      if (t.due_date < todayIso) {
        overdue += 1;
        today += 1;
      } else if (t.due_date === todayIso) {
        today += 1;
        upcoming += 1;
      } else {
        upcoming += 1;
      }
    }
  }

  const habits = state.store.habits ?? [];
  const habitsPendingToday = habits.filter(
    (h) => isHabitScheduledOn(h, now) && !isHabitCompletedOn(h, todayIso)
  ).length;

  return {
    inbox,
    today,
    overdue,
    upcoming,
    habitsPendingToday,
    completed: state.store.tasks.length - pending.length,
    totalPending: pending.length,
  };
}

function countProjectPending(projectId: string): number {
  return state.store.tasks.filter(
    (t) => !t.completed && t.project_id === projectId
  ).length;
}

function isViewActive(kind: ActiveView["kind"], projectId?: string): boolean {
  if (state.view.kind !== kind) return false;
  if (kind === "project") {
    return state.view.kind === "project" && state.view.projectId === projectId;
  }
  return true;
}

function focusQuickInput(): void {
  if (state.view.kind === "completed" || state.view.kind === "habits") {
    state.view = { kind: "inbox" };
    render();
  }
  window.requestAnimationFrame(() => {
    const input = document.getElementById(
      "quick-add-input"
    ) as HTMLInputElement | null;
    input?.focus();
  });
}

function openNewHabitModal(): void {
  state.habitDraft = createDefaultHabitDraft();
  state.habitModalOpen = true;
  state.openDropdownId = null;
  render();
  window.requestAnimationFrame(() => {
    const inp = document.getElementById(
      "input-habit-name"
    ) as HTMLInputElement | null;
    inp?.focus();
  });
}

function openEditHabitModal(habit: Habit): void {
  const isExtraIcon = EXTRA_HABIT_ICONS.some((ic) => ic.key === habit.icon);
  const defaultTarget =
    habit.measure_type === "duration"
      ? "30"
      : habit.measure_type === "value"
        ? "5"
        : "3";
  state.habitDraft = {
    editingId: habit.id,
    name: habit.name,
    description: habit.description ?? "",
    icon: habit.icon || "book",
    color: habit.color || "#62b882",
    frequency_mode: habit.frequency_mode,
    days_of_week:
      habit.days_of_week.length > 0
        ? [...habit.days_of_week]
        : [0, 1, 2, 3, 4, 5, 6],
    measure_type: habit.measure_type,
    target:
      habit.target !== null && habit.target !== undefined
        ? formatHabitNumber(habit.target)
        : defaultTarget,
    unit: habit.unit ?? (habit.measure_type === "duration" ? "min" : ""),
    reminder_time: habit.reminder_time ?? "",
    showMoreIcons: isExtraIcon,
    saving: false,
    error: null,
  };
  state.habitModalOpen = true;
  state.openDropdownId = null;
  render();
}

function closeHabitModal(): void {
  state.habitModalOpen = false;
  state.habitDraft.error = null;
  state.habitDraft.saving = false;
  render();
}

function renderPreservingHabitModalScroll(): void {
  const body = document.getElementById("habit-modal-body");
  const prevScroll = body ? body.scrollTop : 0;
  render();
  if (state.habitModalOpen) {
    const nextBody = document.getElementById("habit-modal-body");
    if (nextBody) nextBody.scrollTop = prevScroll;
  }
}

function openImportModal(): void {
  state.importOpen = true;
  state.importStep = 1;
  state.importError = null;
  state.importStartDate = getTodayISO();
  state.importDestination =
    state.view.kind === "project" ? state.view.projectId : "auto";
  render();
  window.requestAnimationFrame(() => {
    const ta = document.getElementById(
      "import-textarea"
    ) as HTMLTextAreaElement | null;
    ta?.focus();
  });
}

function closeImportModal(): void {
  state.importOpen = false;
  state.importError = null;
  state.importLoading = false;
  state.importSaving = false;
  state.openDropdownId = null;
  render();
}

function openSettingsModal(): void {
  state.draftConfig = structuredClone(state.config);
  state.showApiKey = false;
  state.testResult = null;
  state.settingsOpen = true;
  render();
}

function closeSettingsModal(): void {
  state.settingsOpen = false;
  state.testResult = null;
  render();
}

// ============================================================================
// Actions
// ============================================================================

async function handleQuickAddSubmit(): Promise<void> {
  const raw = state.quickInput.trim();
  if (!raw) return;

  const parsed = parseQuickTask(raw);
  const title = parsed.title || raw;

  let projectId: string | null = null;
  if (parsed.project_name) {
    const existing = findProjectByName(parsed.project_name);
    if (existing) {
      projectId = existing.id;
    } else {
      try {
        const created = await createProject({ name: parsed.project_name });
        state.store.projects.push(created);
        projectId = created.id;
      } catch (err) {
        showToast(`Erro ao criar projeto: ${formatError(err)}`, "error");
        return;
      }
    }
  } else if (state.view.kind === "project") {
    projectId = state.view.projectId;
  }

  let dueDate = parsed.due_date;
  if (!dueDate && state.view.kind === "today") {
    dueDate = getTodayISO();
  }

  const input: CreateTaskInput = {
    title,
    due_date: dueDate,
    due_time: parsed.due_time,
    project_id: projectId,
    priority: parsed.priority,
    recurrence: parsed.recurrence,
  };

  try {
    const created = await createTask(input);
    state.store.tasks.push(created);
    state.quickInput = "";
    render();
    focusQuickInput();
  } catch (err) {
    showToast(`Erro ao criar tarefa: ${formatError(err)}`, "error");
  }
}

async function handleToggleTask(id: string): Promise<void> {
  try {
    const res = await toggleTask(id);
    const idx = state.store.tasks.findIndex((t) => t.id === id);
    if (idx !== -1) state.store.tasks[idx] = res.task;
    if (res.rescheduled_to) {
      showToast(
        `Próxima ocorrência agendada para ${formatShortDDMM(res.rescheduled_to)}`,
        "success"
      );
    }
    render();
  } catch (err) {
    showToast(`Erro ao atualizar tarefa: ${formatError(err)}`, "error");
  }
}

async function handleUpdateTask(updatedTask: Task): Promise<void> {
  try {
    const saved = await updateTask(updatedTask);
    const idx = state.store.tasks.findIndex((t) => t.id === saved.id);
    if (idx !== -1) state.store.tasks[idx] = saved;
    render();
  } catch (err) {
    showToast(`Erro ao salvar tarefa: ${formatError(err)}`, "error");
  }
}

async function handleDeleteTask(id: string): Promise<void> {
  try {
    await deleteTask(id);
    state.store.tasks = state.store.tasks.filter((t) => t.id !== id);
    if (state.expandedTaskId === id) state.expandedTaskId = null;
    if (state.editingTaskId === id) state.editingTaskId = null;
    showToast("Tarefa excluída.", "info");
    render();
  } catch (err) {
    showToast(`Erro ao excluir tarefa: ${formatError(err)}`, "error");
  }
}

async function handleClearCompleted(): Promise<void> {
  try {
    const count = await clearCompletedTasks();
    state.store.tasks = state.store.tasks.filter((t) => !t.completed);
    state.confirmClearCompleted = false;
    showToast(`${count} tarefa(s) removida(s) do histórico.`, "info");
    render();
  } catch (err) {
    showToast(`Erro ao limpar histórico: ${formatError(err)}`, "error");
  }
}

async function handleCreateProject(name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) {
    state.addingProject = false;
    render();
    return;
  }
  try {
    const project = await createProject({ name: clean });
    if (!state.store.projects.some((p) => p.id === project.id)) {
      state.store.projects.push(project);
    }
    state.addingProject = false;
    state.view = { kind: "project", projectId: project.id };
    render();
  } catch (err) {
    showToast(`Erro ao criar projeto: ${formatError(err)}`, "error");
  }
}

async function handleRenameProject(id: string, nextName: string): Promise<void> {
  const clean = nextName.trim();
  state.renamingProjectId = null;
  if (!clean) {
    render();
    return;
  }
  try {
    const updated = await updateProject({ id, name: clean });
    const idx = state.store.projects.findIndex((p) => p.id === id);
    if (idx !== -1) state.store.projects[idx] = updated;
    render();
  } catch (err) {
    showToast(`Erro ao renomear projeto: ${formatError(err)}`, "error");
  }
}

async function handleDeleteProject(id: string): Promise<void> {
  try {
    await deleteProject(id);
    state.store.projects = state.store.projects.filter((p) => p.id !== id);
    for (const task of state.store.tasks) {
      if (task.project_id === id) task.project_id = null;
    }
    state.confirmDeleteProjectId = null;
    if (state.view.kind === "project" && state.view.projectId === id) {
      state.view = { kind: "inbox" };
    }
    showToast("Projeto excluído (tarefas movidas para Entrada).", "info");
    render();
  } catch (err) {
    showToast(`Erro ao excluir projeto: ${formatError(err)}`, "error");
  }
}

async function handleSaveHabit(): Promise<void> {
  const draft = state.habitDraft;
  if (draft.saving) return;
  const cleanName = draft.name.trim();
  if (!cleanName) {
    draft.error = "Informe o nome do hábito.";
    renderPreservingHabitModalScroll();
    return;
  }

  let targetNum: number | null = 1;
  if (draft.measure_type !== "boolean") {
    const parsed = Number.parseFloat(draft.target.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      draft.error = "Informe uma meta numérica maior que zero.";
      renderPreservingHabitModalScroll();
      return;
    }
    targetNum = parsed;
  }

  const unitVal =
    draft.measure_type === "duration"
      ? "min"
      : draft.measure_type === "value"
        ? draft.unit.trim() || null
        : null;

  const reminderVal = draft.reminder_time.trim() || null;
  if (
    reminderVal &&
    "Notification" in window &&
    Notification.permission === "default"
  ) {
    void Notification.requestPermission().catch(() => {});
  }

  draft.saving = true;
  draft.error = null;
  renderPreservingHabitModalScroll();

  try {
    if (draft.editingId) {
      const existing = state.store.habits.find((h) => h.id === draft.editingId);
      if (!existing) throw new Error("Hábito não encontrado.");
      const updated = await updateHabit({
        ...existing,
        name: cleanName,
        description: draft.description.trim() || null,
        icon: draft.icon,
        color: draft.color,
        frequency_mode: draft.frequency_mode,
        days_of_week: draft.days_of_week,
        measure_type: draft.measure_type,
        target: targetNum,
        unit: unitVal,
        reminder_time: reminderVal,
      });
      const idx = state.store.habits.findIndex((h) => h.id === updated.id);
      if (idx !== -1) state.store.habits[idx] = updated;
      showToast("Hábito atualizado.", "success");
    } else {
      const input: CreateHabitInput = {
        name: cleanName,
        description: draft.description.trim() || null,
        icon: draft.icon,
        color: draft.color,
        frequency_mode: draft.frequency_mode,
        days_of_week: draft.days_of_week,
        measure_type: draft.measure_type,
        target: targetNum,
        unit: unitVal,
        reminder_time: reminderVal,
      };
      const created = await createHabit(input);
      state.store.habits.push(created);
      showToast("Hábito criado.", "success");
    }

    state.habitModalOpen = false;
    state.habitDraft = createDefaultHabitDraft();
    render();
  } catch (err) {
    state.habitDraft.error = formatError(err);
    state.habitDraft.saving = false;
    renderPreservingHabitModalScroll();
  }
}

async function handleDeleteHabit(id: string): Promise<void> {
  try {
    await deleteHabit(id);
    state.store.habits = state.store.habits.filter((h) => h.id !== id);
    state.confirmDeleteHabitId = null;
    if (state.activeReminderHabitId === id) {
      state.activeReminderHabitId = null;
      renderReminderToast();
    }
    showToast("Hábito excluído.", "info");
    render();
  } catch (err) {
    showToast(`Erro ao excluir hábito: ${formatError(err)}`, "error");
  }
}

async function handleLogHabit(
  habitId: string,
  dateISO: string,
  nextValue: number
): Promise<void> {
  try {
    const safeVal = Math.max(0, Math.round(nextValue * 100) / 100);
    const updated = await logHabit(habitId, dateISO, safeVal);
    const idx = state.store.habits.findIndex((h) => h.id === habitId);
    if (idx !== -1) state.store.habits[idx] = updated;
    if (
      state.activeReminderHabitId === habitId &&
      isHabitCompletedOn(updated, getTodayISO())
    ) {
      state.activeReminderHabitId = null;
      renderReminderToast();
    }
    render();
  } catch (err) {
    showToast(`Erro ao registrar hábito: ${formatError(err)}`, "error");
  }
}

function renderReminderToast(): void {
  const existing = document.getElementById("habit-reminder-toast");
  if (existing) existing.remove();
  if (!state.activeReminderHabitId) return;

  const habit = state.store.habits.find(
    (h) => h.id === state.activeReminderHabitId
  );
  if (!habit) return;

  const box = document.createElement("div");
  box.id = "habit-reminder-toast";
  box.className = "reminder-toast";
  box.innerHTML = `
    <span class="habit-icon-badge sm" style="color:${escapeHtml(habit.color)};background-color:${hexToRgba(habit.color, 0.14)}">
      ${renderHabitIconSvg(habit.icon, 14)}
    </span>
    <span class="reminder-toast-text">Lembrete: <strong>${escapeHtml(habit.name)}</strong></span>
    <button type="button" class="reminder-toast-btn" id="btn-reminder-done">Marcar feito</button>
    <button type="button" class="icon-btn" id="btn-reminder-dismiss" aria-label="Fechar">×</button>
  `;
  document.body.appendChild(box);

  document
    .getElementById("btn-reminder-done")
    ?.addEventListener("click", () => {
      const todayIso = getTodayISO();
      const goal = getHabitGoal(habit);
      state.activeReminderHabitId = null;
      renderReminderToast();
      void handleLogHabit(habit.id, todayIso, goal);
    });

  document
    .getElementById("btn-reminder-dismiss")
    ?.addEventListener("click", () => {
      state.activeReminderHabitId = null;
      renderReminderToast();
    });
}

function checkHabitReminders(): void {
  const now = new Date();
  const todayIso = getTodayISO(now);
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const currentHHMM = `${hh}:${mm}`;

  for (const habit of state.store.habits ?? []) {
    if (!habit.reminder_time || habit.reminder_time !== currentHHMM) continue;
    if (!isHabitScheduledOn(habit, now)) continue;
    if (isHabitCompletedOn(habit, todayIso)) continue;

    const notifyKey = `${todayIso}:${habit.id}:${habit.reminder_time}`;
    if (notifiedHabitKeys.has(notifyKey)) continue;
    notifiedHabitKeys.add(notifyKey);

    state.activeReminderHabitId = habit.id;
    renderReminderToast();

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification("Daijiro Tasks · Hábito", {
          body: habit.name,
        });
      } catch {
        // Ignora ambientes Linux sem daemon de notificação ativo
      }
    }
    break;
  }
}

async function handleParseLongText(): Promise<void> {
  if (state.importLoading) return;
  const trimmed = state.importText.trim();
  if (!trimmed) {
    state.importError = "Cole ou digite um texto antes de interpretar.";
    render();
    return;
  }

  state.importLoading = true;
  state.importError = null;
  render();

  try {
    const startDate = state.importStartDate || getTodayISO();
    const parsed =
      state.config.provider === "local"
        ? parseLocalBatchText(
            trimmed,
            startDate,
            state.importMode,
            state.importDestination === "auto"
          )
        : await parseLongText(
            trimmed,
            state.importMode,
            startDate,
            state.importDestination
          );

    if (parsed.tarefas.length === 0) {
      throw new Error("Nenhuma tarefa válida foi encontrada no texto.");
    }

    state.importSuggestedProject = parsed.projeto_sugerido;
    state.importCreateSuggestedProject = Boolean(parsed.projeto_sugerido);
    state.importDrafts = parsed.tarefas.map((t, idx) => ({
      key: `${idx}-${crypto.randomUUID()}`,
      included: true,
      titulo: t.titulo,
      data: t.data,
      horario: t.horario,
      prioridade: t.prioridade,
      recorrencia: t.recorrencia ?? null,
      projeto: t.projeto
        ? (findProjectByName(t.projeto)?.id ?? t.projeto)
        : null,
      subtarefas: t.subtarefas,
    }));
    state.importStep = 2;
  } catch (err) {
    state.importError = formatError(err);
  } finally {
    state.importLoading = false;
    render();
  }
}

async function handleConfirmImport(): Promise<void> {
  if (state.importSaving) return;
  const selected = state.importDrafts.filter(
    (d) => d.included && d.titulo.trim().length > 0
  );
  if (selected.length === 0) {
    showToast("Selecione ao menos uma tarefa para importar.", "error");
    return;
  }

  state.importSaving = true;
  render();

  try {
    let defaultProjectId: string | null = null;
    if (
      state.importDestination !== "auto" &&
      state.importDestination !== "inbox"
    ) {
      defaultProjectId = state.importDestination;
    } else if (
      state.importDestination === "auto" &&
      state.importSuggestedProject &&
      state.importCreateSuggestedProject
    ) {
      const proj = await createProject({ name: state.importSuggestedProject });
      if (!state.store.projects.some((p) => p.id === proj.id)) {
        state.store.projects.push(proj);
      }
      defaultProjectId = proj.id;
    }

    const resolveDraftProjectId = async (
      projRef: string | null
    ): Promise<string | null> => {
      if (!projRef) return defaultProjectId;
      if (projRef === "__inbox__") return null;
      const byId = findProject(projRef);
      if (byId) return byId.id;
      const byName = findProjectByName(projRef);
      if (byName) return byName.id;
      const createdProj = await createProject({ name: projRef });
      if (!state.store.projects.some((p) => p.id === createdProj.id)) {
        state.store.projects.push(createdProj);
      }
      return createdProj.id;
    };

    const inputs: CreateTaskInput[] = [];
    for (const d of selected) {
      const pid = await resolveDraftProjectId(d.projeto);
      inputs.push({
        title: d.titulo.trim(),
        due_date: d.data,
        due_time: d.horario,
        project_id: pid,
        priority: d.prioridade,
        recurrence: d.recorrencia,
        subtasks: d.subtarefas,
      });
    }

    const created = await createTasksBatch(inputs);
    state.store.tasks.push(...created);

    state.importOpen = false;
    state.importText = "";
    state.importDrafts = [];
    state.importSuggestedProject = null;
    state.importStep = 1;

    if (defaultProjectId) {
      state.view = { kind: "project", projectId: defaultProjectId };
    }
    showToast(`${created.length} tarefa(s) adicionada(s).`, "success");
  } catch (err) {
    showToast(`Erro ao importar tarefas: ${formatError(err)}`, "error");
  } finally {
    state.importSaving = false;
    render();
  }
}

async function handleTestConnection(): Promise<void> {
  if (state.isTesting) return;
  state.isTesting = true;
  state.testResult = null;
  render();
  try {
    const msg = await testConnection(state.draftConfig);
    state.testResult = { ok: true, message: msg };
  } catch (err) {
    state.testResult = { ok: false, message: formatError(err) };
  } finally {
    state.isTesting = false;
    render();
  }
}

async function handleSaveSettings(): Promise<void> {
  if (state.isSavingConfig) return;
  state.isSavingConfig = true;
  render();
  try {
    await saveConfig(state.draftConfig);
    state.config = structuredClone(state.draftConfig);
    state.settingsOpen = false;
    state.testResult = null;
    showToast("Configurações salvas.", "success");
  } catch (err) {
    state.testResult = { ok: false, message: formatError(err) };
  } finally {
    state.isSavingConfig = false;
    render();
  }
}

// ============================================================================
// Rendering
// ============================================================================

function renderSidebar(): string {
  const counts = getCounts();
  const projectsHtml =
    state.store.projects.length === 0
      ? `<div class="projects-empty">Nenhum projeto</div>`
      : state.store.projects
          .map((proj) => {
            const count = countProjectPending(proj.id);
            const active = isViewActive("project", proj.id);
            return `
              <button
                type="button"
                class="nav-item${active ? " active" : ""}"
                data-nav-project="${escapeHtml(proj.id)}"
              >
                <span class="nav-item-left">
                  <span class="project-dot" style="background: ${escapeHtml(proj.color)}"></span>
                  <span class="nav-item-label">${escapeHtml(proj.name)}</span>
                </span>
                ${count > 0 ? `<span class="nav-count">${count}</span>` : ""}
              </button>
            `;
          })
          .join("");

  return `
    <aside class="sidebar${state.sidebarCollapsed ? " collapsed" : ""}">
      <div class="sidebar-brand-row">
        <div class="brand">
          <span class="brand-mark"></span>
          <span>Daijiro Tasks</span>
        </div>
        <button type="button" class="icon-btn" id="btn-collapse-sidebar" title="Recolher barra lateral (Ctrl+B)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <line x1="9" y1="3" x2="9" y2="21"/>
          </svg>
        </button>
      </div>

      <div class="sidebar-actions">
        <button type="button" class="btn-sidebar-primary" id="btn-quick-focus">
          <span class="btn-inline-left">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            <span>Nova tarefa</span>
          </span>
          <span class="kbd-hint">Q</span>
        </button>

        <button type="button" class="btn-sidebar-secondary" id="btn-sidebar-import">
          <span class="btn-inline-left">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="16" y1="13" x2="8" y2="13"/>
              <line x1="16" y1="17" x2="8" y2="17"/>
            </svg>
            <span>Colar texto longo</span>
          </span>
          <span class="kbd-hint">^⇧V</span>
        </button>
      </div>

      <div class="sidebar-scroll">
        <nav class="nav-group" aria-label="Visões principais">
          <button type="button" class="nav-item${isViewActive("inbox") ? " active" : ""}" data-nav="inbox">
            <span class="nav-item-left">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/>
                <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>
              </svg>
              <span class="nav-item-label">Entrada</span>
            </span>
            ${counts.inbox > 0 ? `<span class="nav-count">${counts.inbox}</span>` : ""}
          </button>

          <button type="button" class="nav-item${isViewActive("today") ? " active" : ""}" data-nav="today">
            <span class="nav-item-left">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
              <span class="nav-item-label">Hoje</span>
            </span>
            ${
              counts.today > 0
                ? `<span class="nav-count${counts.overdue > 0 ? " overdue" : ""}">${counts.today}</span>`
                : ""
            }
          </button>

          <button type="button" class="nav-item${isViewActive("upcoming") ? " active" : ""}" data-nav="upcoming">
            <span class="nav-item-left">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
              <span class="nav-item-label">Em breve</span>
            </span>
            ${counts.upcoming > 0 ? `<span class="nav-count">${counts.upcoming}</span>` : ""}
          </button>

          <button type="button" class="nav-item${isViewActive("habits") ? " active" : ""}" data-nav="habits">
            <span class="nav-item-left">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 22v-9"/>
                <path d="M7 13c-3.5 0-5-2.5-5-6 3.5 0 6 1.5 6 5v1H7z"/>
                <path d="M17 11c3.5 0 5-2.5 5-6-3.5 0-6 1.5-6 5v1h1z"/>
              </svg>
              <span class="nav-item-label">Hábitos</span>
            </span>
            ${counts.habitsPendingToday > 0 ? `<span class="nav-count">${counts.habitsPendingToday}</span>` : ""}
          </button>

          <button type="button" class="nav-item${isViewActive("completed") ? " active" : ""}" data-nav="completed">
            <span class="nav-item-left">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
              <span class="nav-item-label">Concluídas</span>
            </span>
            ${counts.completed > 0 ? `<span class="nav-count">${counts.completed}</span>` : ""}
          </button>
        </nav>

        <div class="sidebar-section-head">
          <span class="sidebar-section-title">Projetos</span>
          <button type="button" class="icon-btn" id="btn-add-project" title="Novo projeto">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
        </div>

        ${
          state.addingProject
            ? `
          <form class="new-project-form" id="form-new-project">
            <input
              type="text"
              class="new-project-input"
              id="input-new-project"
              placeholder="Nome do projeto..."
              autocomplete="off"
            />
          </form>
        `
            : ""
        }

        <div class="nav-group">${projectsHtml}</div>
      </div>

      <div class="sidebar-footer">
        <button type="button" class="btn-sidebar-settings" id="btn-sidebar-settings">
          <span class="btn-inline-left">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/>
            </svg>
            <span>Configurações</span>
          </span>
          <span class="provider-badge">${providerShortLabel(state.config.provider)}</span>
        </button>
      </div>
    </aside>
  `;
}

function renderQuickHighlightHtml(raw: string): string {
  if (!raw) return "";
  const parsed = parseQuickTask(raw);
  if (parsed.highlights.length === 0) {
    return escapeHtml(raw);
  }
  let out = "";
  let pos = 0;
  for (const span of parsed.highlights) {
    if (span.start > pos) {
      out += escapeHtml(raw.slice(pos, span.start));
    }
    out += `<mark class="hl hl-${span.kind}">${escapeHtml(raw.slice(span.start, span.end))}</mark>`;
    pos = span.end;
  }
  if (pos < raw.length) {
    out += escapeHtml(raw.slice(pos));
  }
  return out;
}

function renderQuickTokensHtml(raw: string): string {
  if (!raw.trim()) return "";

  const parsed = parseQuickTask(raw);
  const badges: string[] = [];

  const datePart =
    parsed.due_date && parsed.due_date_label
      ? parsed.due_date_label
      : state.view.kind === "today"
        ? "Hoje"
        : null;
  const dateInherited = !parsed.due_date && state.view.kind === "today";

  if (datePart && parsed.due_time) {
    badges.push(
      `<span class="token-badge date${dateInherited ? " inherited" : ""}">${escapeHtml(datePart)} · ${escapeHtml(parsed.due_time)}</span>`
    );
  } else if (datePart) {
    badges.push(
      `<span class="token-badge date${dateInherited ? " inherited" : ""}">${escapeHtml(datePart)}</span>`
    );
  } else if (parsed.due_time) {
    badges.push(
      `<span class="token-badge time">${escapeHtml(parsed.due_time)}</span>`
    );
  }

  if (parsed.recurrence) {
    const recLabel = formatRecurrenceLabel(parsed.recurrence);
    if (recLabel) {
      badges.push(
        `<span class="token-badge recurrence">↻ ${escapeHtml(recLabel)}</span>`
      );
    }
  }

  if (parsed.project_name) {
    const exists = Boolean(findProjectByName(parsed.project_name));
    badges.push(
      `<span class="token-badge project">#${escapeHtml(parsed.project_name)}${exists ? "" : " (novo)"}</span>`
    );
  } else if (state.view.kind === "project") {
    const proj = findProject(state.view.projectId);
    if (proj) {
      badges.push(
        `<span class="token-badge project inherited">#${escapeHtml(proj.name)}</span>`
      );
    }
  }

  if (parsed.has_explicit_priority && parsed.priority < 4) {
    badges.push(
      `<span class="token-badge p${parsed.priority}">P${parsed.priority}</span>`
    );
  }

  if (badges.length === 0) return "";

  return `
    <div class="quick-tokens">
      ${badges.join("")}
      ${
        parsed.title
          ? `<span class="token-title-preview">→ ${escapeHtml(parsed.title)}</span>`
          : ""
      }
    </div>
  `;
}

function renderQuickAddBar(): string {
  if (state.view.kind === "completed" || state.view.kind === "habits") {
    return "";
  }
  const placeholder =
    state.view.kind === "today"
      ? "Nova tarefa... ex: Estudar física toda segunda às 19h #ifam p1"
      : state.view.kind === "project"
        ? "Adicionar tarefa neste projeto... ex: Revisar rascunho amanhã pela manhã"
        : "Nova tarefa... ex: Hoje almoçar as 10h #pessoal p1";

  return `
    <form class="quick-add-box" id="quick-add-form">
      <div class="quick-add-row">
        <span class="quick-add-plus">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <line x1="12" y1="5" x2="12" y2="19"/>
            <line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
        </span>
        <div class="quick-input-stage">
          <div id="quick-highlight-mirror" class="quick-highlight-mirror" aria-hidden="true">${renderQuickHighlightHtml(state.quickInput)}</div>
          <input
            type="text"
            id="quick-add-input"
            class="quick-add-input"
            placeholder="${placeholder}"
            value="${escapeHtml(state.quickInput)}"
            autocomplete="off"
            spellcheck="false"
          />
        </div>
        <button type="submit" class="quick-add-submit">Adicionar</button>
      </div>
      <div id="quick-tokens-container">${renderQuickTokensHtml(state.quickInput)}</div>
    </form>
  `;
}

function renderCustomSelect(params: {
  id: string;
  value: string;
  options: CustomSelectOption[];
  disabled?: boolean;
  dropUp?: boolean;
}): string {
  const isOpen = state.openDropdownId === params.id && !params.disabled;
  const selected =
    params.options.find((o) => o.value === params.value) ?? params.options[0];

  const triggerDot = selected?.dotColor
    ? `<span class="project-dot" style="background-color: ${escapeHtml(selected.dotColor)}"></span>`
    : "";

  const menuHtml = isOpen
    ? `
      <ul class="custom-select-menu" role="listbox" data-dropdown-menu="${escapeHtml(params.id)}">
        ${params.options
          .map(
            (opt) => `
          <li>
            <button
              type="button"
              role="option"
              aria-selected="${opt.value === params.value ? "true" : "false"}"
              class="custom-select-option${opt.value === params.value ? " selected" : ""}"
              data-dropdown-pick="${escapeHtml(params.id)}"
              data-dropdown-value="${escapeHtml(opt.value)}"
            >
              <span class="custom-select-option-left">
                ${
                  opt.dotColor
                    ? `<span class="project-dot" style="background-color: ${escapeHtml(opt.dotColor)}"></span>`
                    : ""
                }
                <span class="custom-select-option-text">${escapeHtml(opt.label)}</span>
              </span>
            </button>
          </li>
        `
          )
          .join("")}
      </ul>
    `
    : "";

  return `
    <div class="custom-select${isOpen ? " open" : ""}${params.dropUp ? " drop-up" : ""}" data-dropdown-root="${escapeHtml(params.id)}">
      <button
        type="button"
        class="custom-select-trigger"
        data-dropdown-toggle="${escapeHtml(params.id)}"
        aria-haspopup="listbox"
        aria-expanded="${isOpen ? "true" : "false"}"
        ${params.disabled ? "disabled" : ""}
      >
        ${triggerDot}
        <span class="custom-select-label">${escapeHtml(selected?.label ?? "")}</span>
      </button>
      ${menuHtml}
    </div>
  `;
}

function buildRecurrenceSelectOptions(): CustomSelectOption[] {
  return [
    { value: "", label: "Sem recorrência" },
    ...(Object.entries(RECURRENCE_LABELS) as [RecurrenceRule, string][]).map(
      ([value, label]) => ({
        value,
        label: `↻ ${label}`,
      })
    ),
  ];
}

function renderTaskItem(task: Task, showDate: boolean, showProject: boolean): string {
  const todayIso = getTodayISO();
  const isEditing = state.editingTaskId === task.id;
  const isExpanded = state.expandedTaskId === task.id;
  const project = findProject(task.project_id);
  const isOverdue = !task.completed && Boolean(task.due_date && task.due_date < todayIso);
  const subtasksTotal = task.subtasks.length;
  const subtasksDone = task.subtasks.filter((s) => s.completed).length;

  const metaChips: string[] = [];
  if (task.due_time) {
    metaChips.push(`<span class="meta-chip time">${escapeHtml(task.due_time)}</span>`);
  }
  if (showDate && task.due_date) {
    metaChips.push(
      `<span class="meta-chip${isOverdue ? " overdue" : ""}">${escapeHtml(formatHumanDate(task.due_date))}</span>`
    );
  }
  const recLabel = formatRecurrenceLabel(task.recurrence);
  if (recLabel) {
    metaChips.push(
      `<span class="meta-chip recurrence">↻ ${escapeHtml(recLabel)}</span>`
    );
  }
  if (showProject && project) {
    metaChips.push(
      `<span class="meta-chip project"><span class="project-dot" style="background:${escapeHtml(project.color)}"></span>#${escapeHtml(project.name)}</span>`
    );
  }
  if (subtasksTotal > 0) {
    metaChips.push(`<span class="meta-chip">${subtasksDone}/${subtasksTotal}</span>`);
  }
  if (task.notes) {
    metaChips.push(`<span class="meta-chip notes-indicator" title="${escapeHtml(task.notes)}">nota</span>`);
  }

  const checkPrioClass = task.priority < 4 ? ` p${task.priority}` : "";

  const detailPanel = isExpanded
    ? `
      <div class="task-detail-panel">
        <div class="detail-grid">
          <div class="detail-field">
            <label class="detail-label">Data</label>
            <input
              type="date"
              class="compact-input"
              data-detail-date="${escapeHtml(task.id)}"
              value="${escapeHtml(task.due_date ?? "")}"
            />
          </div>
          <div class="detail-field">
            <label class="detail-label">Horário</label>
            <input
              type="time"
              class="compact-input"
              data-detail-time="${escapeHtml(task.id)}"
              value="${escapeHtml(task.due_time ?? "")}"
            />
          </div>
          <div class="detail-field">
            <label class="detail-label">Projeto</label>
            ${renderCustomSelect({
              id: `task-project:${task.id}`,
              value: task.project_id ?? "",
              options: [
                { value: "", label: "Entrada" },
                ...state.store.projects.map((p) => ({
                  value: p.id,
                  label: p.name,
                  dotColor: p.color,
                })),
              ],
            })}
          </div>
          <div class="detail-field">
            <label class="detail-label">Prioridade</label>
            ${renderCustomSelect({
              id: `task-priority:${task.id}`,
              value: String(task.priority),
              options: [
                { value: "1", label: "P1 · Alta", dotColor: "#e07a7a" },
                { value: "2", label: "P2 · Média", dotColor: "#d9a857" },
                { value: "3", label: "P3 · Baixa", dotColor: "#79a7e3" },
                { value: "4", label: "P4 · Padrão", dotColor: "#69707d" },
              ],
            })}
          </div>
          <div class="detail-field">
            <label class="detail-label">Recorrência</label>
            ${renderCustomSelect({
              id: `task-recurrence:${task.id}`,
              value: task.recurrence ?? "",
              options: buildRecurrenceSelectOptions(),
            })}
          </div>
        </div>

        <div class="detail-field">
          <label class="detail-label">Notas</label>
          <textarea
            class="compact-textarea"
            placeholder="Anotações rápidas sobre esta tarefa..."
            data-detail-notes="${escapeHtml(task.id)}"
          >${escapeHtml(task.notes ?? "")}</textarea>
        </div>

        <div class="subtasks-block">
          <span class="detail-label">Subtarefas (${subtasksDone}/${subtasksTotal})</span>
          ${task.subtasks
            .map(
              (sub) => `
            <div class="subtask-row${sub.completed ? " done" : ""}">
              <input
                type="checkbox"
                class="subtask-check"
                data-toggle-subtask="${escapeHtml(sub.id)}"
                data-task-id="${escapeHtml(task.id)}"
                ${sub.completed ? "checked" : ""}
              />
              <span class="subtask-title">${escapeHtml(sub.title)}</span>
              <button
                type="button"
                class="icon-btn"
                data-remove-subtask="${escapeHtml(sub.id)}"
                data-task-id="${escapeHtml(task.id)}"
                title="Remover subtarefa"
              >×</button>
            </div>
          `
            )
            .join("")}
          <form class="add-subtask-form" data-add-subtask-form="${escapeHtml(task.id)}">
            <input
              type="text"
              class="compact-input"
              placeholder="+ Adicionar subtarefa e pressionar Enter..."
              data-add-subtask-input="${escapeHtml(task.id)}"
              autocomplete="off"
            />
          </form>
        </div>

        <div class="detail-footer">
          <button type="button" class="btn-danger-ghost" data-delete-task="${escapeHtml(task.id)}">
            Excluir tarefa
          </button>
          <button type="button" class="btn-secondary" data-close-detail="${escapeHtml(task.id)}">
            Fechar
          </button>
        </div>
      </div>
    `
    : "";

  return `
    <div class="task-item${isExpanded ? " expanded" : ""}">
      <div class="task-row${task.completed ? " completed" : ""}">
        <input
          type="checkbox"
          class="task-check${checkPrioClass}"
          data-toggle-task="${escapeHtml(task.id)}"
          ${task.completed ? "checked" : ""}
          aria-label="Concluir tarefa"
        />
        <div class="task-body">
          <div class="task-top-line">
            ${
              isEditing
                ? `<input
                    type="text"
                    class="task-inline-input"
                    id="active-task-edit"
                    data-edit-task-id="${escapeHtml(task.id)}"
                    value="${escapeHtml(task.title)}"
                  />`
                : `<span class="task-title" data-start-edit-task="${escapeHtml(task.id)}" title="Clique para editar título">${escapeHtml(task.title)}</span>`
            }
          </div>
          ${
            metaChips.length > 0
              ? `<div class="task-meta">${metaChips.join("")}</div>`
              : ""
          }
        </div>
        <div class="task-row-actions">
          <button
            type="button"
            class="icon-btn"
            data-toggle-detail="${escapeHtml(task.id)}"
            title="${isExpanded ? "Fechar detalhes" : "Editar detalhes, notas e subtarefas"}"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="1"/>
              <circle cx="19" cy="12" r="1"/>
              <circle cx="5" cy="12" r="1"/>
            </svg>
          </button>
        </div>
      </div>
      ${detailPanel}
    </div>
  `;
}

function renderTaskSection(
  title: string,
  tasks: Task[],
  options: { overdue?: boolean; showDate: boolean; showProject: boolean }
): string {
  if (tasks.length === 0) return "";
  return `
    <section class="task-section">
      <div class="task-section-head">
        <span class="task-section-title${options.overdue ? " overdue" : ""}">${escapeHtml(title)}</span>
        <span class="task-section-count">${tasks.length}</span>
      </div>
      <div class="task-list">
        ${tasks
          .map((t) => renderTaskItem(t, options.showDate, options.showProject))
          .join("")}
      </div>
    </section>
  `;
}

function renderUpcomingContent(): string {
  const todayIso = getTodayISO();
  const now = new Date();
  const pending = sortTasksChronologically(getPendingTasks()).filter(
    (t) => t.due_date !== null
  );

  const overdue = pending.filter((t) => (t.due_date ?? "") < todayIso);
  const future = pending.filter((t) => (t.due_date ?? "") >= todayIso);

  if (overdue.length === 0 && future.length === 0) {
    return `<div class="empty-state">Nenhuma tarefa agendada.<br/>Digite uma data na barra acima (ex: "amanhã 10h" ou "sexta") ou importe um texto longo.</div>`;
  }

  const sections: string[] = [];
  if (overdue.length > 0) {
    sections.push(
      renderTaskSection("Atrasadas", overdue, {
        overdue: true,
        showDate: true,
        showProject: true,
      })
    );
  }

  const grouped = new Map<
    string,
    { label: string; showDate: boolean; tasks: Task[] }
  >();

  for (const task of future) {
    const iso = task.due_date!;
    const diff = diffDaysISO(iso, todayIso);
    const dt = parseISODate(iso);
    if (!dt) continue;

    let key: string;
    let label: string;
    let showDate = false;

    if (diff <= 6) {
      key = `day:${iso}`;
      label = formatUpcomingGroupTitle(iso, now);
      showDate = false;
    } else if (diff <= 27) {
      const weekIndex = Math.floor(diff / 7);
      const weekStart = addDays(now, weekIndex * 7);
      const weekEnd = addDays(now, weekIndex * 7 + 6);
      key = `week:${weekIndex}`;
      label = `Semana de ${formatHumanDate(formatDateISO(weekStart), now)} a ${formatHumanDate(formatDateISO(weekEnd), now)}`;
      showDate = true;
    } else {
      key = `month:${dt.getFullYear()}-${dt.getMonth()}`;
      label = formatMonthHeading(dt.getFullYear(), dt.getMonth());
      showDate = true;
    }

    const bucket = grouped.get(key) ?? { label, showDate, tasks: [] };
    bucket.tasks.push(task);
    grouped.set(key, bucket);
  }

  for (const bucket of grouped.values()) {
    sections.push(
      renderTaskSection(bucket.label, bucket.tasks, {
        showDate: bucket.showDate,
        showProject: true,
      })
    );
  }

  return sections.join("");
}

function renderHabitControls(
  habit: Habit,
  dateISO: string,
  contextPrefix: "today" | "habits"
): string {
  const current = getHabitValue(habit, dateISO);
  const goal = getHabitGoal(habit);
  const done = current >= goal - 1e-9;
  const editKey = `${contextPrefix}:${habit.id}`;
  const isEditingVal = state.editingHabitValueKey === editKey;

  if (habit.measure_type === "boolean") {
    const activeStyle = done
      ? `background-color:${escapeHtml(habit.color)};border-color:${escapeHtml(habit.color)};color:#131418;`
      : `border-color:${escapeHtml(habit.color)};color:${escapeHtml(habit.color)};`;
    return `
      <div class="habit-controls">
        <button
          type="button"
          class="habit-bool-btn${done ? " done" : ""}"
          style="${activeStyle}"
          data-habit-toggle-bool="${escapeHtml(habit.id)}"
          data-habit-date="${escapeHtml(dateISO)}"
        >
          ${done ? "✓ Feito" : "Marcar"}
        </button>
      </div>
    `;
  }

  if (habit.measure_type === "counter") {
    return `
      <div class="habit-controls">
        <button
          type="button"
          class="habit-step-btn"
          data-habit-delta="-1"
          data-habit-id="${escapeHtml(habit.id)}"
          data-habit-date="${escapeHtml(dateISO)}"
          title="Diminuir"
        >−</button>
        <span class="habit-value-display" style="${done ? `border-color:${escapeHtml(habit.color)};color:${escapeHtml(habit.color)};` : ""}">
          ${formatHabitNumber(current)} / ${formatHabitNumber(goal)}
        </span>
        <button
          type="button"
          class="habit-step-btn"
          data-habit-delta="1"
          data-habit-id="${escapeHtml(habit.id)}"
          data-habit-date="${escapeHtml(dateISO)}"
          title="Somar 1"
        >+</button>
      </div>
    `;
  }

  if (habit.measure_type === "duration") {
    const unit = habit.unit || "min";
    return `
      <div class="habit-controls">
        <button
          type="button"
          class="habit-step-btn"
          data-habit-delta="5"
          data-habit-id="${escapeHtml(habit.id)}"
          data-habit-date="${escapeHtml(dateISO)}"
        >+5m</button>
        <button
          type="button"
          class="habit-step-btn"
          data-habit-delta="15"
          data-habit-id="${escapeHtml(habit.id)}"
          data-habit-date="${escapeHtml(dateISO)}"
        >+15m</button>
        ${
          isEditingVal
            ? `<input
                type="number"
                step="any"
                min="0"
                class="habit-inline-num"
                id="active-habit-val-input"
                data-habit-val-id="${escapeHtml(habit.id)}"
                data-habit-date="${escapeHtml(dateISO)}"
                value="${formatHabitNumber(current)}"
              />`
            : `<button
                type="button"
                class="habit-value-display clickable"
                style="${done ? `border-color:${escapeHtml(habit.color)};color:${escapeHtml(habit.color)};` : ""}"
                data-habit-edit-val="${escapeHtml(editKey)}"
                title="Clique para editar valor"
              >${formatHabitNumber(current)} / ${formatHabitNumber(goal)} ${escapeHtml(unit)}</button>`
        }
      </div>
    `;
  }

  // "value"
  const unitLabel = habit.unit ? ` ${habit.unit}` : "";
  const quickStep = goal <= 3 ? 0.5 : 1;
  return `
    <div class="habit-controls">
      <button
        type="button"
        class="habit-step-btn"
        data-habit-delta="${quickStep}"
        data-habit-id="${escapeHtml(habit.id)}"
        data-habit-date="${escapeHtml(dateISO)}"
        title="Somar ${quickStep}${escapeHtml(unitLabel)}"
      >+${quickStep}</button>
      ${
        isEditingVal
          ? `<input
              type="number"
              step="any"
              min="0"
              class="habit-inline-num"
              id="active-habit-val-input"
              data-habit-val-id="${escapeHtml(habit.id)}"
              data-habit-date="${escapeHtml(dateISO)}"
              value="${formatHabitNumber(current)}"
            />`
          : `<button
              type="button"
              class="habit-value-display clickable"
              style="${done ? `border-color:${escapeHtml(habit.color)};color:${escapeHtml(habit.color)};` : ""}"
              data-habit-edit-val="${escapeHtml(editKey)}"
              title="Clique para digitar valor"
            >${formatHabitNumber(current)} / ${formatHabitNumber(goal)}${escapeHtml(unitLabel)}</button>`
      }
    </div>
  `;
}

function renderTodayHabitsSection(): string {
  const now = new Date();
  const todayIso = getTodayISO(now);
  const todayHabits = (state.store.habits ?? []).filter((h) =>
    isHabitScheduledOn(h, now)
  );
  if (todayHabits.length === 0) return "";

  const doneCount = todayHabits.filter((h) =>
    isHabitCompletedOn(h, todayIso)
  ).length;

  const rowsHtml = todayHabits
    .map((habit) => {
      const done = isHabitCompletedOn(habit, todayIso);
      return `
        <div class="today-habit-row${done ? " done" : ""}">
          <div class="today-habit-left">
            <span
              class="habit-icon-badge sm"
              style="color:${escapeHtml(habit.color)};background-color:${hexToRgba(habit.color, 0.14)};border-color:${hexToRgba(habit.color, 0.28)}"
            >
              ${renderHabitIconSvg(habit.icon, 14)}
            </span>
            <span class="today-habit-name">${escapeHtml(habit.name)}</span>
          </div>
          ${renderHabitControls(habit, todayIso, "today")}
        </div>
      `;
    })
    .join("");

  return `
    <section class="today-habits-section${state.todayHabitsCollapsed ? " collapsed" : ""}">
      <button type="button" class="today-habits-header" id="btn-toggle-today-habits">
        <span class="today-habits-header-left">
          <span class="today-habits-chevron">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </span>
          <span>Hábitos de hoje</span>
        </span>
        <span class="task-section-count">${doneCount}/${todayHabits.length}</span>
      </button>
      <div class="today-habits-list">${rowsHtml}</div>
    </section>
  `;
}

function renderHabitsView(): string {
  const habits = state.store.habits ?? [];
  if (habits.length === 0) {
    return `<div class="empty-state">Nenhum hábito criado ainda.<br/>Clique em "+ Novo hábito" para acompanhar sua consistência diária.</div>`;
  }

  const now = new Date();
  const todayIso = getTodayISO(now);

  const cardsHtml = habits
    .map((habit) => {
      const current = getHabitValue(habit, todayIso);
      const goal = getHabitGoal(habit);
      const pct = Math.min(100, Math.round((current / goal) * 100));
      const streak = computeHabitStreak(habit, now);
      const weekCells = getLast7DaysCells(habit, now);
      const isConfirmingDel = state.confirmDeleteHabitId === habit.id;

      const showProgressBar = habit.measure_type !== "boolean";

      const cellsHtml = weekCells
        .map((cell) => {
          const fillStyle = cell.completed
            ? `background-color:${escapeHtml(habit.color)};border-color:${escapeHtml(habit.color)};`
            : "";
          return `
            <div class="habit-day-cell${cell.isToday ? " today" : ""}">
              <span class="habit-day-lbl">${cell.dowLabel}</span>
              <button
                type="button"
                class="habit-day-dot clickable${cell.scheduled ? "" : " offday"}"
                style="${fillStyle}"
                data-habit-cell-toggle="${escapeHtml(habit.id)}"
                data-habit-date="${escapeHtml(cell.dateISO)}"
                title="${escapeHtml(cell.dateISO)} (${cell.completed ? "Concluído — clique para limpar" : "Clique para marcar concluído"})"
              ></button>
            </div>
          `;
        })
        .join("");

      return `
        <article class="habit-card">
          <div class="habit-card-top">
            <div class="habit-card-info">
              <span
                class="habit-icon-badge"
                style="color:${escapeHtml(habit.color)};background-color:${hexToRgba(habit.color, 0.14)};border-color:${hexToRgba(habit.color, 0.3)}"
              >
                ${renderHabitIconSvg(habit.icon, 17)}
              </span>
              <div class="habit-card-titles">
                <div class="habit-name-row">
                  <h2 class="habit-name">${escapeHtml(habit.name)}</h2>
                </div>
                ${
                  habit.description
                    ? `<p class="habit-desc">${escapeHtml(habit.description)}</p>`
                    : ""
                }
                <div class="habit-submeta">
                  <span class="habit-submeta-chip">${escapeHtml(formatHabitFrequencyLabel(habit))}</span>
                  ${
                    habit.reminder_time
                      ? `<span class="habit-submeta-chip">· 🔔 ${escapeHtml(habit.reminder_time)}</span>`
                      : ""
                  }
                </div>
              </div>
            </div>

            <div class="habit-card-right">
              <div class="habit-hover-actions${isConfirmingDel ? " force-show" : ""}">
                <button
                  type="button"
                  class="btn-secondary"
                  style="height:26px;padding:0 8px;font-size:11.5px;"
                  data-edit-habit="${escapeHtml(habit.id)}"
                >Editar</button>
                <button
                  type="button"
                  class="btn-danger-ghost${isConfirmingDel ? " confirming" : ""}"
                  style="height:26px;padding:0 8px;font-size:11.5px;"
                  data-delete-habit="${escapeHtml(habit.id)}"
                >${isConfirmingDel ? "Excluir?" : "Excluir"}</button>
              </div>
              ${renderHabitControls(habit, todayIso, "habits")}
            </div>
          </div>

          ${
            showProgressBar
              ? `
            <div class="habit-progress-track">
              <div class="habit-progress-fill" style="width:${pct}%;background-color:${escapeHtml(habit.color)}"></div>
            </div>
          `
              : ""
          }

          <div class="habit-card-bottom">
            <div class="habit-week-strip">${cellsHtml}</div>
            <span class="habit-streak-badge${streak > 0 ? " active" : ""}">
              <span>🔥</span>
              <span>${streak} ${streak === 1 ? "dia" : "dias"}</span>
            </span>
          </div>
        </article>
      `;
    })
    .join("");

  return `<div class="habits-grid">${cardsHtml}</div>`;
}

function renderMainContent(): string {
  const todayIso = getTodayISO();
  const todayPretty = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date());

  let headerLeftHtml = "";
  let headerRightExtra = "";
  let bodyHtml = "";

  if (state.view.kind === "inbox") {
    headerLeftHtml = `<h1 class="view-title">Entrada</h1>`;
    const tasks = sortTasksChronologically(
      getPendingTasks().filter((t) => !t.project_id)
    );
    bodyHtml =
      tasks.length === 0
        ? `<div class="empty-state">Entrada limpa.<br/>Capture tarefas rápidas com Q ou cole uma rotina com Ctrl+Shift+V.</div>`
        : `<div class="task-list">${tasks.map((t) => renderTaskItem(t, true, false)).join("")}</div>`;
  } else if (state.view.kind === "today") {
    headerLeftHtml = `
      <h1 class="view-title">
        <span>Hoje</span>
        <span class="view-date-sub">${escapeHtml(todayPretty)}</span>
      </h1>
    `;
    const pending = sortTasksChronologically(getPendingTasks());
    const overdue = pending.filter(
      (t) => t.due_date !== null && t.due_date < todayIso
    );
    const todayTasks = pending.filter((t) => t.due_date === todayIso);
    const todayHabitsHtml = renderTodayHabitsSection();

    if (overdue.length === 0 && todayTasks.length === 0) {
      bodyHtml = `${todayHabitsHtml}<div class="empty-state">Nada agendado para hoje.<br/>Adicione uma tarefa acima ou importe sua rotina do dia.</div>`;
    } else {
      bodyHtml = [
        todayHabitsHtml,
        renderTaskSection("Atrasadas", overdue, {
          overdue: true,
          showDate: true,
          showProject: true,
        }),
        todayTasks.length > 0
          ? renderTaskSection("Hoje", todayTasks, {
              showDate: false,
              showProject: true,
            })
          : "",
      ].join("");
    }
  } else if (state.view.kind === "upcoming") {
    headerLeftHtml = `<h1 class="view-title">Em breve</h1>`;
    bodyHtml = renderUpcomingContent();
  } else if (state.view.kind === "habits") {
    headerLeftHtml = `<h1 class="view-title">Hábitos</h1>`;
    headerRightExtra = `
      <button type="button" class="btn-primary" id="btn-new-habit">
        + Novo hábito
      </button>
    `;
    bodyHtml = renderHabitsView();
  } else if (state.view.kind === "completed") {
    headerLeftHtml = `<h1 class="view-title">Concluídas</h1>`;
    const done = getCompletedTasks();
    if (done.length > 0) {
      headerRightExtra = `
        <button
          type="button"
          class="btn-danger-ghost${state.confirmClearCompleted ? " confirming" : ""}"
          id="btn-clear-completed"
        >
          ${state.confirmClearCompleted ? "Confirmar limpeza?" : "Limpar histórico"}
        </button>
      `;
    }
    bodyHtml =
      done.length === 0
        ? `<div class="empty-state">Nenhuma tarefa concluída ainda.</div>`
        : `<div class="task-list">${done.map((t) => renderTaskItem(t, true, true)).join("")}</div>`;
  } else {
    const project = findProject(state.view.projectId);
    if (!project) {
      state.view = { kind: "inbox" };
      return renderMainContent();
    }

    const isRenaming = state.renamingProjectId === project.id;
    const isConfirmingDel = state.confirmDeleteProjectId === project.id;

    headerLeftHtml = isRenaming
      ? `
        <div class="view-title">
          <span class="project-dot" style="background: ${escapeHtml(project.color)}"></span>
          <input
            type="text"
            class="project-rename-input"
            id="active-project-rename"
            value="${escapeHtml(project.name)}"
          />
        </div>
      `
      : `
        <h1 class="view-title">
          <span class="project-dot" style="background: ${escapeHtml(project.color)}"></span>
          <span>${escapeHtml(project.name)}</span>
        </h1>
      `;

    headerRightExtra = `
      <button type="button" class="btn-secondary" id="btn-rename-project">Renomear</button>
      <button
        type="button"
        class="btn-danger-ghost${isConfirmingDel ? " confirming" : ""}"
        id="btn-delete-project"
      >${isConfirmingDel ? "Excluir?" : "Excluir"}</button>
    `;

    const tasks = sortTasksChronologically(
      getPendingTasks().filter((t) => t.project_id === project.id)
    );
    bodyHtml =
      tasks.length === 0
        ? `<div class="empty-state">Nenhuma tarefa pendente neste projeto.<br/>Adicione acima ou importe um plano longo direto para cá.</div>`
        : `<div class="task-list">${tasks.map((t) => renderTaskItem(t, true, false)).join("")}</div>`;
  }

  return `
    <main class="main-area">
      <div class="main-scroll">
        <div class="main-column">
          <header class="view-header">
            <div class="view-header-left">
              ${
                state.sidebarCollapsed
                  ? `
                <button type="button" class="icon-btn" id="btn-expand-sidebar" title="Abrir barra lateral (Ctrl+B)">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2"/>
                    <line x1="9" y1="3" x2="9" y2="21"/>
                  </svg>
                </button>
              `
                  : ""
              }
              ${headerLeftHtml}
            </div>
            <div class="view-header-right">
              ${headerRightExtra}
              <button type="button" class="btn-secondary" id="btn-header-import" title="Importar texto longo ou rotina (Ctrl+Shift+V)">
                Importar texto longo
              </button>
            </div>
          </header>

          ${renderQuickAddBar()}
          ${bodyHtml}
        </div>
      </div>
    </main>
  `;
}

function renderStatusBar(): string {
  const isLocal = state.config.provider === "local";
  const counts = getCounts();
  return `
    <footer class="statusbar">
      <div class="statusbar-left">
        <button type="button" class="status-engine-btn" id="btn-status-settings" title="Configurações do motor (Ctrl+,)">
          <span class="status-dot ${isLocal ? "local" : "ai"}"></span>
          <span>${escapeHtml(providerStatusLabel(state.config.provider))}</span>
        </button>
        <span class="status-pill">${counts.totalPending} pendente${counts.totalPending === 1 ? "" : "s"}</span>
      </div>

      <div class="statusbar-right">
        <button type="button" class="status-engine-btn" id="btn-toggle-font" title="Alternar tipografia">
          ${state.fontFamily === "mono" ? "Mono" : "Sans"}
        </button>
        <div class="font-stepper">
          <button type="button" class="font-step-btn" id="btn-font-dec">A-</button>
          <span class="font-size-val">${state.fontSize}px</span>
          <button type="button" class="font-step-btn" id="btn-font-inc">A+</button>
        </div>
      </div>
    </footer>
  `;
}

function renderImportModal(): string {
  if (!state.importOpen) return "";

  if (state.importStep === 1) {
    const modeOptions: { value: ImportMode; label: string }[] = [
      { value: "auto", label: "Auto" },
      { value: "extrair", label: "Só extrair" },
      { value: "distribuir", label: "Distribuir" },
    ];

    return `
      <div class="modal-backdrop" id="import-backdrop">
        <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="import-title">
          <div class="modal-header">
            <div>
              <span class="modal-title" id="import-title">Importar texto longo / rotina</span>
              <span class="modal-subtitle">Passo 1 de 2</span>
            </div>
            <button type="button" class="icon-btn" id="btn-close-import" aria-label="Fechar">×</button>
          </div>

          <div class="modal-body">
            <textarea
              id="import-textarea"
              class="import-textarea"
              placeholder="Cole aqui qualquer texto livre: uma rotina gerada por IA, despejo mental, lista de tarefas ou cabeçalhos como Dia 1: / Dia 2:..."
              ${state.importLoading ? "disabled" : ""}
            >${escapeHtml(state.importText)}</textarea>

            ${
              state.config.provider === "local"
                ? `
              <div class="import-local-hint">
                Motor Local: separa por linha, cabeçalhos (<code>Dia 1:</code>), vírgulas ou <code>e</code> entre ações (ex: <code>amanhã pela manhã meditar, ler e me alongar</code>).
              </div>
            `
                : ""
            }

            <div class="import-controls-grid">
              <div class="field">
                <label class="field-label">Modo</label>
                <div class="segmented">
                  ${modeOptions
                    .map(
                      (m) => `
                    <button
                      type="button"
                      class="seg-btn${state.importMode === m.value ? " active" : ""}"
                      data-import-mode="${m.value}"
                      ${state.importLoading ? "disabled" : ""}
                    >${m.label}</button>
                  `
                    )
                    .join("")}
                </div>
              </div>

              <div class="field">
                <label class="field-label" for="input-import-start">Data de início</label>
                <input
                  id="input-import-start"
                  type="date"
                  class="compact-input"
                  value="${escapeHtml(state.importStartDate)}"
                  ${state.importLoading ? "disabled" : ""}
                />
              </div>

              <div class="field">
                <label class="field-label">Destino</label>
                ${renderCustomSelect({
                  id: "import-destination",
                  value: state.importDestination,
                  disabled: state.importLoading,
                  dropUp: true,
                  options: [
                    { value: "auto", label: "Auto (sugerir projeto)" },
                    { value: "inbox", label: "Entrada" },
                    ...state.store.projects.map((p) => ({
                      value: p.id,
                      label: `#${p.name}`,
                      dotColor: p.color,
                    })),
                  ],
                })}
              </div>
            </div>

            ${
              state.importError
                ? `<div class="alert alert-error"><span>${escapeHtml(state.importError)}</span></div>`
                : ""
            }
          </div>

          <div class="modal-footer">
            <span class="field-hint">Motor atual: ${providerShortLabel(state.config.provider)}</span>
            <div class="modal-footer-right">
              <button type="button" class="btn-secondary" id="btn-cancel-import">Cancelar</button>
              <button
                type="button"
                class="btn-primary"
                id="btn-run-interpret"
                ${state.importLoading ? "disabled" : ""}
              >
                ${
                  state.importLoading
                    ? `<span class="spinner"></span><span>Interpretando...</span>`
                    : `<span>Interpretar</span><span class="kbd-hint">Ctrl+Enter</span>`
                }
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const includedCount = state.importDrafts.filter(
    (d) => d.included && d.titulo.trim().length > 0
  ).length;

  const groups = new Map<string, PreviewDraftItem[]>();
  const sortedDrafts = [...state.importDrafts].sort((a, b) => {
    const da = a.data ?? "9999-99-99";
    const db = b.data ?? "9999-99-99";
    if (da !== db) return da.localeCompare(db);
    return (a.horario ?? "99:99").localeCompare(b.horario ?? "99:99");
  });

  for (const draft of sortedDrafts) {
    const key = draft.data ?? "__nodate__";
    const list = groups.get(key) ?? [];
    list.push(draft);
    groups.set(key, list);
  }

  const groupsHtml = Array.from(groups.entries())
    .map(([dateKey, items]) => {
      const label =
        dateKey === "__nodate__" ? "Sem data" : formatHumanDate(dateKey);
      return `
        <div class="preview-group">
          <div class="preview-group-label">${escapeHtml(label)}</div>
          ${items
            .map(
              (item) => `
            <div class="preview-row${item.included ? "" : " excluded"}">
              <div class="preview-row-main">
                <input
                  type="checkbox"
                  class="subtask-check"
                  data-preview-include="${escapeHtml(item.key)}"
                  ${item.included ? "checked" : ""}
                />
                <input
                  type="text"
                  class="compact-input"
                  data-preview-title="${escapeHtml(item.key)}"
                  value="${escapeHtml(item.titulo)}"
                />
                <input
                  type="date"
                  class="compact-input"
                  data-preview-date="${escapeHtml(item.key)}"
                  value="${escapeHtml(item.data ?? "")}"
                />
                <input
                  type="time"
                  class="compact-input"
                  data-preview-time="${escapeHtml(item.key)}"
                  value="${escapeHtml(item.horario ?? "")}"
                />
              </div>
              <div class="preview-row-extras">
                ${renderCustomSelect({
                  id: `preview-rec:${item.key}`,
                  value: item.recorrencia ?? "",
                  options: buildRecurrenceSelectOptions(),
                })}
                ${renderCustomSelect({
                  id: `preview-proj:${item.key}`,
                  value: item.projeto ?? "",
                  options: [
                    { value: "", label: "Projeto: padrão do destino" },
                    { value: "__inbox__", label: "Entrada (sem projeto)" },
                    ...state.store.projects.map((p) => ({
                      value: p.id,
                      label: `#${p.name}`,
                      dotColor: p.color,
                    })),
                    ...(item.projeto &&
                    item.projeto !== "__inbox__" &&
                    !findProject(item.projeto) &&
                    !findProjectByName(item.projeto)
                      ? [{ value: item.projeto, label: `#${item.projeto} (novo)` }]
                      : []),
                  ],
                })}
              </div>
              ${
                item.subtarefas.length > 0
                  ? `
                <ul class="preview-subtasks">
                  ${item.subtarefas.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
                </ul>
              `
                  : ""
              }
            </div>
          `
            )
            .join("")}
        </div>
      `;
    })
    .join("");

  return `
    <div class="modal-backdrop" id="import-backdrop">
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div class="modal-header">
          <div>
            <span class="modal-title" id="import-title">Prévia das tarefas extraídas</span>
            <span class="modal-subtitle">Passo 2 de 2</span>
          </div>
          <button type="button" class="icon-btn" id="btn-close-import" aria-label="Fechar">×</button>
        </div>

        <div class="modal-body">
          ${
            state.importSuggestedProject && state.importDestination === "auto"
              ? `
            <div class="project-suggestion-bar">
              <label>
                <input
                  type="checkbox"
                  class="subtask-check"
                  id="chk-suggested-project"
                  ${state.importCreateSuggestedProject ? "checked" : ""}
                />
                <span>Criar e vincular ao projeto <strong>"${escapeHtml(state.importSuggestedProject)}"</strong></span>
              </label>
            </div>
          `
              : ""
          }
          ${groupsHtml}
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="btn-import-back">
            Voltar e editar texto
          </button>
          <div class="modal-footer-right">
            <button
              type="button"
              class="btn-primary"
              id="btn-import-confirm"
              ${includedCount === 0 || state.importSaving ? "disabled" : ""}
            >
              ${
                state.importSaving
                  ? `<span class="spinner"></span><span>Adicionando...</span>`
                  : `Adicionar ${includedCount} tarefa${includedCount === 1 ? "" : "s"}`
              }
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderSettingsModal(): string {
  if (!state.settingsOpen) return "";
  const provider = state.draftConfig.provider;

  const fields =
    provider === "local"
      ? `
        <div class="local-engine-card">
          <strong>Motor Local (100% Offline)</strong> — interpreta linhas, turnos do dia, cabeçalhos (Dia 1:) e ações compostas separadas por vírgula ou "e" instantaneamente, sem API Key nem Ollama.
        </div>
      `
      : provider === "gemini"
        ? `
          <div class="field">
            <label class="field-label" for="input-gemini-key">API Key do Gemini</label>
            <div class="input-row">
              <input
                id="input-gemini-key"
                class="text-input mono"
                type="${state.showApiKey ? "text" : "password"}"
                placeholder="AIza..."
                value="${escapeHtml(state.draftConfig.gemini.api_key)}"
                autocomplete="off"
              />
              <button type="button" class="btn-secondary" id="btn-toggle-key">
                ${state.showApiKey ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="input-gemini-model">Modelo</label>
            <input
              id="input-gemini-model"
              class="text-input mono"
              type="text"
              placeholder="gemini-2.5-flash"
              value="${escapeHtml(state.draftConfig.gemini.model)}"
            />
          </div>
        `
        : `
          <div class="field">
            <label class="field-label" for="input-ollama-url">URL do Ollama</label>
            <input
              id="input-ollama-url"
              class="text-input mono"
              type="text"
              placeholder="http://localhost:11434/api/chat"
              value="${escapeHtml(state.draftConfig.ollama.url)}"
            />
          </div>
          <div class="field">
            <label class="field-label" for="input-ollama-model">Modelo instalado</label>
            <input
              id="input-ollama-model"
              class="text-input mono"
              type="text"
              placeholder="llama3.2 ou qwen2.5"
              value="${escapeHtml(state.draftConfig.ollama.model)}"
            />
          </div>
        `;

  return `
    <div class="modal-backdrop" id="settings-backdrop">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div class="modal-header">
          <h2 class="modal-title" id="settings-title">Configurações</h2>
          <button type="button" class="icon-btn" id="btn-close-settings" aria-label="Fechar">×</button>
        </div>

        <div class="modal-body">
          <div class="field">
            <label class="field-label">Motor para "Importar texto longo"</label>
            <div class="provider-tabs">
              <button type="button" class="provider-tab${provider === "local" ? " active" : ""}" data-set-provider="local">Local (Offline)</button>
              <button type="button" class="provider-tab${provider === "gemini" ? " active" : ""}" data-set-provider="gemini">Gemini</button>
              <button type="button" class="provider-tab${provider === "ollama" ? " active" : ""}" data-set-provider="ollama">Ollama</button>
            </div>
            <span class="field-hint">A barra de entrada rápida de 1 linha é sempre 100% local com chrono-node.</span>
          </div>

          ${fields}

          ${
            state.testResult
              ? `<div class="alert ${state.testResult.ok ? "alert-success" : "alert-error"}"><span>${escapeHtml(state.testResult.message)}</span></div>`
              : ""
          }
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-secondary" id="btn-test-connection" ${state.isTesting ? "disabled" : ""}>
            ${state.isTesting ? `<span class="spinner"></span><span>Testando...</span>` : "Testar conexão"}
          </button>
          <div class="modal-footer-right">
            <button type="button" class="btn-secondary" id="btn-cancel-settings">Cancelar</button>
            <button type="button" class="btn-primary" id="btn-save-settings" ${state.isSavingConfig ? "disabled" : ""}>
              ${state.isSavingConfig ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderHabitModal(): string {
  if (!state.habitModalOpen) return "";
  const d = state.habitDraft;
  const visibleIcons = d.showMoreIcons
    ? [...PRIMARY_HABIT_ICONS, ...EXTRA_HABIT_ICONS]
    : PRIMARY_HABIT_ICONS;

  const iconsHtml = visibleIcons
    .map((ic) => {
      const selected = d.icon === ic.key;
      const style = selected
        ? `border-color:${escapeHtml(d.color)};background-color:${hexToRgba(d.color, 0.16)};color:${escapeHtml(d.color)};`
        : "";
      return `
        <button
          type="button"
          class="habit-icon-choice${selected ? " selected" : ""}"
          style="${style}"
          data-habit-pick-icon="${escapeHtml(ic.key)}"
          title="${escapeHtml(ic.label)}"
        >
          ${renderHabitIconSvg(ic.key, 18)}
        </button>
      `;
    })
    .join("");

  const colorsHtml = HABIT_COLORS.map((hex) => {
    const selected = d.color.toLowerCase() === hex.toLowerCase();
    return `
      <button
        type="button"
        class="habit-color-swatch${selected ? " selected" : ""}"
        style="background-color:${escapeHtml(hex)}"
        data-habit-pick-color="${escapeHtml(hex)}"
        aria-label="Cor ${escapeHtml(hex)}"
      ></button>
    `;
  }).join("");

  const daysHtml = HABIT_WEEKDAY_LABELS.map((lbl, idx) => {
    const active = d.days_of_week.includes(idx);
    const style = active
      ? `background-color:${escapeHtml(d.color)};border-color:${escapeHtml(d.color)};color:#131418;`
      : "";
    return `
      <button
        type="button"
        class="habit-day-circle${active ? " active" : ""}"
        style="${style}"
        data-habit-toggle-day="${idx}"
      >${lbl}</button>
    `;
  }).join("");

  let targetInputsHtml = "";
  if (d.measure_type === "counter") {
    targetInputsHtml = `
      <div class="habit-target-row single">
        <div class="field">
          <label class="field-label" for="input-habit-target">Meta diária (vezes)</label>
          <input
            id="input-habit-target"
            type="number"
            min="1"
            step="1"
            class="compact-input"
            value="${escapeHtml(d.target)}"
          />
        </div>
      </div>
    `;
  } else if (d.measure_type === "duration") {
    targetInputsHtml = `
      <div class="habit-target-row single">
        <div class="field">
          <label class="field-label" for="input-habit-target">Meta em minutos</label>
          <input
            id="input-habit-target"
            type="number"
            min="1"
            step="1"
            class="compact-input"
            value="${escapeHtml(d.target)}"
          />
        </div>
      </div>
    `;
  } else if (d.measure_type === "value") {
    targetInputsHtml = `
      <div class="habit-target-row">
        <div class="field">
          <label class="field-label" for="input-habit-target">Meta</label>
          <input
            id="input-habit-target"
            type="number"
            min="0.1"
            step="any"
            class="compact-input"
            placeholder="5"
            value="${escapeHtml(d.target)}"
          />
        </div>
        <div class="field">
          <label class="field-label" for="input-habit-unit">Unidade</label>
          <input
            id="input-habit-unit"
            type="text"
            maxlength="16"
            class="compact-input"
            placeholder="km, L, págs..."
            value="${escapeHtml(d.unit)}"
          />
        </div>
      </div>
    `;
  }

  return `
    <div class="modal-backdrop" id="habit-modal-backdrop">
      <div class="modal modal-habit" role="dialog" aria-modal="true" aria-labelledby="habit-modal-title">
        <div class="modal-header">
          <h2 class="modal-title" id="habit-modal-title">
            ${d.editingId ? "Editar hábito" : "Novo hábito"}
          </h2>
          <button type="button" class="icon-btn" id="btn-close-habit-modal" aria-label="Fechar">×</button>
        </div>

        <div class="habit-modal-body" id="habit-modal-body">
          <section class="habit-section-card">
            <div class="field">
              <label class="field-label" for="input-habit-name">Nome do hábito</label>
              <input
                id="input-habit-name"
                type="text"
                class="habit-name-input"
                placeholder="Ex: Ler 20 páginas, Beber água, Meditar..."
                value="${escapeHtml(d.name)}"
                autocomplete="off"
              />
            </div>
            <div class="field">
              <label class="field-label" for="input-habit-desc">Descrição (opcional)</label>
              <input
                id="input-habit-desc"
                type="text"
                class="compact-input"
                placeholder="Motivo ou observação curta..."
                value="${escapeHtml(d.description)}"
                autocomplete="off"
              />
            </div>
          </section>

          <section class="habit-section-card">
            <span class="habit-section-title">Ícone do hábito</span>
            <div class="habit-icon-grid">${iconsHtml}</div>
            <button type="button" class="habit-more-icons-btn" id="btn-toggle-more-icons">
              ${d.showMoreIcons ? "Menos ícones ▴" : "Mais ícones ▾"}
            </button>
          </section>

          <section class="habit-section-card">
            <span class="habit-section-title">Cor do hábito</span>
            <div class="habit-color-grid">${colorsHtml}</div>
          </section>

          <section class="habit-section-card">
            <span class="habit-section-title">Frequência</span>
            <div class="habit-freq-pills">
              <button
                type="button"
                class="habit-freq-pill${d.frequency_mode === "daily" ? " active" : ""}"
                data-habit-freq="daily"
              >Todos os dias</button>
              <button
                type="button"
                class="habit-freq-pill${d.frequency_mode === "weekdays" ? " active" : ""}"
                data-habit-freq="weekdays"
              >Segunda a sexta</button>
              <button
                type="button"
                class="habit-freq-pill${d.frequency_mode === "custom" ? " active" : ""}"
                data-habit-freq="custom"
              >Personalizar dias</button>
            </div>
            <div class="habit-days-row">${daysHtml}</div>
          </section>

          <section class="habit-section-card">
            <span class="habit-section-title">Como medir</span>
            <div class="habit-measure-grid">
              <button
                type="button"
                class="habit-measure-card${d.measure_type === "boolean" ? " active" : ""}"
                data-habit-measure="boolean"
              >
                <span class="habit-measure-name">Sim/Não</span>
                <span class="habit-measure-desc">Marcar como feito ou não feito</span>
              </button>
              <button
                type="button"
                class="habit-measure-card${d.measure_type === "counter" ? " active" : ""}"
                data-habit-measure="counter"
              >
                <span class="habit-measure-name">Contador</span>
                <span class="habit-measure-desc">Número de vezes (ex: 3x por dia)</span>
              </button>
              <button
                type="button"
                class="habit-measure-card${d.measure_type === "duration" ? " active" : ""}"
                data-habit-measure="duration"
              >
                <span class="habit-measure-name">Duração</span>
                <span class="habit-measure-desc">Tempo dedicado (ex: 30 minutos)</span>
              </button>
              <button
                type="button"
                class="habit-measure-card${d.measure_type === "value" ? " active" : ""}"
                data-habit-measure="value"
              >
                <span class="habit-measure-name">Valor</span>
                <span class="habit-measure-desc">Valor com unidade (ex: 5km, 2L)</span>
              </button>
            </div>
            ${targetInputsHtml}
          </section>

          <section class="habit-section-card">
            <div class="habit-reminder-row">
              <div class="habit-reminder-left">
                <span class="habit-reminder-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
                    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
                  </svg>
                </span>
                <div class="habit-reminder-texts">
                  <span class="habit-section-title">Lembretes</span>
                  <span class="field-hint">Horário de notificação (opcional)</span>
                </div>
              </div>
              <div class="habit-reminder-controls">
                <input
                  id="input-habit-reminder"
                  type="time"
                  class="compact-input"
                  value="${escapeHtml(d.reminder_time)}"
                />
                ${
                  d.reminder_time
                    ? `<button type="button" class="btn-danger-ghost" id="btn-clear-habit-reminder" title="Limpar horário">Limpar</button>`
                    : ""
                }
              </div>
            </div>
          </section>

          ${
            d.error
              ? `<div class="alert alert-error"><span>${escapeHtml(d.error)}</span></div>`
              : ""
          }
        </div>

        <div class="modal-footer">
          <span></span>
          <div class="modal-footer-right">
            <button type="button" class="btn-secondary" id="btn-cancel-habit-modal">Cancelar</button>
            <button
              type="button"
              class="btn-primary"
              id="btn-save-habit"
              ${!d.name.trim() || d.saving ? "disabled" : ""}
            >
              ${d.saving ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function render(): void {
  appRoot.innerHTML = `
    <div class="app-frame">
      <div class="workspace">
        ${renderSidebar()}
        ${renderMainContent()}
      </div>
      ${renderStatusBar()}
    </div>
    ${renderHabitModal()}
    ${renderImportModal()}
    ${renderSettingsModal()}
  `;
  bindEvents();
}

// ============================================================================
// Event Binding
// ============================================================================

function bindEvents(): void {
  document
    .getElementById("btn-collapse-sidebar")
    ?.addEventListener("click", () => {
      state.sidebarCollapsed = true;
      render();
    });

  document
    .getElementById("btn-expand-sidebar")
    ?.addEventListener("click", () => {
      state.sidebarCollapsed = false;
      render();
    });

  document
    .getElementById("btn-quick-focus")
    ?.addEventListener("click", focusQuickInput);

  document
    .getElementById("btn-sidebar-import")
    ?.addEventListener("click", openImportModal);
  document
    .getElementById("btn-header-import")
    ?.addEventListener("click", openImportModal);

  document
    .getElementById("btn-sidebar-settings")
    ?.addEventListener("click", openSettingsModal);
  document
    .getElementById("btn-status-settings")
    ?.addEventListener("click", openSettingsModal);

  document.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nav = btn.dataset.nav as
        | "inbox"
        | "today"
        | "upcoming"
        | "habits"
        | "completed"
        | undefined;
      if (!nav) return;
      state.view = { kind: nav };
      state.confirmClearCompleted = false;
      state.confirmDeleteProjectId = null;
      state.confirmDeleteHabitId = null;
      state.renamingProjectId = null;
      render();
    });
  });

  // Habits interactions (Today section + Habits screen)
  document
    .getElementById("btn-toggle-today-habits")
    ?.addEventListener("click", () => {
      state.todayHabitsCollapsed = !state.todayHabitsCollapsed;
      render();
    });

  document
    .getElementById("btn-new-habit")
    ?.addEventListener("click", openNewHabitModal);

  document
    .querySelectorAll<HTMLButtonElement>("[data-habit-toggle-bool]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const habitId = btn.dataset.habitToggleBool;
        const dateISO = btn.dataset.habitDate ?? getTodayISO();
        const habit = state.store.habits.find((h) => h.id === habitId);
        if (!habit) return;
        const nextVal = isHabitCompletedOn(habit, dateISO) ? 0 : 1;
        void handleLogHabit(habit.id, dateISO, nextVal);
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-habit-delta]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const habitId = btn.dataset.habitId;
        const dateISO = btn.dataset.habitDate ?? getTodayISO();
        const delta = Number.parseFloat(btn.dataset.habitDelta ?? "0");
        const habit = state.store.habits.find((h) => h.id === habitId);
        if (!habit || !Number.isFinite(delta)) return;
        const current = getHabitValue(habit, dateISO);
        void handleLogHabit(habit.id, dateISO, Math.max(0, current + delta));
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-habit-edit-val]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.habitEditVal;
        if (!key) return;
        state.editingHabitValueKey = key;
        render();
        const inp = document.getElementById(
          "active-habit-val-input"
        ) as HTMLInputElement | null;
        if (inp) {
          inp.focus();
          inp.select();
        }
      });
    });

  const activeHabitValInput = document.getElementById(
    "active-habit-val-input"
  ) as HTMLInputElement | null;
  if (activeHabitValInput) {
    let done = false;
    const commit = (save: boolean) => {
      if (done) return;
      done = true;
      const habitId = activeHabitValInput.dataset.habitValId;
      const dateISO = activeHabitValInput.dataset.habitDate ?? getTodayISO();
      state.editingHabitValueKey = null;
      if (save && habitId) {
        const parsed = Number.parseFloat(
          activeHabitValInput.value.replace(",", ".")
        );
        if (Number.isFinite(parsed) && parsed >= 0) {
          void handleLogHabit(habitId, dateISO, parsed);
          return;
        }
      }
      render();
    };
    activeHabitValInput.addEventListener("blur", () => commit(true));
    activeHabitValInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        commit(false);
      }
    });
  }

  document
    .querySelectorAll<HTMLButtonElement>("[data-habit-cell-toggle]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const habitId = btn.dataset.habitCellToggle;
        const dateISO = btn.dataset.habitDate;
        const habit = state.store.habits.find((h) => h.id === habitId);
        if (!habit || !dateISO) return;
        const completed = isHabitCompletedOn(habit, dateISO);
        const nextVal = completed ? 0 : getHabitGoal(habit);
        void handleLogHabit(habit.id, dateISO, nextVal);
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-edit-habit]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const habit = state.store.habits.find(
          (h) => h.id === btn.dataset.editHabit
        );
        if (habit) openEditHabitModal(habit);
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-delete-habit]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.deleteHabit;
        if (!id) return;
        if (state.confirmDeleteHabitId === id) {
          void handleDeleteHabit(id);
        } else {
          state.confirmDeleteHabitId = id;
          render();
        }
      });
    });

  // Habit creation / edit modal bindings
  if (state.habitModalOpen) {
    document
      .getElementById("habit-modal-backdrop")
      ?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeHabitModal();
      });
    document
      .getElementById("btn-close-habit-modal")
      ?.addEventListener("click", closeHabitModal);
    document
      .getElementById("btn-cancel-habit-modal")
      ?.addEventListener("click", closeHabitModal);

    const nameInp = document.getElementById(
      "input-habit-name"
    ) as HTMLInputElement | null;
    nameInp?.addEventListener("input", () => {
      state.habitDraft.name = nameInp.value;
      state.habitDraft.error = null;
      const saveBtn = document.getElementById(
        "btn-save-habit"
      ) as HTMLButtonElement | null;
      if (saveBtn) {
        saveBtn.disabled = !nameInp.value.trim() || state.habitDraft.saving;
      }
    });
    nameInp?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void handleSaveHabit();
      }
    });

    const descInp = document.getElementById(
      "input-habit-desc"
    ) as HTMLInputElement | null;
    descInp?.addEventListener("input", () => {
      state.habitDraft.description = descInp.value;
    });

    document
      .querySelectorAll<HTMLButtonElement>("[data-habit-pick-icon]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const ic = btn.dataset.habitPickIcon;
          if (ic) {
            state.habitDraft.icon = ic;
            renderPreservingHabitModalScroll();
          }
        });
      });

    document
      .getElementById("btn-toggle-more-icons")
      ?.addEventListener("click", () => {
        state.habitDraft.showMoreIcons = !state.habitDraft.showMoreIcons;
        renderPreservingHabitModalScroll();
      });

    document
      .querySelectorAll<HTMLButtonElement>("[data-habit-pick-color]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const hex = btn.dataset.habitPickColor;
          if (hex) {
            state.habitDraft.color = hex;
            renderPreservingHabitModalScroll();
          }
        });
      });

    document
      .querySelectorAll<HTMLButtonElement>("[data-habit-freq]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const mode = btn.dataset.habitFreq as HabitFrequencyMode | undefined;
          if (!mode) return;
          state.habitDraft.frequency_mode = mode;
          if (mode === "daily") {
            state.habitDraft.days_of_week = [0, 1, 2, 3, 4, 5, 6];
          } else if (mode === "weekdays") {
            state.habitDraft.days_of_week = [0, 1, 2, 3, 4];
          }
          renderPreservingHabitModalScroll();
        });
      });

    document
      .querySelectorAll<HTMLButtonElement>("[data-habit-toggle-day]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const day = Number(btn.dataset.habitToggleDay);
          if (!Number.isInteger(day) || day < 0 || day > 6) return;
          const exists = state.habitDraft.days_of_week.includes(day);
          let nextDays = exists
            ? state.habitDraft.days_of_week.filter((d) => d !== day)
            : [...state.habitDraft.days_of_week, day].sort((a, b) => a - b);
          if (nextDays.length === 0) {
            nextDays = [day];
          }
          state.habitDraft.days_of_week = nextDays;
          state.habitDraft.frequency_mode = "custom";
          renderPreservingHabitModalScroll();
        });
      });

    document
      .querySelectorAll<HTMLButtonElement>("[data-habit-measure]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const m = btn.dataset.habitMeasure as HabitMeasureType | undefined;
          if (!m || m === state.habitDraft.measure_type) return;
          state.habitDraft.measure_type = m;
          if (m === "counter") {
            state.habitDraft.target = "3";
          } else if (m === "duration") {
            state.habitDraft.target = "30";
            state.habitDraft.unit = "min";
          } else if (m === "value") {
            state.habitDraft.target = "5";
            if (!state.habitDraft.unit || state.habitDraft.unit === "min") {
              state.habitDraft.unit = "km";
            }
          }
          renderPreservingHabitModalScroll();
        });
      });

    const targetInp = document.getElementById(
      "input-habit-target"
    ) as HTMLInputElement | null;
    targetInp?.addEventListener("input", () => {
      state.habitDraft.target = targetInp.value;
    });

    const unitInp = document.getElementById(
      "input-habit-unit"
    ) as HTMLInputElement | null;
    unitInp?.addEventListener("input", () => {
      state.habitDraft.unit = unitInp.value;
    });

    const remInp = document.getElementById(
      "input-habit-reminder"
    ) as HTMLInputElement | null;
    remInp?.addEventListener("change", () => {
      state.habitDraft.reminder_time = remInp.value;
      renderPreservingHabitModalScroll();
    });

    document
      .getElementById("btn-clear-habit-reminder")
      ?.addEventListener("click", () => {
        state.habitDraft.reminder_time = "";
        renderPreservingHabitModalScroll();
      });

    document
      .getElementById("btn-save-habit")
      ?.addEventListener("click", () => {
        void handleSaveHabit();
      });
  }

  document
    .querySelectorAll<HTMLButtonElement>("[data-nav-project]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const projectId = btn.dataset.navProject;
        if (!projectId) return;
        state.view = { kind: "project", projectId };
        state.confirmDeleteProjectId = null;
        state.renamingProjectId = null;
        render();
      });
    });

  document.getElementById("btn-add-project")?.addEventListener("click", () => {
    state.addingProject = !state.addingProject;
    render();
    if (state.addingProject) {
      const inp = document.getElementById(
        "input-new-project"
      ) as HTMLInputElement | null;
      inp?.focus();
    }
  });

  const newProjForm = document.getElementById("form-new-project");
  const newProjInput = document.getElementById(
    "input-new-project"
  ) as HTMLInputElement | null;
  if (newProjForm && newProjInput) {
    newProjForm.addEventListener("submit", (e) => {
      e.preventDefault();
      void handleCreateProject(newProjInput.value);
    });
    newProjInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        state.addingProject = false;
        render();
      }
    });
    newProjInput.addEventListener("blur", () => {
      if (!newProjInput.value.trim()) {
        state.addingProject = false;
        render();
      }
    });
  }

  document
    .getElementById("btn-rename-project")
    ?.addEventListener("click", () => {
      if (state.view.kind !== "project") return;
      state.renamingProjectId = state.view.projectId;
      render();
      const inp = document.getElementById(
        "active-project-rename"
      ) as HTMLInputElement | null;
      if (inp) {
        inp.focus();
        inp.select();
      }
    });

  const renameProjInput = document.getElementById(
    "active-project-rename"
  ) as HTMLInputElement | null;
  if (renameProjInput && state.view.kind === "project") {
    const projId = state.view.projectId;
    let done = false;
    const commit = (save: boolean) => {
      if (done) return;
      done = true;
      if (save) {
        void handleRenameProject(projId, renameProjInput.value);
      } else {
        state.renamingProjectId = null;
        render();
      }
    };
    renameProjInput.addEventListener("blur", () => commit(true));
    renameProjInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        commit(false);
      }
    });
  }

  document
    .getElementById("btn-delete-project")
    ?.addEventListener("click", () => {
      if (state.view.kind !== "project") return;
      const id = state.view.projectId;
      if (state.confirmDeleteProjectId === id) {
        void handleDeleteProject(id);
      } else {
        state.confirmDeleteProjectId = id;
        render();
      }
    });

  document
    .getElementById("btn-clear-completed")
    ?.addEventListener("click", () => {
      if (state.confirmClearCompleted) {
        void handleClearCompleted();
      } else {
        state.confirmClearCompleted = true;
        render();
      }
    });

  // Quick Add Bar (live highlight overlay + token badges)
  const quickForm = document.getElementById("quick-add-form");
  const quickInput = document.getElementById(
    "quick-add-input"
  ) as HTMLInputElement | null;
  const quickMirror = document.getElementById("quick-highlight-mirror");
  if (quickForm && quickInput) {
    const syncMirrorScroll = () => {
      if (quickMirror) {
        quickMirror.scrollLeft = quickInput.scrollLeft;
      }
    };
    quickInput.addEventListener("input", () => {
      state.quickInput = quickInput.value;
      if (quickMirror) {
        quickMirror.innerHTML = renderQuickHighlightHtml(state.quickInput);
        syncMirrorScroll();
      }
      const container = document.getElementById("quick-tokens-container");
      if (container) {
        container.innerHTML = renderQuickTokensHtml(state.quickInput);
      }
    });
    quickInput.addEventListener("scroll", syncMirrorScroll);
    quickInput.addEventListener("keyup", syncMirrorScroll);
    quickForm.addEventListener("submit", (e) => {
      e.preventDefault();
      void handleQuickAddSubmit();
    });
  }

  // Task interactions
  document
    .querySelectorAll<HTMLInputElement>("[data-toggle-task]")
    .forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = cb.dataset.toggleTask;
        if (id) void handleToggleTask(id);
      });
    });

  document
    .querySelectorAll<HTMLElement>("[data-start-edit-task]")
    .forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.dataset.startEditTask;
        if (!id) return;
        state.editingTaskId = id;
        render();
        const inp = document.getElementById(
          "active-task-edit"
        ) as HTMLInputElement | null;
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      });
    });

  const activeTaskEdit = document.getElementById(
    "active-task-edit"
  ) as HTMLInputElement | null;
  if (activeTaskEdit) {
    let finished = false;
    const finish = (save: boolean) => {
      if (finished) return;
      finished = true;
      const id = activeTaskEdit.dataset.editTaskId;
      state.editingTaskId = null;
      if (save && id) {
        const task = state.store.tasks.find((t) => t.id === id);
        const nextTitle = activeTaskEdit.value.trim();
        if (task && nextTitle && nextTitle !== task.title) {
          void handleUpdateTask({ ...task, title: nextTitle });
          return;
        }
      }
      render();
    };
    activeTaskEdit.addEventListener("blur", () => finish(true));
    activeTaskEdit.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    });
  }

  document
    .querySelectorAll<HTMLButtonElement>("[data-toggle-detail]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.toggleDetail;
        if (!id) return;
        state.expandedTaskId = state.expandedTaskId === id ? null : id;
        render();
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-close-detail]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        state.expandedTaskId = null;
        render();
      });
    });

  // Custom dark dropdown handlers
  document
    .querySelectorAll<HTMLButtonElement>("[data-dropdown-toggle]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.dropdownToggle;
        if (!id) return;
        state.openDropdownId = state.openDropdownId === id ? null : id;
        render();
        if (state.openDropdownId === id) {
          const activeOpt = document.querySelector<HTMLButtonElement>(
            `[data-dropdown-menu="${CSS.escape(id)}"] .custom-select-option.selected`
          );
          activeOpt?.focus();
        }
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-dropdown-pick]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.dropdownPick;
        const val = btn.dataset.dropdownValue ?? "";
        state.openDropdownId = null;
        if (!id) return;

        if (id === "import-destination") {
          state.importDestination = val;
          render();
          return;
        }

        if (id.startsWith("task-project:")) {
          const taskId = id.slice("task-project:".length);
          const task = state.store.tasks.find((t) => t.id === taskId);
          if (task) {
            void handleUpdateTask({ ...task, project_id: val || null });
          } else {
            render();
          }
          return;
        }

        if (id.startsWith("task-priority:")) {
          const taskId = id.slice("task-priority:".length);
          const task = state.store.tasks.find((t) => t.id === taskId);
          if (task) {
            void handleUpdateTask({
              ...task,
              priority: Number(val) as Priority,
            });
          } else {
            render();
          }
          return;
        }

        if (id.startsWith("task-recurrence:")) {
          const taskId = id.slice("task-recurrence:".length);
          const task = state.store.tasks.find((t) => t.id === taskId);
          if (task) {
            void handleUpdateTask({
              ...task,
              recurrence: (val || null) as RecurrenceRule | null,
            });
          } else {
            render();
          }
          return;
        }

        if (id.startsWith("preview-rec:")) {
          const key = id.slice("preview-rec:".length);
          const draft = state.importDrafts.find((d) => d.key === key);
          if (draft) {
            draft.recorrencia = (val || null) as RecurrenceRule | null;
          }
          render();
          return;
        }

        if (id.startsWith("preview-proj:")) {
          const key = id.slice("preview-proj:".length);
          const draft = state.importDrafts.find((d) => d.key === key);
          if (draft) {
            draft.projeto = val || null;
          }
          render();
          return;
        }

        render();
      });

      btn.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const menu = btn.closest<HTMLElement>("[data-dropdown-menu]");
          if (!menu) return;
          const opts = Array.from(
            menu.querySelectorAll<HTMLButtonElement>(".custom-select-option")
          );
          const idx = opts.indexOf(btn);
          const nextIdx =
            e.key === "ArrowDown"
              ? (idx + 1) % opts.length
              : (idx - 1 + opts.length) % opts.length;
          opts[nextIdx]?.focus();
        }
      });
    });

  // Expanded task detail fields
  document
    .querySelectorAll<HTMLInputElement>("[data-detail-date]")
    .forEach((inp) => {
      inp.addEventListener("change", () => {
        const task = state.store.tasks.find(
          (t) => t.id === inp.dataset.detailDate
        );
        if (task) {
          void handleUpdateTask({
            ...task,
            due_date: inp.value.trim() || null,
          });
        }
      });
    });

  document
    .querySelectorAll<HTMLInputElement>("[data-detail-time]")
    .forEach((inp) => {
      inp.addEventListener("change", () => {
        const task = state.store.tasks.find(
          (t) => t.id === inp.dataset.detailTime
        );
        if (task) {
          void handleUpdateTask({
            ...task,
            due_time: inp.value.trim() || null,
          });
        }
      });
    });

  document
    .querySelectorAll<HTMLTextAreaElement>("[data-detail-notes]")
    .forEach((ta) => {
      ta.addEventListener("blur", () => {
        const task = state.store.tasks.find(
          (t) => t.id === ta.dataset.detailNotes
        );
        const nextNotes = ta.value.trim() || null;
        if (task && nextNotes !== task.notes) {
          void handleUpdateTask({ ...task, notes: nextNotes });
        }
      });
    });

  document
    .querySelectorAll<HTMLInputElement>("[data-toggle-subtask]")
    .forEach((cb) => {
      cb.addEventListener("change", () => {
        const task = state.store.tasks.find((t) => t.id === cb.dataset.taskId);
        const subId = cb.dataset.toggleSubtask;
        if (!task || !subId) return;
        const nextSubs = task.subtasks.map((s) =>
          s.id === subId ? { ...s, completed: cb.checked } : s
        );
        void handleUpdateTask({ ...task, subtasks: nextSubs });
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-remove-subtask]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const task = state.store.tasks.find((t) => t.id === btn.dataset.taskId);
        const subId = btn.dataset.removeSubtask;
        if (!task || !subId) return;
        const nextSubs = task.subtasks.filter((s) => s.id !== subId);
        void handleUpdateTask({ ...task, subtasks: nextSubs });
      });
    });

  document
    .querySelectorAll<HTMLFormElement>("[data-add-subtask-form]")
    .forEach((form) => {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const taskId = form.dataset.addSubtaskForm;
        const task = state.store.tasks.find((t) => t.id === taskId);
        const inp = form.querySelector<HTMLInputElement>(
          "[data-add-subtask-input]"
        );
        const title = inp?.value.trim() ?? "";
        if (!task || !title) return;
        const nextSubs = [
          ...task.subtasks,
          { id: crypto.randomUUID(), title, completed: false },
        ];
        void handleUpdateTask({ ...task, subtasks: nextSubs });
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-delete-task]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.deleteTask;
        if (id) void handleDeleteTask(id);
      });
    });

  // Status bar typography controls
  document.getElementById("btn-toggle-font")?.addEventListener("click", () => {
    state.fontFamily = state.fontFamily === "mono" ? "sans" : "mono";
    applyTypographyPrefs();
    render();
  });

  document.getElementById("btn-font-dec")?.addEventListener("click", () => {
    state.fontSize = Math.max(12, state.fontSize - 1);
    applyTypographyPrefs();
    render();
  });

  document.getElementById("btn-font-inc")?.addEventListener("click", () => {
    state.fontSize = Math.min(20, state.fontSize + 1);
    applyTypographyPrefs();
    render();
  });

  // Import modal events
  if (state.importOpen) {
    document
      .getElementById("import-backdrop")
      ?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeImportModal();
      });
    document
      .getElementById("btn-close-import")
      ?.addEventListener("click", closeImportModal);
    document
      .getElementById("btn-cancel-import")
      ?.addEventListener("click", closeImportModal);

    if (state.importStep === 1) {
      const ta = document.getElementById(
        "import-textarea"
      ) as HTMLTextAreaElement | null;
      ta?.addEventListener("input", () => {
        state.importText = ta.value;
        state.importError = null;
      });

      document
        .querySelectorAll<HTMLButtonElement>("[data-import-mode]")
        .forEach((btn) => {
          btn.addEventListener("click", () => {
            const m = btn.dataset.importMode as ImportMode | undefined;
            if (m) {
              state.importMode = m;
              render();
            }
          });
        });

      const startInp = document.getElementById(
        "input-import-start"
      ) as HTMLInputElement | null;
      startInp?.addEventListener("change", () => {
        state.importStartDate = startInp.value || getTodayISO();
      });

      document
        .getElementById("btn-run-interpret")
        ?.addEventListener("click", () => {
          void handleParseLongText();
        });
    } else {
      const chkProj = document.getElementById(
        "chk-suggested-project"
      ) as HTMLInputElement | null;
      chkProj?.addEventListener("change", () => {
        state.importCreateSuggestedProject = chkProj.checked;
      });

      document
        .querySelectorAll<HTMLInputElement>("[data-preview-include]")
        .forEach((cb) => {
          cb.addEventListener("change", () => {
            const draft = state.importDrafts.find(
              (d) => d.key === cb.dataset.previewInclude
            );
            if (draft) {
              draft.included = cb.checked;
              render();
            }
          });
        });

      document
        .querySelectorAll<HTMLInputElement>("[data-preview-title]")
        .forEach((inp) => {
          inp.addEventListener("input", () => {
            const draft = state.importDrafts.find(
              (d) => d.key === inp.dataset.previewTitle
            );
            if (draft) draft.titulo = inp.value;
          });
        });

      document
        .querySelectorAll<HTMLInputElement>("[data-preview-date]")
        .forEach((inp) => {
          inp.addEventListener("change", () => {
            const draft = state.importDrafts.find(
              (d) => d.key === inp.dataset.previewDate
            );
            if (draft) {
              draft.data = inp.value || null;
              render();
            }
          });
        });

      document
        .querySelectorAll<HTMLInputElement>("[data-preview-time]")
        .forEach((inp) => {
          inp.addEventListener("change", () => {
            const draft = state.importDrafts.find(
              (d) => d.key === inp.dataset.previewTime
            );
            if (draft) draft.horario = inp.value || null;
          });
        });

      document
        .getElementById("btn-import-back")
        ?.addEventListener("click", () => {
          state.importStep = 1;
          render();
          window.requestAnimationFrame(() => {
            const ta = document.getElementById(
              "import-textarea"
            ) as HTMLTextAreaElement | null;
            ta?.focus();
          });
        });

      document
        .getElementById("btn-import-confirm")
        ?.addEventListener("click", () => {
          void handleConfirmImport();
        });
    }
  }

  // Settings modal events
  if (state.settingsOpen) {
    document
      .getElementById("settings-backdrop")
      ?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeSettingsModal();
      });
    document
      .getElementById("btn-close-settings")
      ?.addEventListener("click", closeSettingsModal);
    document
      .getElementById("btn-cancel-settings")
      ?.addEventListener("click", closeSettingsModal);

    document
      .querySelectorAll<HTMLButtonElement>("[data-set-provider]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const p = btn.dataset.setProvider as ProviderKind | undefined;
          if (p) {
            state.draftConfig.provider = p;
            state.testResult = null;
            render();
          }
        });
      });

    const geminiKey = document.getElementById(
      "input-gemini-key"
    ) as HTMLInputElement | null;
    geminiKey?.addEventListener("input", () => {
      state.draftConfig.gemini.api_key = geminiKey.value;
    });

    const geminiModel = document.getElementById(
      "input-gemini-model"
    ) as HTMLInputElement | null;
    geminiModel?.addEventListener("input", () => {
      state.draftConfig.gemini.model = geminiModel.value;
    });

    document.getElementById("btn-toggle-key")?.addEventListener("click", () => {
      state.showApiKey = !state.showApiKey;
      render();
    });

    const ollamaUrl = document.getElementById(
      "input-ollama-url"
    ) as HTMLInputElement | null;
    ollamaUrl?.addEventListener("input", () => {
      state.draftConfig.ollama.url = ollamaUrl.value;
    });

    const ollamaModel = document.getElementById(
      "input-ollama-model"
    ) as HTMLInputElement | null;
    ollamaModel?.addEventListener("input", () => {
      state.draftConfig.ollama.model = ollamaModel.value;
    });

    document
      .getElementById("btn-test-connection")
      ?.addEventListener("click", () => {
        void handleTestConnection();
      });
    document
      .getElementById("btn-save-settings")
      ?.addEventListener("click", () => {
        void handleSaveSettings();
      });
  }
}

// ============================================================================
// Global Keyboard Shortcuts
// ============================================================================

function isTypingInField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (state.openDropdownId) {
      e.preventDefault();
      state.openDropdownId = null;
      render();
      return;
    }
    if (state.settingsOpen) {
      e.preventDefault();
      closeSettingsModal();
      return;
    }
    if (state.habitModalOpen) {
      e.preventDefault();
      closeHabitModal();
      return;
    }
    if (state.importOpen) {
      e.preventDefault();
      closeImportModal();
      return;
    }
    if (state.expandedTaskId) {
      state.expandedTaskId = null;
      render();
      return;
    }
    if (
      state.confirmClearCompleted ||
      state.confirmDeleteProjectId ||
      state.confirmDeleteHabitId
    ) {
      state.confirmClearCompleted = false;
      state.confirmDeleteProjectId = null;
      state.confirmDeleteHabitId = null;
      render();
      return;
    }
  }

  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "v") {
    e.preventDefault();
    if (!state.settingsOpen) openImportModal();
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    if (state.importOpen && state.importStep === 1) {
      e.preventDefault();
      void handleParseLongText();
    }
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
    if (!state.importOpen && !state.settingsOpen) {
      e.preventDefault();
      state.sidebarCollapsed = !state.sidebarCollapsed;
      render();
    }
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key === ",") {
    e.preventDefault();
    if (state.settingsOpen) {
      closeSettingsModal();
    } else {
      openSettingsModal();
    }
    return;
  }

  if (
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    e.key.toLowerCase() === "q" &&
    !state.importOpen &&
    !state.settingsOpen &&
    !state.habitModalOpen &&
    !isTypingInField(e.target)
  ) {
    e.preventDefault();
    focusQuickInput();
  }
});

window.addEventListener("click", (e) => {
  if (!state.openDropdownId) return;
  const target = e.target as HTMLElement;
  if (!target.closest("[data-dropdown-root]")) {
    state.openDropdownId = null;
    render();
  }
});

async function bootstrap(): Promise<void> {
  applyTypographyPrefs();
  render();
  try {
    const [config, store] = await Promise.all([loadConfig(), getStore()]);
    state.config = config;
    state.store = {
      projects: store.projects ?? [],
      tasks: store.tasks ?? [],
      habits: store.habits ?? [],
    };
  } catch (err) {
    showToast(`Falha ao carregar dados locais: ${formatError(err)}`, "error");
  }
  render();
  focusQuickInput();
  checkHabitReminders();
  window.setInterval(checkHabitReminders, 30_000);
}

void bootstrap();
