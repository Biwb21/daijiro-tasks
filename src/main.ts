import "@fontsource/vt323/400.css";
import "./styles.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import {
  addTaskFocusMinutes,
  clearCompletedTasks,
  createHabit,
  createProject,
  createReadingGoal,
  createTask,
  createTasksBatch,
  deleteHabit,
  deleteProject,
  deleteReadingGoal,
  deleteTask,
  getAutostartEnabled,
  getPendingInkTasks,
  getReadingProgress,
  getStore,
  isTrayAvailable,
  loadConfig,
  logHabit,
  markInkTasksImported,
  moveTaskStatus,
  openInBluePages,
  parseLongText,
  playSoundNative,
  reorderDailyItems,
  reorderHabits,
  reorderTasks,
  rescheduleTask,
  saveConfig,
  sendSystemNotificationNative,
  setAutostartEnabled,
  type SoundKind,
  testConnection,
  testSystemNotification,
  toggleTask,
  updateHabit,
  updateProject,
  updateReadingGoal,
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
  jsDateToHabitDow,
  PRIMARY_HABIT_ICONS,
  renderHabitIconSvg,
} from "./habitCatalog";
import { initDragController } from "./dragController";
import { initKanbanDrag } from "./kanbanDrag";
import { initCalendarDrag } from "./calendarDrag";
import {
  buildMonthGrid,
  clampSelectedDateToMonth,
  formatCalendarDayHeading,
  formatCalendarMonthTitle,
  formatShortDayMonth,
  getDateRelationBadge,
  shiftMonth,
  type CalendarFilter,
} from "./calendarUtils";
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
import {
  getTaskStatus,
  makeHabitBlock,
  makeTaskBlock,
  normalizeDailyOrder,
  sortHabitsByOrder,
  sortTasksForList,
  type TimelineBlock,
} from "./timelineOrder";
import {
  computeHabitFocusMinutes,
  createPomodoroController,
  detectDurationMinutesFromTitle,
  formatClockMMSS,
  playWebAudioFallback,
  resolveDaijiroStatus,
  type PomodoroSnapshot,
} from "./pomodoroTimer";
import { renderDaijiroSpriteSvg, type DaijiroPose } from "./daijiroSprite";
import {
  bookBasename,
  computeHabitPagesFromSync,
  EMPTY_BLUE_PAGES_SYNC,
  formatBookProgressLabel,
  getBookProgressForPath,
  listDetectedBooks,
  shouldAutoCompleteTaskFromBook,
} from "./bluePagesSync";
import {
  computeReadingGoalStatus,
  getReadingBookTitle,
} from "./readingGoals";
import {
  filterPendingInkTasks,
  formatInkImportToast,
  formatInkOriginNote,
} from "./daijiroInkSync";
import type {
  AppConfig,
  BluePagesSync,
  CreateHabitInput,
  CreateTaskInput,
  Habit,
  HabitFrequencyMode,
  HabitMeasureType,
  ImportMode,
  InkSyncTask,
  Priority,
  Project,
  ProviderKind,
  ReadingGoal,
  ReadingGoalType,
  RecurrenceRule,
  Store,
  Task,
  TaskStatus,
} from "./types";

type ActiveView =
  | { kind: "inbox" }
  | { kind: "today" }
  | { kind: "upcoming" }
  | { kind: "calendar" }
  | { kind: "habits" }
  | { kind: "readings" }
  | { kind: "completed" }
  | { kind: "project"; projectId: string };

type ReadingsFilter = "active" | "completed" | "archived";

interface ReadingDraftState {
  editingId: string | null;
  book_path: string;
  manualPathMode: boolean;
  title: string;
  goal_type: ReadingGoalType;
  daily_pages: string;
  frequency_mode: "daily" | "custom";
  days_of_week: number[];
  deadline: string;
  saving: boolean;
  error: string | null;
}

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
  layoutMode: "list" | "board";
  boardHabitsCollapsed: boolean;
  boardAddingCol: TaskStatus | null;
  boardAddingText: string;
  calendarYear: number;
  calendarMonth: number;
  calendarSelectedDate: string;
  calendarFilter: CalendarFilter;
  calendarQuickInput: string;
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
  editingHabitValueKey: string | null; // "${context}:${habitId}"
  confirmDeleteHabitId: string | null;
  habitModalOpen: boolean;
  habitDraft: HabitDraftState;
  activeReminderHabitId: string | null;

  // Readings UI & Modal state
  readingsFilter: ReadingsFilter;
  confirmDeleteReadingId: string | null;
  readingModalOpen: boolean;
  readingDraft: ReadingDraftState;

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
  autostartEnabled: boolean;
  draftAutostartEnabled: boolean;
  trayAvailable: boolean;
  testingNotification: boolean;
  testingSound: boolean;
  showApiKey: boolean;
  isTesting: boolean;
  isSavingConfig: boolean;
  testResult: { ok: boolean; message: string } | null;

  // Custom dropdown state
  openDropdownId: string | null;

  // Blue Pages reading sync
  readingSync: BluePagesSync;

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
  notifications_enabled: true,
  notify_habits: true,
  notify_tasks: true,
  notify_pomodoro: true,
  task_reminder_lead_minutes: 0,
  minimize_to_tray: true,
  start_minimized: false,
  sound_enabled: true,
  blue_pages_binary: null,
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

function loadSavedLayoutMode(): "list" | "board" {
  return window.localStorage.getItem("daijiro_layout_mode") === "board"
    ? "board"
    : "list";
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

function createDefaultReadingDraft(): ReadingDraftState {
  const detected =
    typeof state !== "undefined" ? listDetectedBooks(state.readingSync) : [];
  return {
    editingId: null,
    book_path: detected[0]?.path ?? "",
    manualPathMode: detected.length === 0,
    title: "",
    goal_type: "daily",
    daily_pages: "15",
    frequency_mode: "daily",
    days_of_week: [0, 1, 2, 3, 4, 5, 6],
    deadline: formatDateISO(addDays(new Date(), 14)),
    saving: false,
    error: null,
  };
}

const state: AppState = {
  sidebarCollapsed: false,
  view: { kind: "today" },
  layoutMode: loadSavedLayoutMode(),
  boardHabitsCollapsed: false,
  boardAddingCol: null,
  boardAddingText: "",
  calendarYear: new Date().getFullYear(),
  calendarMonth: new Date().getMonth(),
  calendarSelectedDate: getTodayISO(),
  calendarFilter: "all",
  calendarQuickInput: "",
  store: { projects: [], tasks: [], habits: [], daily_order: {}, reading_goals: [] },

  fontSize: loadSavedFontSize(),
  fontFamily: loadSavedFontFamily(),

  quickInput: "",

  editingTaskId: null,
  expandedTaskId: null,
  confirmClearCompleted: false,

  addingProject: false,
  renamingProjectId: null,
  confirmDeleteProjectId: null,

  editingHabitValueKey: null,
  confirmDeleteHabitId: null,
  habitModalOpen: false,
  habitDraft: createDefaultHabitDraft(),
  activeReminderHabitId: null,

  readingsFilter: "active",
  confirmDeleteReadingId: null,
  readingModalOpen: false,
  readingDraft: {
    editingId: null,
    book_path: "",
    manualPathMode: true,
    title: "",
    goal_type: "daily",
    daily_pages: "15",
    frequency_mode: "daily",
    days_of_week: [0, 1, 2, 3, 4, 5, 6],
    deadline: formatDateISO(addDays(new Date(), 14)),
    saving: false,
    error: null,
  },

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
  autostartEnabled: false,
  draftAutostartEnabled: false,
  trayAvailable: true,
  testingNotification: false,
  testingSound: false,
  showApiKey: false,
  isTesting: false,
  isSavingConfig: false,
  testResult: null,

  openDropdownId: null,

  readingSync: structuredClone(EMPTY_BLUE_PAGES_SYNC),

  toast: null,
};

let toastTimer: number | null = null;
let toastLeaveTimer: number | null = null;
let lastToggledTaskId: string | null = null;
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
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  if (toastLeaveTimer !== null) {
    window.clearTimeout(toastLeaveTimer);
    toastLeaveTimer = null;
  }

  const existing = document.getElementById("app-toast");
  if (
    existing &&
    !existing.classList.contains("toast-leaving") &&
    existing.textContent === message
  ) {
    state.toast = { message, kind };
    existing.className = `toast ${kind}`;
  } else {
    state.toast = { message, kind };
    renderToast();
  }

  toastTimer = window.setTimeout(() => {
    toastTimer = null;
    const el = document.getElementById("app-toast");
    if (!el) {
      state.toast = null;
      return;
    }
    el.classList.add("toast-leaving");
    toastLeaveTimer = window.setTimeout(() => {
      toastLeaveTimer = null;
      state.toast = null;
      renderToast();
    }, 160);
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

// ============================================================================
// Pomodoro / Focus Timer Engine & Isolated UI
// ============================================================================

let pomodoroIntervalId: number | null = null;
let editingCustomFocus = false;
let editingCustomBreak = false;
let pomoConfigAllowPicker = false;
let pomoTargetPickerOpen = false;
let lastAppliedWindowTitle = "Daijiro Tasks";

let daijiroTempMood: { pose: DaijiroPose; text: string } | null = null;
let daijiroMoodTimer: number | null = null;
let daijiroHop = false;
let daijiroHopTimer: number | null = null;
let lastRenderedDaijiroPose: DaijiroPose | null = null;

function isTodayAllDone(): boolean {
  const now = new Date();
  const todayIso = getTodayISO(now);
  const hasTasksToday = state.store.tasks.some((t) => t.due_date === todayIso);
  const hasHabitsToday = (state.store.habits ?? []).some((h) =>
    isHabitScheduledOn(h, now)
  );
  if (!hasTasksToday && !hasHabitsToday) return false;
  const counts = getCounts();
  return counts.today === 0 && counts.habitsPendingToday === 0;
}

function getOrCreateTopPomodoroLine(): HTMLDivElement {
  let el = document.getElementById("top-pomodoro-line") as HTMLDivElement | null;
  if (!el) {
    el = document.createElement("div");
    el.id = "top-pomodoro-line";
    el.className = "top-pomo-line";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<div class="top-pomo-fill"><span class="top-pomo-shimmer"></span></div>`;
    document.body.appendChild(el);
  }
  return el;
}

function updateTopPomodoroLine(snap: PomodoroSnapshot): void {
  const line = getOrCreateTopPomodoroLine();
  const fill = line.querySelector<HTMLElement>(".top-pomo-fill");
  const visible = snap.phase !== "idle" && snap.phase !== "configuring";
  const isPaused = snap.phase === "paused" || snap.phase === "break_paused";
  const isCompleted = snap.phase === "completed";
  const isBreak = snap.phase === "break_running" || snap.phase === "break_paused";
  const isHabitFocus =
    !isBreak && snap.target?.kind === "habit" && Boolean(snap.target.color);

  line.classList.toggle("visible", visible);
  line.classList.toggle("paused", visible && isPaused);
  line.classList.toggle("completed", visible && isCompleted);
  line.classList.toggle("break", visible && isBreak);

  if (!visible) {
    if (fill) {
      fill.style.width = "0%";
      fill.classList.add("empty");
    }
    return;
  }

  let liquidBg =
    "linear-gradient(90deg, rgba(186, 154, 96, 0.35) 0%, rgba(212, 184, 128, 0.78) 65%, #e2d8bd 100%)";
  let liquidTip = "#e2d8bd";
  let liquidGlow = "rgba(212, 184, 128, 0.22)";

  if (isBreak) {
    liquidBg =
      "linear-gradient(90deg, rgba(96, 165, 142, 0.32) 0%, rgba(126, 194, 170, 0.82) 70%, #9fd8c4 100%)";
    liquidTip = "#9fd8c4";
    liquidGlow = "rgba(126, 194, 170, 0.22)";
  } else if (isHabitFocus && snap.target) {
    const c = snap.target.color;
    liquidBg = `linear-gradient(90deg, ${hexToRgba(c, 0.35)} 0%, ${hexToRgba(c, 0.78)} 65%, ${hexToRgba(c, 0.95)} 100%)`;
    liquidTip = c;
    liquidGlow = hexToRgba(c, 0.24);
  }

  line.style.setProperty("--liquid-bg", liquidBg);
  line.style.setProperty("--liquid-tip", liquidTip);
  line.style.setProperty("--liquid-glow", liquidGlow);

  const ratio = getPomodoroProgressRatio(snap);
  if (fill) {
    fill.classList.toggle("empty", ratio <= 0.002);
    fill.style.width = `${(ratio * 100).toFixed(3)}%`;
  }
}

function triggerDaijiroMood(
  pose: DaijiroPose,
  text: string,
  durationMs: number,
  hop = true
): void {
  daijiroTempMood = { pose, text };
  if (daijiroMoodTimer !== null) window.clearTimeout(daijiroMoodTimer);
  daijiroMoodTimer = window.setTimeout(() => {
    daijiroMoodTimer = null;
    daijiroTempMood = null;
    updateDaijiroFooterDOM(pomodoro.getSnapshot());
  }, durationMs);

  if (hop) {
    daijiroHop = true;
    if (daijiroHopTimer !== null) window.clearTimeout(daijiroHopTimer);
    daijiroHopTimer = window.setTimeout(() => {
      daijiroHopTimer = null;
      daijiroHop = false;
      document
        .getElementById("btn-daijiro-avatar")
        ?.classList.remove("hop");
    }, 320);
  }

  updateDaijiroFooterDOM(pomodoro.getSnapshot());
}

function updateDaijiroFooterDOM(snap: PomodoroSnapshot): void {
  const status = resolveDaijiroStatus({
    snap,
    todayAllDone: isTodayAllDone(),
    tempMood: daijiroTempMood,
  });

  const avatarBtn = document.getElementById("btn-daijiro-avatar");
  if (avatarBtn) {
    if (status.pose !== lastRenderedDaijiroPose) {
      lastRenderedDaijiroPose = status.pose;
      avatarBtn.innerHTML = renderDaijiroSpriteSvg(status.pose);
    }
    avatarBtn.classList.toggle("hop", daijiroHop);
    avatarBtn.title =
      snap.phase === "idle"
        ? "Fazer carinho no Daijiro"
        : snap.expanded
          ? "Minimizar Modo Foco"
          : "Abrir Modo Foco";
  }

  const dotEl = document.querySelector<HTMLElement>("[data-daijiro-status-dot]");
  if (dotEl) {
    dotEl.className = `daijiro-status-dot ${status.dotKind}`;
  }

  const textEl = document.querySelector<HTMLElement>("[data-daijiro-status-text]");
  if (textEl && textEl.textContent !== status.text) {
    textEl.textContent = status.text;
  }

  const freeFocusBtn = document.getElementById(
    "btn-footer-free-focus"
  ) as HTMLButtonElement | null;
  if (freeFocusBtn) {
    freeFocusBtn.hidden = snap.phase !== "idle";
  }
}

function sendSystemNotification(title: string, body: string): void {
  if (!state.config.notifications_enabled || !state.config.notify_pomodoro) {
    return;
  }
  void sendSystemNotificationNative(title, body).catch(() => {});
}

function syncWindowTitle(snap: PomodoroSnapshot): void {
  let nextTitle = "Daijiro Tasks";
  if (
    snap.target &&
    (snap.phase === "running" ||
      snap.phase === "paused" ||
      snap.phase === "break_running" ||
      snap.phase === "break_paused")
  ) {
    const prefix = snap.phase.startsWith("break") ? "Pausa " : "";
    nextTitle = `${prefix}${formatClockMMSS(snap.remainingSeconds)} · ${snap.target.title} — Daijiro Tasks`;
  }
  if (nextTitle === lastAppliedWindowTitle) return;
  lastAppliedWindowTitle = nextTitle;
  document.title = nextTitle;
  try {
    void getCurrentWindow().setTitle(nextTitle).catch(() => {});
  } catch {
    // Fallback web fora do runtime Tauri
  }
}

function syncPomodoroTicker(snap: PomodoroSnapshot): void {
  const needsTick = snap.phase === "running" || snap.phase === "break_running";
  if (needsTick && pomodoroIntervalId === null) {
    pomodoroIntervalId = window.setInterval(() => {
      pomodoro.tick();
    }, 250);
  } else if (!needsTick && pomodoroIntervalId !== null) {
    window.clearInterval(pomodoroIntervalId);
    pomodoroIntervalId = null;
  }
}

function getPomodoroAccentColor(snap: PomodoroSnapshot): string {
  if (snap.phase === "break_running" || snap.phase === "break_paused") {
    return "#7ec2aa";
  }
  return snap.target?.color || "#e2dfd5";
}

function getPomodoroProgressRatio(snap: PomodoroSnapshot): number {
  if (snap.phase === "completed") return 1;
  if (snap.totalSeconds <= 0) return 0;
  return Math.max(
    0,
    Math.min(1, (snap.totalSeconds - snap.remainingSeconds) / snap.totalSeconds)
  );
}

function renderPomodoroSegments(
  count: number,
  ratio: number,
  color: string
): string {
  const filledCount = Math.round(ratio * count);
  const items: string[] = [];
  for (let i = 0; i < count; i++) {
    const filled = i < filledCount;
    items.push(
      `<span class="pomo-seg${filled ? " filled" : ""}" data-pomo-seg="${i}" style="${filled ? `background-color:${escapeHtml(color)}` : ""}"></span>`
    );
  }
  return items.join("");
}

function updatePomodoroTickDOM(snap: PomodoroSnapshot): void {
  const clockStr = formatClockMMSS(snap.remainingSeconds);
  document.querySelectorAll<HTMLElement>("[data-pomo-clock]").forEach((el) => {
    if (el.textContent !== clockStr) el.textContent = clockStr;
  });

  const ratio = getPomodoroProgressRatio(snap);
  const color = getPomodoroAccentColor(snap);
  document
    .querySelectorAll<HTMLElement>("[data-pomo-segments]")
    .forEach((group) => {
      const segs = group.querySelectorAll<HTMLElement>("[data-pomo-seg]");
      const filledCount = Math.round(ratio * segs.length);
      segs.forEach((seg, idx) => {
        const filled = idx < filledCount;
        seg.classList.toggle("filled", filled);
        seg.style.backgroundColor = filled ? color : "";
      });
    });

  const elapsedMins = Math.floor(snap.elapsedFocusSeconds / 60);
  document
    .querySelectorAll<HTMLButtonElement>("[data-pomo-finish]")
    .forEach((btn) => {
      const compact = btn.dataset.pomoFinish === "compact";
      if (snap.phase === "running" || snap.phase === "paused") {
        btn.textContent =
          elapsedMins >= 1
            ? compact
              ? `Salvar (${elapsedMins}m)`
              : `Encerrar e salvar (${elapsedMins}m)`
            : "Cancelar";
      }
    });

  syncWindowTitle(snap);
  updateTopPomodoroLine(snap);
  updateDaijiroFooterDOM(snap);
}

async function persistPomodoroFocusMinutes(
  snap: PomodoroSnapshot,
  savedMinutes: number
): Promise<void> {
  const target = snap.target;
  if (!target || savedMinutes <= 0) return;

  if (target.kind === "free") {
    showToast(`+${savedMinutes} min de foco livre concluídos!`, "success");
    return;
  }

  if (target.kind === "reading") {
    showToast(`+${savedMinutes} min de leitura em "${target.title}".`, "success");
    return;
  }

  if (target.kind === "habit") {
    const habit = state.store.habits.find((h) => h.id === target.id);
    if (!habit) return;
    const prevVal = getHabitValue(habit, target.dateISO);
    const nextVal = prevVal + savedMinutes;
    const goal = getHabitGoal(habit);
    await handleLogHabit(habit.id, target.dateISO, nextVal);
    if (nextVal >= goal - 1e-9) {
      showToast(`Meta de hoje concluída em "${habit.name}"!`, "success");
    } else {
      showToast(`+${savedMinutes} min salvos em "${habit.name}".`, "success");
    }
    return;
  }

  try {
    const updatedTask = await addTaskFocusMinutes(target.id, savedMinutes);
    const idx = state.store.tasks.findIndex((t) => t.id === updatedTask.id);
    if (idx !== -1) state.store.tasks[idx] = updatedTask;
    showToast(`+${savedMinutes} min focados em "${updatedTask.title}".`, "success");
    render();
  } catch (err) {
    showToast(`Erro ao salvar tempo focado: ${formatError(err)}`, "error");
  }
}

let configLoaded = false;

function playAppSound(kind: SoundKind): void {
  if (pomodoro.getSnapshot().muted) return;
  void playSoundNative(kind).catch((err) => {
    console.error("[audio]", err);
    playWebAudioFallback(kind);
  });
}

const pomodoro = createPomodoroController({
  initialMuted: window.localStorage.getItem("daijiro_pomo_muted") === "1",
  onTick(snap) {
    updatePomodoroTickDOM(snap);
  },
  onStateChange(snap) {
    window.localStorage.setItem("daijiro_pomo_muted", snap.muted ? "1" : "0");
    if (configLoaded && state.config.sound_enabled !== !snap.muted) {
      state.config.sound_enabled = !snap.muted;
      if (state.settingsOpen) {
        state.draftConfig.sound_enabled = !snap.muted;
      }
      void saveConfig(state.config).catch(() => {});
    }
    syncPomodoroTicker(snap);
    syncWindowTitle(snap);
    updateTopPomodoroLine(snap);
    renderPomodoroUI();
    updateDaijiroFooterDOM(snap);
  },
  onFocusComplete(snap, savedMinutes) {
    playAppSound("focus_complete");
    triggerDaijiroMood("happy", "Ciclo concluído! Daijiro aprova.", 3500, true);
    const targetName = snap.target?.title ?? "Sessão";
    sendSystemNotification(
      "Daijiro Tasks · Foco concluído",
      `${targetName} (+${savedMinutes} min)`
    );
    void persistPomodoroFocusMinutes(snap, savedMinutes);
  },
  onBreakComplete(_snap) {
    playAppSound("break_complete");
    showToast("Pausa concluída! Pronto para focar.", "info");
    sendSystemNotification(
      "Daijiro Tasks · Pausa concluída",
      "Pronto para iniciar o próximo bloco."
    );
  },
});

function openHabitFocus(habitId: string, dateISO: string): void {
  const habit = state.store.habits.find((h) => h.id === habitId);
  if (!habit || habit.measure_type !== "duration") return;
  const logged = getHabitValue(habit, dateISO);
  const goal = getHabitGoal(habit);
  const suggested = computeHabitFocusMinutes(goal, logged);
  editingCustomFocus = false;
  editingCustomBreak = false;
  pomoConfigAllowPicker = false;
  pomoTargetPickerOpen = false;
  pomodoro.openConfigure(
    {
      kind: "habit",
      id: habit.id,
      title: habit.name,
      color: habit.color,
      dateISO,
      targetMinutes: goal,
      loggedBefore: logged,
    },
    suggested
  );
}

function openReadingFocus(goalId: string): void {
  const goal = (state.store.reading_goals ?? []).find((g) => g.id === goalId);
  if (!goal) return;
  const book = getBookProgressForPath(state.readingSync, goal.book_path);
  const title = getReadingBookTitle(goal, book);
  editingCustomFocus = false;
  editingCustomBreak = false;
  pomoConfigAllowPicker = false;
  pomoTargetPickerOpen = false;
  pomodoro.openConfigure(
    {
      kind: "reading",
      id: goal.id,
      title,
      color: "#8aa8d6",
      bookPath: goal.book_path,
    },
    25
  );
}

function openTaskFocus(taskId: string): void {
  const task = state.store.tasks.find((t) => t.id === taskId);
  if (!task || task.completed) return;
  const detected = detectDurationMinutesFromTitle(task.title);
  const suggested = detected ?? 25;
  editingCustomFocus = false;
  editingCustomBreak = false;
  pomoConfigAllowPicker = false;
  pomoTargetPickerOpen = false;
  pomodoro.openConfigure(
    {
      kind: "task",
      id: task.id,
      title: task.title,
      color: "#e2dfd5",
      focusedBefore: task.focused_minutes ?? 0,
    },
    suggested
  );
}

function openFreeFocusModal(): void {
  editingCustomFocus = false;
  editingCustomBreak = false;
  pomoConfigAllowPicker = true;
  pomoTargetPickerOpen = false;
  pomodoro.openConfigure(
    {
      kind: "free",
      id: "free",
      title: "Foco livre",
      color: "#e2dfd5",
    },
    25
  );
}

function renderPomodoroTargetMeta(snap: PomodoroSnapshot): string {
  const t = snap.target;
  if (!t) return "";
  if (t.kind === "free") return "Foco livre";
  if (t.kind === "reading") {
    const goal = (state.store.reading_goals ?? []).find((g) => g.id === t.id);
    if (!goal) return "Leitura · Blue Pages";
    const status = computeReadingGoalStatus(goal, state.readingSync, getTodayISO());
    if (status.todayTarget !== null && status.scheduledToday) {
      return status.totalProgressLabel
        ? `${status.pagesReadToday} / ${status.todayTarget} págs hoje · ${status.totalProgressLabel}`
        : `${status.pagesReadToday} / ${status.todayTarget} págs hoje`;
    }
    return status.totalProgressLabel || "Leitura · Blue Pages";
  }
  if (t.kind === "habit") {
    const liveHabit = state.store.habits.find((h) => h.id === t.id);
    const logged = liveHabit ? getHabitValue(liveHabit, t.dateISO) : t.loggedBefore;
    return `${formatHabitNumber(logged)} / ${formatHabitNumber(t.targetMinutes)} min`;
  }
  const liveTask = state.store.tasks.find((tk) => tk.id === t.id);
  const focused = liveTask ? (liveTask.focused_minutes ?? 0) : t.focusedBefore;
  return focused > 0 ? `⏱ ${focused}m focados` : "Tarefa";
}

function renderSoundIconSvg(muted: boolean): string {
  if (muted) {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  }
  return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
}

function renderPomodoroCompletedSummary(snap: PomodoroSnapshot): {
  headline: string;
  actionsHtml: string;
} {
  const t = snap.target;
  if (!t) {
    return { headline: "Ciclo concluído", actionsHtml: "" };
  }

  if (t.kind === "reading") {
    const headline = `+${snap.lastSavedMinutes} min de leitura em ${t.title}`;
    const actionsHtml = `
      <button type="button" class="btn-secondary" data-pomo-start-break>
        Iniciar pausa (${snap.breakDurationMin}m)
      </button>
      <button type="button" class="btn-primary" data-pomo-next-block="${snap.focusDurationMin}">
        Novo bloco (${snap.focusDurationMin}m)
      </button>
      <button type="button" class="btn-secondary" data-pomo-close>
        Fechar
      </button>
    `;
    return { headline, actionsHtml };
  }

  if (t.kind === "habit") {
    const liveHabit = state.store.habits.find((h) => h.id === t.id);
    const logged = liveHabit ? getHabitValue(liveHabit, t.dateISO) : t.loggedBefore;
    const reachedGoal = logged >= t.targetMinutes - 1e-9;
    const headline = reachedGoal
      ? `Meta de hoje concluída! (+${snap.lastSavedMinutes} min salvos)`
      : `+${snap.lastSavedMinutes} min salvos em ${t.title} (${formatHabitNumber(logged)} / ${formatHabitNumber(t.targetMinutes)} min)`;

    const nextMin = computeHabitFocusMinutes(t.targetMinutes, logged);
    const actionsHtml = `
      <button type="button" class="btn-secondary" data-pomo-start-break>
        Iniciar pausa (${snap.breakDurationMin}m)
      </button>
      ${
        !reachedGoal
          ? `<button type="button" class="btn-primary" data-pomo-next-block="${nextMin}">Novo bloco (${nextMin}m)</button>`
          : `<button type="button" class="btn-primary" data-pomo-close>Fechar</button>`
      }
      ${
        !reachedGoal
          ? `<button type="button" class="btn-secondary" data-pomo-close>Fechar</button>`
          : ""
      }
    `;
    return { headline, actionsHtml };
  }

  if (t.kind === "free") {
    const headline = `+${snap.lastSavedMinutes} min de foco livre concluídos!`;
    const actionsHtml = `
      <button type="button" class="btn-secondary" data-pomo-start-break>
        Iniciar pausa (${snap.breakDurationMin}m)
      </button>
      <button type="button" class="btn-primary" data-pomo-next-block="${snap.focusDurationMin}">
        Novo bloco (${snap.focusDurationMin}m)
      </button>
      <button type="button" class="btn-secondary" data-pomo-close>
        Fechar
      </button>
    `;
    return { headline, actionsHtml };
  }

  const headline = `+${snap.lastSavedMinutes} min focados salvos em ${t.title}`;
  const actionsHtml = `
    <button type="button" class="btn-primary" data-pomo-complete-task="${escapeHtml(t.id)}">
      Concluir tarefa
    </button>
    <button type="button" class="btn-secondary" data-pomo-start-break>
      Iniciar pausa (${snap.breakDurationMin}m)
    </button>
    <button type="button" class="btn-secondary" data-pomo-close>
      Continuar sem concluir
    </button>
  `;
  return { headline, actionsHtml };
}

function renderPomodoroBar(): void {
  const barRoot = document.getElementById("pomodoro-bar-root");
  if (!barRoot) return;
  const snap = pomodoro.getSnapshot();

  const showBar =
    snap.target !== null &&
    !snap.expanded &&
    (snap.phase === "running" ||
      snap.phase === "paused" ||
      snap.phase === "completed" ||
      snap.phase === "break_running" ||
      snap.phase === "break_paused");

  if (!showBar || !snap.target) {
    barRoot.innerHTML = "";
    return;
  }

  const accentColor = getPomodoroAccentColor(snap);
  const elapsedMins = Math.floor(snap.elapsedFocusSeconds / 60);
  const isBreak = snap.phase === "break_running" || snap.phase === "break_paused";
  const isPaused = snap.phase === "paused" || snap.phase === "break_paused";

  const phaseLabel =
    snap.phase === "completed"
      ? "CONCLUÍDO"
      : isBreak
        ? isPaused
          ? "PAUSA · PAUSADA"
          : "PAUSA"
        : isPaused
          ? "FOCO · PAUSADO"
          : "FOCO";

  if (snap.phase === "completed") {
    const { headline, actionsHtml } = renderPomodoroCompletedSummary(snap);
    barRoot.innerHTML = `
      <div class="pomodoro-bar completed">
        <div class="pomo-bar-left">
          <span class="pomo-phase-badge done">CONCLUÍDO</span>
          <span class="pomo-bar-title">${escapeHtml(headline)}</span>
        </div>
        <div class="pomo-bar-actions">
          ${actionsHtml}
        </div>
      </div>
    `;
    bindPomodoroEvents(barRoot);
    return;
  }

  barRoot.innerHTML = `
    <div class="pomodoro-bar">
      <div class="pomo-bar-left">
        <span class="pomo-phase-badge${isBreak ? " break" : ""}" style="border-color:${hexToRgba(accentColor, 0.35)};color:${escapeHtml(accentColor)}">
          ${phaseLabel}
        </span>
        <span class="pomo-bar-title">${escapeHtml(snap.target.title)}</span>
        <span class="pomo-bar-meta">${escapeHtml(renderPomodoroTargetMeta(snap))}</span>
      </div>

      <div class="pomo-bar-actions">
        <span class="pomo-clock compact" data-pomo-clock>${formatClockMMSS(snap.remainingSeconds)}</span>
        <button type="button" class="btn-secondary pomo-mini-btn" data-pomo-toggle-pause>
          ${isPaused ? "Retomar" : "Pausar"}
        </button>
        <button type="button" class="btn-secondary pomo-mini-btn" data-pomo-finish="compact">
          ${
            isBreak
              ? "Pular pausa"
              : elapsedMins >= 1
                ? `Salvar (${elapsedMins}m)`
                : "Cancelar"
          }
        </button>
        <button
          type="button"
          class="icon-btn"
          data-pomo-toggle-mute
          title="${snap.muted ? "Ativar som 8-bit" : "Silenciar som 8-bit"}"
          aria-label="Alternar som"
        >${renderSoundIconSvg(snap.muted)}</button>
        <button
          type="button"
          class="btn-secondary pomo-mini-btn"
          data-pomo-expand
          title="Abrir Modo Foco"
        >Expandir</button>
      </div>
    </div>
  `;

  bindPomodoroEvents(barRoot);
}

function getOrCreatePomodoroOverlayRoot(): HTMLDivElement {
  let root = document.getElementById("pomodoro-overlay-root") as HTMLDivElement | null;
  if (!root) {
    root = document.createElement("div");
    root.id = "pomodoro-overlay-root";
    document.body.appendChild(root);
  }
  return root;
}

function renderPomodoroOverlay(): void {
  const root = getOrCreatePomodoroOverlayRoot();
  const snap = pomodoro.getSnapshot();

  // 1. Confirmação de troca quando já existe outro timer rodando
  if (snap.pendingSwitchTarget && snap.target) {
    const elapsedMins = Math.floor(snap.elapsedFocusSeconds / 60);
    const nextTitle = snap.pendingSwitchTarget.target.title;
    const isFocusRunning = snap.phase === "running" || snap.phase === "paused";
    root.innerHTML = `
      <div class="modal-backdrop pomo-switch-backdrop" id="pomo-switch-backdrop">
        <div class="pomodoro-config-card" role="dialog" aria-modal="true" aria-labelledby="pomo-switch-title">
          <div class="pomo-config-head">
            <span class="pomo-phase-badge">SESSÃO ATIVA</span>
            <button type="button" class="icon-btn" data-pomo-dismiss-switch aria-label="Fechar">×</button>
          </div>
          <h3 class="pomo-config-title" id="pomo-switch-title">Trocar foco para "${escapeHtml(nextTitle)}"?</h3>
          <p class="pomo-config-sub">
            Já existe um cronômetro ativo em <strong>${escapeHtml(snap.target.title)}</strong>.
          </p>
          <div class="pomo-config-footer">
            <button type="button" class="btn-secondary" data-pomo-dismiss-switch>Continuar atual</button>
            <div class="modal-footer-right">
              ${
                isFocusRunning && elapsedMins >= 1
                  ? `<button type="button" class="btn-secondary" data-pomo-confirm-switch="discard">Descartar e trocar</button>
                     <button type="button" class="btn-primary" data-pomo-confirm-switch="save">Salvar (${elapsedMins}m) e trocar</button>`
                  : `<button type="button" class="btn-primary" data-pomo-confirm-switch="discard">Trocar foco</button>`
              }
            </div>
          </div>
        </div>
      </div>
    `;
    bindPomodoroEvents(root);
    return;
  }

  // 2. Popover / card de configuração rápida
  if (snap.phase === "configuring" && snap.target) {
    const t = snap.target;
    const eyebrow =
      t.kind === "reading"
        ? "LEITURA · FOCO"
        : t.kind === "habit"
          ? "HÁBITO · FOCO"
          : t.kind === "free"
            ? "FOCO LIVRE"
            : "TAREFA · FOCO";

    let habitSubHtml = "";
    if (t.kind === "reading") {
      const liveGoal = (state.store.reading_goals ?? []).find((g) => g.id === t.id);
      if (liveGoal) {
        const rst = computeReadingGoalStatus(liveGoal, state.readingSync, getTodayISO());
        const parts: string[] = [];
        if (rst.todayTarget !== null && rst.scheduledToday) {
          parts.push(`${rst.pagesReadToday} / ${rst.todayTarget} págs hoje`);
        }
        if (rst.totalProgressLabel) {
          parts.push(rst.totalProgressLabel);
        }
        if (parts.length > 0) {
          habitSubHtml = `<p class="pomo-config-sub">${escapeHtml(parts.join(" · "))}</p>`;
        }
      }
    } else if (t.kind === "habit") {
      const remaining = Math.max(
        0,
        Math.ceil((t.targetMinutes - t.loggedBefore) * 100) / 100
      );
      const subText =
        remaining > 0
          ? `Faltam ${formatHabitNumber(remaining)} min para a meta de hoje`
          : `Meta de hoje já atingida (${formatHabitNumber(t.loggedBefore)} / ${formatHabitNumber(t.targetMinutes)} min)`;
      habitSubHtml = `<p class="pomo-config-sub">${escapeHtml(subText)}</p>`;
    }

    let pickerHtml = "";
    if (pomoConfigAllowPicker) {
      const now = new Date();
      const todayIso = getTodayISO(now);
      const todayDurationHabits = sortHabitsByOrder(state.store.habits ?? []).filter(
        (h) => h.measure_type === "duration" && isHabitScheduledOn(h, now)
      );
      const activeReadings = (state.store.reading_goals ?? []).filter((g) => {
        const st = computeReadingGoalStatus(g, state.readingSync, todayIso);
        return !g.archived && !st.completed;
      });
      const todayTasks = sortTasksChronologically(
        getPendingTasks().filter((tk) => tk.due_date === todayIso)
      );

      if (todayDurationHabits.length > 0 || activeReadings.length > 0 || todayTasks.length > 0) {
        const currentKey = t.kind === "free" ? "free" : `${t.kind}:${t.id}`;
        const triggerDotStyle =
          t.kind === "habit" || t.kind === "reading"
            ? `background-color:${escapeHtml(t.color)}`
            : `background-color:#5d616b`;

        const listHtml = pomoTargetPickerOpen
          ? `
            <div class="pomo-target-popover" role="listbox" aria-label="Escolher item para focar">
              <button
                type="button"
                role="option"
                aria-selected="${currentKey === "free" ? "true" : "false"}"
                class="pomo-target-item${currentKey === "free" ? " active" : ""}"
                data-pomo-pick-target="free"
              >
                <span class="project-dot" style="background-color:#5d616b"></span>
                <span class="pomo-target-item-label">Foco livre</span>
              </button>
              ${activeReadings
                .map((g) => {
                  const k = `reading:${g.id}`;
                  const active = currentKey === k;
                  const gTitle = getReadingBookTitle(
                    g,
                    getBookProgressForPath(state.readingSync, g.book_path)
                  );
                  return `
                    <button
                      type="button"
                      role="option"
                      aria-selected="${active ? "true" : "false"}"
                      class="pomo-target-item${active ? " active" : ""}"
                      data-pomo-pick-target="${escapeHtml(k)}"
                    >
                      <span class="project-dot" style="background-color:#8aa8d6"></span>
                      <span class="pomo-target-item-label">${escapeHtml(gTitle)}</span>
                    </button>
                  `;
                })
                .join("")}
              ${todayDurationHabits
                .map((h) => {
                  const k = `habit:${h.id}`;
                  const active = currentKey === k;
                  return `
                    <button
                      type="button"
                      role="option"
                      aria-selected="${active ? "true" : "false"}"
                      class="pomo-target-item${active ? " active" : ""}"
                      data-pomo-pick-target="${escapeHtml(k)}"
                    >
                      <span class="project-dot" style="background-color:${escapeHtml(h.color)}"></span>
                      <span class="pomo-target-item-label">${escapeHtml(h.name)}</span>
                    </button>
                  `;
                })
                .join("")}
              ${todayTasks
                .map((tk) => {
                  const k = `task:${tk.id}`;
                  const active = currentKey === k;
                  return `
                    <button
                      type="button"
                      role="option"
                      aria-selected="${active ? "true" : "false"}"
                      class="pomo-target-item${active ? " active" : ""}"
                      data-pomo-pick-target="${escapeHtml(k)}"
                    >
                      <span class="project-dot" style="background-color:#8f939e"></span>
                      <span class="pomo-target-item-label">${escapeHtml(tk.title)}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>
          `
          : "";

        pickerHtml = `
          <div class="pomo-target-dropdown${pomoTargetPickerOpen ? " open" : ""}">
            <button
              type="button"
              class="pomo-target-trigger"
              id="btn-pomo-toggle-target-picker"
              aria-haspopup="listbox"
              aria-expanded="${pomoTargetPickerOpen ? "true" : "false"}"
            >
              <span class="pomo-target-trigger-left">
                <span class="project-dot" style="${triggerDotStyle}"></span>
                <span class="pomo-target-trigger-name">${escapeHtml(t.title)}</span>
              </span>
              <span class="pomo-target-switch-hint">Trocar ▾</span>
            </button>
            ${listHtml}
          </div>
        `;
      }
    }

    const focusPresets = [10, 15, 20, 25];
    const breakPresets = [5, 10, 15];
    const displayedBreakOptions = breakPresets.includes(snap.breakDurationMin)
      ? breakPresets
      : [...breakPresets, snap.breakDurationMin].sort((a, b) => a - b);

    root.innerHTML = `
      <div class="modal-backdrop pomo-config-backdrop" id="pomo-config-backdrop">
        <div class="pomodoro-config-card" role="dialog" aria-modal="true" aria-labelledby="pomo-config-title">
          <div class="pomo-config-header-group">
            <div class="pomo-config-head">
              <span class="pomo-config-eyebrow">${eyebrow}</span>
              <button type="button" class="icon-btn" data-pomo-close aria-label="Fechar">×</button>
            </div>
            <h3 class="pomo-config-title" id="pomo-config-title">${escapeHtml(t.title)}</h3>
            ${habitSubHtml}
          </div>

          ${pickerHtml}

          <div class="pomo-focus-block">
            <div class="pomo-config-time-stage">
              ${
                editingCustomFocus
                  ? `<input
                      type="number"
                      min="1"
                      max="180"
                      id="input-pomo-custom-focus"
                      class="pomo-custom-num-input"
                      value="${snap.focusDurationMin}"
                    />`
                  : `<button
                      type="button"
                      class="pomo-config-big-num"
                      id="btn-pomo-edit-focus"
                      title="Clique para editar (1 a 180 min)"
                    >
                      <span class="pomo-big-val">${snap.focusDurationMin}</span>
                      <span class="pomo-big-unit">min</span>
                    </button>
                    <span class="pomo-edit-hint">Clique para editar</span>`
              }
            </div>

            <div class="pomo-preset-track" role="group" aria-label="Durações sugeridas">
              ${focusPresets
                .map(
                  (m) => `
                <button
                  type="button"
                  class="pomo-preset-pill${snap.focusDurationMin === m ? " active" : ""}"
                  data-pomo-preset-focus="${m}"
                >${m}m</button>
              `
                )
                .join("")}
            </div>
          </div>

          <div class="pomo-break-row">
            <span class="pomo-break-label">Pausa</span>
            <div class="pomo-break-right">
              ${
                editingCustomBreak
                  ? `<input
                      type="number"
                      min="1"
                      max="60"
                      id="input-pomo-custom-break"
                      class="pomo-custom-break-input"
                      value="${snap.breakDurationMin}"
                    />`
                  : `<div class="pomo-break-track">
                      ${displayedBreakOptions
                        .map((m) => {
                          const isActive = snap.breakDurationMin === m;
                          return `
                            <button
                              type="button"
                              class="pomo-break-pill${isActive ? " active" : ""}"
                              data-pomo-preset-break="${m}"
                              title="${isActive ? "Clique para personalizar duração da pausa" : `Definir pausa de ${m} min`}"
                            >${m}m</button>
                          `;
                        })
                        .join("")}
                    </div>
                    <button
                      type="button"
                      class="icon-btn pomo-break-edit-btn"
                      id="btn-pomo-edit-break"
                      title="Personalizar pausa"
                      aria-label="Personalizar pausa"
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9"/>
                        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>
                      </svg>
                    </button>`
              }
            </div>
          </div>

          <div class="pomo-config-footer">
            <button type="button" class="pomo-cancel-ghost" data-pomo-close>Cancelar</button>
            <button type="button" class="pomo-start-primary" id="btn-pomo-start-focus">
              ▶ Iniciar foco
            </button>
          </div>
        </div>
      </div>
    `;
    bindPomodoroEvents(root);
    return;
  }

  // 3. Modo Foco Expandido (Overlay #0d0e11)
  if (snap.expanded && snap.target && snap.phase !== "idle") {
    const accentColor = getPomodoroAccentColor(snap);
    const ratio = getPomodoroProgressRatio(snap);
    const isBreak = snap.phase === "break_running" || snap.phase === "break_paused";
    const isPaused = snap.phase === "paused" || snap.phase === "break_paused";
    const elapsedMins = Math.floor(snap.elapsedFocusSeconds / 60);

    const phaseLabel =
      snap.phase === "completed"
        ? "CICLO CONCLUÍDO"
        : isBreak
          ? isPaused
            ? "PAUSA · PAUSADA"
            : "PAUSA"
          : isPaused
            ? "FOCO · PAUSADO"
            : "MODO FOCO";

    let controlsHtml = "";
    let completedNoteHtml = "";

    if (snap.phase === "completed") {
      const { headline, actionsHtml } = renderPomodoroCompletedSummary(snap);
      completedNoteHtml = `<p class="pomo-overlay-complete-msg">${escapeHtml(headline)}</p>`;
      controlsHtml = `<div class="pomo-overlay-controls">${actionsHtml}</div>`;
    } else {
      controlsHtml = `
        <div class="pomo-overlay-controls">
          <button type="button" class="btn-primary" data-pomo-toggle-pause>
            ${isPaused ? "Retomar" : "Pausar"}
          </button>
          <button type="button" class="btn-secondary" data-pomo-add-5>
            +5 min
          </button>
          <button type="button" class="btn-secondary" data-pomo-finish="full">
            ${
              isBreak
                ? "Pular pausa"
                : elapsedMins >= 1
                  ? `Encerrar e salvar (${elapsedMins}m)`
                  : "Cancelar"
            }
          </button>
          ${
            !isBreak && elapsedMins >= 1
              ? `<button type="button" class="btn-danger-ghost" data-pomo-close>Cancelar</button>`
              : ""
          }
        </div>
      `;
    }

    root.innerHTML = `
      <div class="pomodoro-focus-overlay" role="dialog" aria-modal="true" aria-labelledby="pomo-overlay-title">
        <div class="pomo-overlay-topbar">
          <span class="pomo-phase-badge${isBreak ? " break" : ""}" style="border-color:${hexToRgba(accentColor, 0.35)};color:${escapeHtml(accentColor)}">
            ${phaseLabel}
          </span>
          <div class="pomo-overlay-top-actions">
            <button
              type="button"
              class="btn-secondary"
              data-pomo-toggle-mute
              title="${snap.muted ? "Ativar som 8-bit" : "Silenciar som 8-bit"}"
            >${renderSoundIconSvg(snap.muted)}<span>${snap.muted ? "Mudo" : "Som"}</span></button>
            <button type="button" class="btn-secondary" data-pomo-minimize>
              Minimizar (Esc)
            </button>
          </div>
        </div>

        <div class="pomo-overlay-center">
          <h2 class="pomo-overlay-title" id="pomo-overlay-title">${escapeHtml(snap.target.title)}</h2>
          <p class="pomo-overlay-meta">${escapeHtml(snap.target.title)} · ${escapeHtml(renderPomodoroTargetMeta(snap))}</p>

          <div class="pomo-overlay-clock" data-pomo-clock>${formatClockMMSS(snap.remainingSeconds)}</div>

          <div class="pomo-segments large" data-pomo-segments>
            ${renderPomodoroSegments(20, ratio, accentColor)}
          </div>

          ${completedNoteHtml}
          ${controlsHtml}
        </div>
      </div>
    `;
    bindPomodoroEvents(root);
    return;
  }

  root.innerHTML = "";
}

function renderPomodoroUI(): void {
  renderPomodoroBar();
  renderPomodoroOverlay();
}

function bindPomodoroEvents(scope: HTMLElement): void {
  scope
    .querySelector("#pomo-config-backdrop")
    ?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) {
        pomoTargetPickerOpen = false;
        pomodoro.cancel();
      } else if (
        pomoTargetPickerOpen &&
        !(e.target as HTMLElement).closest(".pomo-target-dropdown")
      ) {
        pomoTargetPickerOpen = false;
        renderPomodoroOverlay();
      }
    });

  scope
    .querySelector("#btn-pomo-toggle-target-picker")
    ?.addEventListener("click", (e) => {
      e.stopPropagation();
      pomoTargetPickerOpen = !pomoTargetPickerOpen;
      renderPomodoroOverlay();
    });

  scope
    .querySelector("#pomo-switch-backdrop")
    ?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) pomodoro.dismissSwitch();
    });

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-close]")
    .forEach((btn) => btn.addEventListener("click", () => pomodoro.cancel()));

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-dismiss-switch]")
    .forEach((btn) =>
      btn.addEventListener("click", () => pomodoro.dismissSwitch())
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-confirm-switch]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        pomodoro.confirmSwitch(btn.dataset.pomoConfirmSwitch === "save");
      })
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-pick-target]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        const picked = btn.dataset.pomoPickTarget ?? "free";
        pomoTargetPickerOpen = false;
        if (picked === "free") {
          openFreeFocusModal();
          return;
        }
        if (picked.startsWith("reading:")) {
          openReadingFocus(picked.slice("reading:".length));
          pomoConfigAllowPicker = true;
          renderPomodoroOverlay();
          return;
        }
        if (picked.startsWith("habit:")) {
          openHabitFocus(picked.slice("habit:".length), getTodayISO());
          pomoConfigAllowPicker = true;
          renderPomodoroOverlay();
          return;
        }
        if (picked.startsWith("task:")) {
          openTaskFocus(picked.slice("task:".length));
          pomoConfigAllowPicker = true;
          renderPomodoroOverlay();
        }
      })
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-preset-focus]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        const val = Number.parseInt(btn.dataset.pomoPresetFocus ?? "25", 10);
        editingCustomFocus = false;
        pomodoro.setFocusDuration(val);
      })
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-preset-break]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        const val = Number.parseInt(btn.dataset.pomoPresetBreak ?? "5", 10);
        const cur = pomodoro.getSnapshot().breakDurationMin;
        if (cur === val) {
          editingCustomBreak = true;
          renderPomodoroOverlay();
          const inp = document.getElementById(
            "input-pomo-custom-break"
          ) as HTMLInputElement | null;
          if (inp) {
            inp.focus();
            inp.select();
          }
          return;
        }
        editingCustomBreak = false;
        pomodoro.setBreakDuration(val);
      })
    );

  scope.querySelector("#btn-pomo-edit-focus")?.addEventListener("click", () => {
    editingCustomFocus = true;
    renderPomodoroOverlay();
    const inp = document.getElementById(
      "input-pomo-custom-focus"
    ) as HTMLInputElement | null;
    if (inp) {
      inp.focus();
      inp.select();
    }
  });

  const customFocusInp = scope.querySelector<HTMLInputElement>(
    "#input-pomo-custom-focus"
  );
  if (customFocusInp) {
    let done = false;
    const commit = (save: boolean) => {
      if (done) return;
      done = true;
      editingCustomFocus = false;
      if (save) {
        const val = Number.parseInt(customFocusInp.value, 10);
        if (Number.isFinite(val) && val >= 1) {
          pomodoro.setFocusDuration(val);
          return;
        }
      }
      renderPomodoroOverlay();
    };
    customFocusInp.addEventListener("blur", () => commit(true));
    customFocusInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        commit(false);
      }
    });
  }

  scope.querySelector("#btn-pomo-edit-break")?.addEventListener("click", () => {
    editingCustomBreak = true;
    renderPomodoroOverlay();
    const inp = document.getElementById(
      "input-pomo-custom-break"
    ) as HTMLInputElement | null;
    if (inp) {
      inp.focus();
      inp.select();
    }
  });

  const customBreakInp = scope.querySelector<HTMLInputElement>(
    "#input-pomo-custom-break"
  );
  if (customBreakInp) {
    let done = false;
    const commit = (save: boolean) => {
      if (done) return;
      done = true;
      editingCustomBreak = false;
      if (save) {
        const val = Number.parseInt(customBreakInp.value, 10);
        if (Number.isFinite(val) && val >= 1) {
          pomodoro.setBreakDuration(val);
          return;
        }
      }
      renderPomodoroOverlay();
    };
    customBreakInp.addEventListener("blur", () => commit(true));
    customBreakInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        commit(false);
      }
    });
  }

  scope
    .querySelector("#btn-pomo-start-focus")
    ?.addEventListener("click", () => {
      const targetSnap = pomodoro.getSnapshot().target;
      if (targetSnap?.kind === "task") {
        const task = state.store.tasks.find((t) => t.id === targetSnap.id);
        if (task) {
          if (getTaskStatus(task) === "todo") {
            void handleAutoMoveTaskToDoing(task.id);
          }
          if (task.book_path) {
            const book = getBookProgressForPath(state.readingSync, task.book_path);
            void openInBluePages(
              task.book_path,
              book && book.current_page > 0 ? book.current_page : null,
              state.config.blue_pages_binary ?? null
            ).catch((err) => {
              showToast(formatError(err), "error");
            });
          }
        }
      } else if (targetSnap?.kind === "reading" && targetSnap.bookPath) {
        const book = getBookProgressForPath(state.readingSync, targetSnap.bookPath);
        void openInBluePages(
          targetSnap.bookPath,
          book && book.current_page > 0 ? book.current_page : null,
          state.config.blue_pages_binary ?? null
        ).catch((err) => {
          showToast(formatError(err), "error");
        });
      }
      pomodoro.startFocus();
    });

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-toggle-pause]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        const cur = pomodoro.getSnapshot().phase;
        if (cur === "paused" || cur === "break_paused") {
          pomodoro.resume();
        } else {
          pomodoro.pause();
        }
      })
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-add-5]")
    .forEach((btn) =>
      btn.addEventListener("click", () => pomodoro.addFiveMinutes())
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-finish]")
    .forEach((btn) =>
      btn.addEventListener("click", () => pomodoro.finishEarlyAndSave())
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-start-break]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        pomodoro.startBreak();
      })
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-next-block]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        const mins = Number.parseInt(btn.dataset.pomoNextBlock ?? "25", 10);
        pomodoro.startNextBlock(mins);
      })
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-complete-task]")
    .forEach((btn) =>
      btn.addEventListener("click", () => {
        const taskId = btn.dataset.pomoCompleteTask;
        pomodoro.cancel();
        if (taskId) {
          void handleToggleTask(taskId);
        }
      })
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-expand]")
    .forEach((btn) =>
      btn.addEventListener("click", () => pomodoro.setExpanded(true))
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-minimize]")
    .forEach((btn) =>
      btn.addEventListener("click", () => pomodoro.setExpanded(false))
    );

  scope
    .querySelectorAll<HTMLButtonElement>("[data-pomo-toggle-mute]")
    .forEach((btn) =>
      btn.addEventListener("click", () => pomodoro.toggleMute())
    );
}

function providerShortLabel(p: ProviderKind): string {
  if (p === "local") return "Motor Local";
  if (p === "gemini") return "Gemini";
  return "Ollama";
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
  readingsPendingToday: number;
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

  const readingGoals = state.store.reading_goals ?? [];
  const readingsPendingToday = readingGoals.filter((g) => {
    const st = computeReadingGoalStatus(g, state.readingSync, todayIso);
    return !g.archived && !st.completed && st.scheduledToday && !st.todayGoalMet;
  }).length;

  return {
    inbox,
    today,
    overdue,
    upcoming,
    habitsPendingToday,
    readingsPendingToday,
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
  if (
    state.view.kind === "completed" ||
    state.view.kind === "habits" ||
    state.view.kind === "readings"
  ) {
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

function openNewReadingModal(): void {
  state.readingDraft = createDefaultReadingDraft();
  state.readingModalOpen = true;
  state.openDropdownId = null;
  render();
}

function openEditReadingModal(goal: ReadingGoal): void {
  const detected = listDetectedBooks(state.readingSync);
  const inDetected = detected.some((b) => b.path === goal.book_path);
  const hasCustomDays =
    goal.days_of_week &&
    goal.days_of_week.length > 0 &&
    goal.days_of_week.length < 7;
  state.readingDraft = {
    editingId: goal.id,
    book_path: goal.book_path,
    manualPathMode: !inDetected && Boolean(goal.book_path),
    title: goal.title ?? "",
    goal_type: goal.goal_type === "deadline" ? "deadline" : "daily",
    daily_pages: String(goal.daily_pages ?? 15),
    frequency_mode: hasCustomDays ? "custom" : "daily",
    days_of_week:
      goal.days_of_week && goal.days_of_week.length > 0
        ? [...goal.days_of_week]
        : [0, 1, 2, 3, 4, 5, 6],
    deadline: goal.deadline ?? formatDateISO(addDays(new Date(), 14)),
    saving: false,
    error: null,
  };
  state.readingModalOpen = true;
  state.openDropdownId = null;
  render();
}

function closeReadingModal(): void {
  state.readingModalOpen = false;
  state.readingDraft.error = null;
  state.readingDraft.saving = false;
  render();
}

function renderPreservingReadingModalScroll(): void {
  const body = document.getElementById("reading-modal-body");
  const prevScroll = body ? body.scrollTop : 0;
  render();
  if (state.readingModalOpen) {
    const nextBody = document.getElementById("reading-modal-body");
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
  state.draftConfig = {
    ...structuredClone(DEFAULT_CONFIG),
    ...structuredClone(state.config),
  };
  state.draftAutostartEnabled = state.autostartEnabled;
  state.showApiKey = false;
  state.testResult = null;
  state.settingsOpen = true;
  render();
  void Promise.all([
    getAutostartEnabled().catch(() => false),
    isTrayAvailable().catch(() => true),
  ]).then(([enabled, trayOk]) => {
    state.autostartEnabled = enabled;
    state.trayAvailable = trayOk;
    if (state.settingsOpen) {
      state.draftAutostartEnabled = enabled;
      render();
    }
  });
}

function closeSettingsModal(): void {
  state.settingsOpen = false;
  state.testResult = null;
  render();
}

// ============================================================================
// Actions
// ============================================================================

async function createTaskFromRawText(
  rawText: string,
  forcedStatus?: TaskStatus
): Promise<Task | null> {
  const raw = rawText.trim();
  if (!raw) return null;

  const parsed = parseQuickTask(raw);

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
        return null;
      }
    }
  } else if (state.view.kind === "project") {
    projectId = state.view.projectId;
  }

  let dueDate = parsed.due_date;
  if (!dueDate && state.view.kind === "today") {
    dueDate = getTodayISO();
  }

  return createTaskWithOverrides(raw, parsed, dueDate, projectId, forcedStatus);
}

async function createTaskWithOverrides(
  raw: string,
  parsed: ReturnType<typeof parseQuickTask>,
  dueDate: string | null,
  projectId: string | null,
  forcedStatus?: TaskStatus,
  extra?: Partial<CreateTaskInput>
): Promise<Task | null> {
  const title = parsed.title || raw;
  const input: CreateTaskInput = {
    title,
    due_date: dueDate,
    due_time: parsed.due_time,
    project_id: projectId,
    priority: parsed.priority,
    recurrence: extra?.recurrence !== undefined ? extra.recurrence : parsed.recurrence,
    status: forcedStatus,
    ...(extra ?? {}),
  };

  try {
    const created = await createTask(input);
    state.store.tasks.push(created);
    return created;
  } catch (err) {
    showToast(`Erro ao criar tarefa: ${formatError(err)}`, "error");
    return null;
  }
}

async function handleCalendarQuickAdd(): Promise<void> {
  const raw = state.calendarQuickInput.trim();
  if (!raw) return;

  const parsed = parseQuickTask(raw);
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
  }

  const targetDate = parsed.due_date ?? state.calendarSelectedDate;
  const created = await createTaskWithOverrides(raw, parsed, targetDate, projectId);
  if (!created) return;

  state.calendarQuickInput = "";
  if (created.due_date) {
    const dt = parseISODate(created.due_date);
    if (dt) {
      state.calendarSelectedDate = created.due_date;
      state.calendarYear = dt.getFullYear();
      state.calendarMonth = dt.getMonth();
    }
  }
  render();
  const inp = document.getElementById(
    "input-cal-quick-add"
  ) as HTMLInputElement | null;
  inp?.focus();
}

async function handleRescheduleTask(
  taskId: string,
  targetDateISO: string
): Promise<void> {
  const idx = state.store.tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return;

  const prevTask = { ...state.store.tasks[idx] };
  if (prevTask.due_date === targetDateISO) return;

  const prevDate = prevTask.due_date;
  state.store.tasks[idx] = {
    ...prevTask,
    due_date: targetDateISO,
  };
  if (prevDate && state.store.daily_order?.[prevDate]) {
    const key = `task:${taskId}`;
    state.store.daily_order[prevDate] = state.store.daily_order[prevDate].filter(
      (k) => k !== key
    );
  }
  showToast(`Reagendada para ${formatShortDayMonth(targetDateISO)}`, "success");
  render();

  try {
    const saved = await rescheduleTask(taskId, targetDateISO);
    const curIdx = state.store.tasks.findIndex((t) => t.id === taskId);
    if (curIdx !== -1) state.store.tasks[curIdx] = saved;
    render();
  } catch (err) {
    const curIdx = state.store.tasks.findIndex((t) => t.id === taskId);
    if (curIdx !== -1) state.store.tasks[curIdx] = prevTask;
    render();
    showToast(`Erro ao reagendar tarefa: ${formatError(err)}`, "error");
  }
}

async function handleQuickAddSubmit(): Promise<void> {
  const created = await createTaskFromRawText(state.quickInput);
  if (!created) return;
  state.quickInput = "";
  render();
  focusQuickInput();
}

async function handleAutoMoveTaskToDoing(taskId: string): Promise<void> {
  const task = state.store.tasks.find((t) => t.id === taskId);
  if (!task || getTaskStatus(task) !== "todo") return;

  const doingIds = sortTasksForList(
    state.store.tasks.filter((t) => t.id !== taskId && getTaskStatus(t) === "doing")
  ).map((t) => t.id);
  doingIds.push(taskId);

  task.status = "doing";
  task.completed = false;
  task.completed_at = null;
  const orderMap = new Map(doingIds.map((id, i) => [id, i + 1]));
  for (const t of state.store.tasks) {
    const ord = orderMap.get(t.id);
    if (ord !== undefined) t.sort_order = ord;
  }
  render();

  try {
    const res = await moveTaskStatus(taskId, "doing", doingIds);
    const idx = state.store.tasks.findIndex((t) => t.id === taskId);
    if (idx !== -1) state.store.tasks[idx] = res.task;
  } catch (err) {
    showToast(`Erro ao mover tarefa: ${formatError(err)}`, "error");
  }
}

async function handleMoveKanbanCard(
  taskId: string,
  fromStatus: TaskStatus,
  toStatus: TaskStatus,
  orderedTargetIds: string[]
): Promise<void> {
  const idx = state.store.tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return;

  const prevTask = { ...state.store.tasks[idx] };
  const orderMap = new Map(orderedTargetIds.map((id, i) => [id, i + 1]));

  state.store.tasks[idx] = {
    ...state.store.tasks[idx],
    status: toStatus,
    completed: toStatus === "done",
    completed_at: toStatus === "done" ? new Date().toISOString() : null,
  };
  for (const t of state.store.tasks) {
    const ord = orderMap.get(t.id);
    if (ord !== undefined) t.sort_order = ord;
  }

  if (toStatus === "done" && fromStatus !== "done") {
    playAppSound("task_done");
    triggerDaijiroMood("happy", "Boa! Mais uma concluída.", 3500, true);
  }
  render();

  try {
    const res = await moveTaskStatus(taskId, toStatus, orderedTargetIds);
    const curIdx = state.store.tasks.findIndex((t) => t.id === taskId);
    if (curIdx !== -1) state.store.tasks[curIdx] = res.task;
    if (res.rescheduled_to) {
      showToast(
        `Próxima ocorrência agendada para ${formatShortDDMM(res.rescheduled_to)}`,
        "success"
      );
    }
    render();
  } catch (err) {
    const curIdx = state.store.tasks.findIndex((t) => t.id === taskId);
    if (curIdx !== -1) state.store.tasks[curIdx] = prevTask;
    render();
    showToast(`Erro ao mover cartão: ${formatError(err)}`, "error");
  }
}

async function handleToggleTask(id: string): Promise<void> {
  const prevTask = state.store.tasks.find((t) => t.id === id);
  const wasCompleted = prevTask?.completed ?? false;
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
    if (!wasCompleted) {
      playAppSound("task_done");
      triggerDaijiroMood("happy", "Boa! Mais uma concluída.", 3500, true);
    }
    lastToggledTaskId = id;
    render();
    window.setTimeout(() => {
      if (lastToggledTaskId === id) lastToggledTaskId = null;
    }, 200);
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

async function handleSaveReadingGoal(): Promise<void> {
  const draft = state.readingDraft;
  if (draft.saving) return;

  const bookPath = draft.book_path.trim();
  if (!bookPath) {
    draft.error = "Escolha um livro detectado ou informe o caminho do arquivo.";
    renderPreservingReadingModalScroll();
    return;
  }

  let dailyPages: number | null = null;
  let daysOfWeek: number[] = [];
  let deadline: string | null = null;

  if (draft.goal_type === "daily") {
    const parsed = Number.parseInt(draft.daily_pages, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      draft.error = "Informe uma meta diária de pelo menos 1 página.";
      renderPreservingReadingModalScroll();
      return;
    }
    dailyPages = parsed;
    daysOfWeek =
      draft.frequency_mode === "custom"
        ? draft.days_of_week.length > 0
          ? [...draft.days_of_week].sort((a, b) => a - b)
          : [0, 1, 2, 3, 4, 5, 6]
        : [0, 1, 2, 3, 4, 5, 6];
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.deadline.trim())) {
      draft.error = "Informe uma data limite válida.";
      renderPreservingReadingModalScroll();
      return;
    }
    deadline = draft.deadline.trim();
  }

  const detectedBook = getBookProgressForPath(state.readingSync, bookPath);
  const resolvedTitle =
    draft.title.trim() ||
    (detectedBook?.title?.trim() ? detectedBook.title.trim() : null);

  draft.saving = true;
  draft.error = null;
  renderPreservingReadingModalScroll();

  try {
    if (draft.editingId) {
      const existing = (state.store.reading_goals ?? []).find(
        (g) => g.id === draft.editingId
      );
      if (!existing) throw new Error("Meta de leitura não encontrada.");
      const updated = await updateReadingGoal({
        ...existing,
        book_path: bookPath,
        title: resolvedTitle,
        goal_type: draft.goal_type,
        daily_pages: dailyPages,
        days_of_week: daysOfWeek,
        deadline,
      });
      const list = state.store.reading_goals ?? [];
      const idx = list.findIndex((g) => g.id === updated.id);
      if (idx !== -1) list[idx] = updated;
      state.store.reading_goals = list;
      showToast("Meta de leitura atualizada.", "success");
    } else {
      const created = await createReadingGoal({
        book_path: bookPath,
        title: resolvedTitle,
        goal_type: draft.goal_type,
        daily_pages: dailyPages,
        days_of_week: daysOfWeek,
        deadline,
      });
      state.store.reading_goals = [...(state.store.reading_goals ?? []), created];
      showToast("Leitura adicionada!", "success");
    }

    state.readingModalOpen = false;
    state.readingDraft = createDefaultReadingDraft();
    render();
  } catch (err) {
    state.readingDraft.error = formatError(err);
    state.readingDraft.saving = false;
    renderPreservingReadingModalScroll();
  }
}

async function handleToggleArchiveReadingGoal(id: string): Promise<void> {
  const list = state.store.reading_goals ?? [];
  const goal = list.find((g) => g.id === id);
  if (!goal) return;
  try {
    const updated = await updateReadingGoal({
      ...goal,
      archived: !goal.archived,
    });
    const idx = list.findIndex((g) => g.id === updated.id);
    if (idx !== -1) list[idx] = updated;
    state.store.reading_goals = [...list];
    showToast(
      updated.archived ? "Leitura arquivada." : "Leitura restaurada.",
      "info"
    );
    render();
  } catch (err) {
    showToast(`Erro ao atualizar leitura: ${formatError(err)}`, "error");
  }
}

async function handleDeleteReadingGoal(id: string): Promise<void> {
  try {
    await deleteReadingGoal(id);
    state.store.reading_goals = (state.store.reading_goals ?? []).filter(
      (g) => g.id !== id
    );
    state.confirmDeleteReadingId = null;
    showToast("Leitura removida.", "info");
    render();
  } catch (err) {
    showToast(`Erro ao remover leitura: ${formatError(err)}`, "error");
  }
}

async function handleStartReadingNow(goalId: string): Promise<void> {
  const goal = (state.store.reading_goals ?? []).find((g) => g.id === goalId);
  if (!goal) return;
  const book = getBookProgressForPath(state.readingSync, goal.book_path);
  openReadingFocus(goal.id);
  try {
    await openInBluePages(
      goal.book_path,
      book && book.current_page > 0 ? book.current_page : null,
      state.config.blue_pages_binary ?? null
    );
  } catch (err) {
    showToast(formatError(err), "error");
  }
}

const autoCompletingBookTaskIds = new Set<string>();
const syncingBookHabitKeys = new Set<string>();

async function reconcileBluePagesSync(sync: BluePagesSync): Promise<void> {
  state.readingSync = sync ?? structuredClone(EMPTY_BLUE_PAGES_SYNC);
  const todayIso = getTodayISO();

  for (const task of [...state.store.tasks]) {
    if (task.completed || !task.book_path) continue;
    if (
      shouldAutoCompleteTaskFromBook(task, state.readingSync) &&
      !autoCompletingBookTaskIds.has(task.id)
    ) {
      autoCompletingBookTaskIds.add(task.id);
      void handleToggleTask(task.id).finally(() => {
        autoCompletingBookTaskIds.delete(task.id);
      });
    }
  }

  for (const habit of [...state.store.habits]) {
    if (!habit.book_sync_mode) continue;
    const pagesToday = computeHabitPagesFromSync(habit, state.readingSync, todayIso);
    if (pagesToday === null) continue;
    const goal = getHabitGoal(habit);
    const desired = pagesToday >= goal - 1e-9 ? Math.max(pagesToday, goal) : pagesToday;
    const current = getHabitValue(habit, todayIso);
    if (Math.abs(desired - current) < 1e-6) continue;
    if (desired === 0 && current === 0) continue;

    const lockKey = `${habit.id}:${todayIso}:${desired}`;
    if (syncingBookHabitKeys.has(lockKey)) continue;
    syncingBookHabitKeys.add(lockKey);
    void handleLogHabit(habit.id, todayIso, desired).finally(() => {
      syncingBookHabitKeys.delete(lockKey);
    });
  }

  render();
  const pomoSnap = pomodoro.getSnapshot();
  if (pomoSnap.target) {
    renderPomodoroBar();
    renderPomodoroOverlay();
  }
}

async function handleOpenTaskBook(taskId: string): Promise<void> {
  const task = state.store.tasks.find((t) => t.id === taskId);
  if (!task?.book_path) return;
  const book = getBookProgressForPath(state.readingSync, task.book_path);
  try {
    await openInBluePages(
      task.book_path,
      book && book.current_page > 0 ? book.current_page : null,
      state.config.blue_pages_binary ?? null
    );
  } catch (err) {
    showToast(formatError(err), "error");
  }
}

let inkSyncInFlight = false;
let inkSyncPendingRerun = false;
let lastInkFocusCheckMs = 0;
const processedInkTaskIds = new Set<string>();

async function syncPendingInkTasks(): Promise<void> {
  if (inkSyncInFlight) {
    inkSyncPendingRerun = true;
    return;
  }
  inkSyncInFlight = true;
  try {
    const rawItems = await getPendingInkTasks();
    const pending = filterPendingInkTasks(rawItems, processedInkTaskIds);
    if (pending.length === 0) return;

    const inputs: CreateTaskInput[] = [];
    const importedIds: string[] = [];

    for (const item of pending) {
      const parsed = parseQuickTask(item.text);

      let projectId: string | null = null;
      if (parsed.project_name) {
        const existingProj = findProjectByName(parsed.project_name);
        if (existingProj) {
          projectId = existingProj.id;
        } else {
          try {
            const createdProj = await createProject({
              name: parsed.project_name,
            });
            state.store.projects.push(createdProj);
            projectId = createdProj.id;
          } catch (err) {
            console.error("[daijiro-ink] Erro ao criar projeto:", err);
          }
        }
      }

      const title = parsed.title || item.text;
      inputs.push({
        title,
        notes: formatInkOriginNote(item.source_note),
        due_date: parsed.due_date,
        due_time: parsed.due_time,
        project_id: projectId,
        priority: parsed.priority,
        recurrence: parsed.recurrence,
      });
      importedIds.push(item.id);
    }

    if (inputs.length === 0) return;

    const createdTasks = await createTasksBatch(inputs);
    if (createdTasks.length !== importedIds.length) {
      console.error(
        `[daijiro-ink] Contagem inesperada ao salvar lote: esperado ${importedIds.length}, salvo ${createdTasks.length}.`
      );
      return;
    }

    state.store.tasks.push(...createdTasks);
    for (const id of importedIds) {
      processedInkTaskIds.add(id);
    }

    try {
      await markInkTasksImported(importedIds);
    } catch (err) {
      console.error(
        "[daijiro-ink] Falha ao marcar tarefas como importadas:",
        err
      );
    }

    render();
    showToast(
      formatInkImportToast(createdTasks.map((t) => t.title)),
      "info"
    );
  } catch (err) {
    console.error("[daijiro-ink] Erro ao sincronizar tarefas:", err);
  } finally {
    inkSyncInFlight = false;
    if (inkSyncPendingRerun) {
      inkSyncPendingRerun = false;
      void syncPendingInkTasks();
    }
  }
}

async function handleLogHabit(
  habitId: string,
  dateISO: string,
  nextValue: number
): Promise<void> {
  const prevHabit = state.store.habits.find((h) => h.id === habitId);
  const wasDone = prevHabit ? isHabitCompletedOn(prevHabit, dateISO) : false;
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
    if (!wasDone && dateISO === getTodayISO() && isHabitCompletedOn(updated, dateISO)) {
      playAppSound("task_done");
      triggerDaijiroMood("happy", "Boa! Meta de hábito concluída.", 3500, true);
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
    pomodoro.setMuted(state.config.sound_enabled === false);

    if (state.draftAutostartEnabled !== state.autostartEnabled) {
      const nextAuto = await setAutostartEnabled(state.draftAutostartEnabled);
      state.autostartEnabled = nextAuto;
      state.draftAutostartEnabled = nextAuto;
    }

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

async function handleTestSystemNotification(): Promise<void> {
  if (state.testingNotification) return;
  state.testingNotification = true;
  render();
  try {
    await testSystemNotification();
    showToast("Notificação de teste enviada.", "info");
  } catch (err) {
    showToast(`Falha ao enviar notificação: ${formatError(err)}`, "error");
  } finally {
    state.testingNotification = false;
    render();
  }
}

async function handleTestSound(): Promise<void> {
  if (state.testingSound) return;
  state.testingSound = true;
  render();
  try {
    await playSoundNative("focus_complete");
    showToast(
      pomodoro.getSnapshot().muted
        ? "Som nativo reproduzido (app está silenciado para eventos automáticos)."
        : "Som 8-bit nativo reproduzido.",
      "info"
    );
  } catch (err) {
    console.error("[audio]", err);
    showToast(`Falha ao tocar som: ${formatError(err)}`, "error");
  } finally {
    state.testingSound = false;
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

          <button type="button" class="nav-item${isViewActive("calendar") ? " active" : ""}" data-nav="calendar">
            <span class="nav-item-left">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
                <rect x="7" y="14" width="3" height="3" rx="0.5"/>
              </svg>
              <span class="nav-item-label">Calendário</span>
            </span>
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

          <button type="button" class="nav-item${isViewActive("readings") ? " active" : ""}" data-nav="readings">
            <span class="nav-item-left">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
              </svg>
              <span class="nav-item-label">Leituras</span>
            </span>
            ${counts.readingsPendingToday > 0 ? `<span class="nav-count">${counts.readingsPendingToday}</span>` : ""}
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
  if (
    state.view.kind === "completed" ||
    state.view.kind === "habits" ||
    state.view.kind === "readings"
  ) {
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

const DRAG_HANDLE_SVG = `
  <svg width="12" height="14" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
    <circle cx="3.5" cy="3" r="1.25"/>
    <circle cx="8.5" cy="3" r="1.25"/>
    <circle cx="3.5" cy="8" r="1.25"/>
    <circle cx="8.5" cy="8" r="1.25"/>
    <circle cx="3.5" cy="13" r="1.25"/>
    <circle cx="8.5" cy="13" r="1.25"/>
  </svg>
`;

function getDailyTimelineBlocks(dateISO: string): TimelineBlock[] {
  const dt = parseISODate(dateISO) ?? new Date();
  const dayTasks = getPendingTasks().filter((t) => t.due_date === dateISO);
  const dayHabits = (state.store.habits ?? []).filter((h) =>
    isHabitScheduledOn(h, dt)
  );
  const rawBlocks: TimelineBlock[] = [
    ...dayTasks.map(makeTaskBlock),
    ...dayHabits.map(makeHabitBlock),
  ];
  return normalizeDailyOrder(rawBlocks, state.store.daily_order?.[dateISO]);
}

async function handleReorderDaily(
  dateISO: string,
  orderedKeys: string[]
): Promise<void> {
  if (!state.store.daily_order) {
    state.store.daily_order = {};
  }
  state.store.daily_order[dateISO] = orderedKeys;
  render();
  try {
    await reorderDailyItems(dateISO, orderedKeys);
  } catch (err) {
    showToast(`Erro ao salvar ordem do dia: ${formatError(err)}`, "error");
  }
}

async function handleReorderTasks(orderedIds: string[]): Promise<void> {
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx + 1]));
  for (const task of state.store.tasks) {
    const ord = orderMap.get(task.id);
    if (ord !== undefined) {
      task.sort_order = ord;
    }
  }
  render();
  try {
    await reorderTasks(orderedIds);
  } catch (err) {
    showToast(`Erro ao salvar ordem das tarefas: ${formatError(err)}`, "error");
  }
}

async function handleReorderHabits(orderedIds: string[]): Promise<void> {
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx + 1]));
  for (const habit of state.store.habits) {
    const ord = orderMap.get(habit.id);
    if (ord !== undefined) {
      habit.sort_order = ord;
    }
  }
  state.store.habits = sortHabitsByOrder(state.store.habits);
  render();
  try {
    await reorderHabits(orderedIds);
  } catch (err) {
    showToast(`Erro ao salvar ordem dos hábitos: ${formatError(err)}`, "error");
  }
}

function renderTaskBookProgressHtml(task: Task): string {
  if (!task.book_path) return "";
  const book = getBookProgressForPath(state.readingSync, task.book_path);
  if (!book) return "";
  const label = formatBookProgressLabel(book);
  const pct = Math.min(100, Math.max(0, book.percent));
  return `
    <div class="task-book-progress" title="${escapeHtml(task.book_path)}">
      <div class="task-book-line">
        <span class="task-book-title">${escapeHtml(book.title || bookBasename(task.book_path))}</span>
        <span class="task-book-label">${escapeHtml(label)}</span>
      </div>
      <div class="task-book-bar-track">
        <div class="task-book-bar-fill" style="width:${pct.toFixed(1)}%"></div>
      </div>
    </div>
  `;
}

function renderTaskItem(
  task: Task,
  showDate: boolean,
  showProject: boolean,
  dndKey?: string
): string {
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
  if ((task.focused_minutes ?? 0) > 0) {
    metaChips.push(
      `<span class="meta-chip focus-time" title="Tempo focado acumulado">⏱ ${task.focused_minutes}m</span>`
    );
  }
  if (!task.completed && getTaskStatus(task) === "doing") {
    metaChips.push(
      `<span class="meta-chip doing-indicator">• em andamento</span>`
    );
  }
  if (task.book_path && !getBookProgressForPath(state.readingSync, task.book_path)) {
    metaChips.push(
      `<span class="meta-chip book-chip" title="${escapeHtml(task.book_path)}">${escapeHtml(bookBasename(task.book_path))}</span>`
    );
  }

  const checkPrioClass = task.priority < 4 ? ` p${task.priority}` : "";
  const detailPanel = isExpanded
    ? renderTaskDetailPanel(task, subtasksDone, subtasksTotal)
    : "";

  const dndAttrs = dndKey
    ? ` data-dnd-key="${escapeHtml(dndKey)}"`
    : "";
  const dragHandleHtml = dndKey
    ? `<span class="drag-handle" title="Arrastar para reordenar" aria-hidden="true">${DRAG_HANDLE_SVG}</span>`
    : "";
  const checkPopClass = lastToggledTaskId === task.id ? " pop" : "";

  return `
    <div class="task-item timeline-block${dndKey ? " dnd-item" : ""}${isExpanded ? " expanded" : ""}"${dndAttrs}>
      <div class="task-row${task.completed ? " completed" : ""}">
        ${dragHandleHtml}
        <input
          type="checkbox"
          class="task-check${checkPrioClass}${checkPopClass}"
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
          ${renderTaskBookProgressHtml(task)}
        </div>
        <div class="task-row-actions">
          ${
            !task.completed
              ? `
            <button
              type="button"
              class="icon-btn task-focus-btn"
              data-start-focus-task="${escapeHtml(task.id)}"
              title="Focar nesta tarefa (Pomodoro)"
              aria-label="Focar nesta tarefa"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="6 4 20 12 6 20 6 4"/>
              </svg>
            </button>
          `
              : ""
          }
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

function renderTaskDetailPanel(
  task: Task,
  subtasksDone: number,
  subtasksTotal: number
): string {
  const detectedBooks = listDetectedBooks(state.readingSync);
  const selectedBookInList = detectedBooks.some((b) => b.path === task.book_path)
    ? (task.book_path ?? "")
    : "";

  return `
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

        <div class="detail-book-section">
          <div class="detail-book-head">
            <label class="detail-label">Livro (Blue Pages)</label>
            ${
              task.book_path
                ? `<button type="button" class="btn-ghost-xs" data-open-book-task="${escapeHtml(task.id)}" title="Abrir livro no Blue Pages">Abrir no Blue Pages</button>`
                : ""
            }
          </div>
          <div class="detail-book-controls">
            ${
              detectedBooks.length > 0
                ? renderCustomSelect({
                    id: `task-book:${task.id}`,
                    value: selectedBookInList,
                    options: [
                      { value: "", label: "Nenhum livro vinculado" },
                      ...detectedBooks.map((item) => ({
                        value: item.path,
                        label: item.book.title || bookBasename(item.path),
                      })),
                    ],
                  })
                : ""
            }
            <input
              type="text"
              class="compact-input mono"
              placeholder="/caminho/do/livro.epub (ou cole manualmente)"
              data-detail-book-path="${escapeHtml(task.id)}"
              value="${escapeHtml(task.book_path ?? "")}"
              autocomplete="off"
            />
          </div>
          ${
            task.book_path
              ? `<label class="detail-book-auto">
                  <input
                    type="checkbox"
                    data-detail-book-auto="${escapeHtml(task.id)}"
                    ${task.book_auto_complete !== false ? "checked" : ""}
                  />
                  <span>Concluir automaticamente ao chegar a 100%</span>
                </label>`
              : ""
          }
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
          <div class="detail-footer-left">
            <button type="button" class="btn-danger-ghost" data-delete-task="${escapeHtml(task.id)}">
              Excluir tarefa
            </button>
            ${
              !task.completed
                ? `<button type="button" class="btn-secondary" data-start-focus-task="${escapeHtml(task.id)}" title="Focar nesta tarefa (Pomodoro)">▶ Focar</button>`
                : ""
            }
          </div>
          <button type="button" class="btn-secondary" data-close-detail="${escapeHtml(task.id)}">
            Fechar
          </button>
        </div>
      </div>
    `;
}

function renderTaskSection(
  title: string,
  tasks: Task[],
  options: {
    overdue?: boolean;
    showDate: boolean;
    showProject: boolean;
    dndTasks?: boolean;
  }
): string {
  if (tasks.length === 0) return "";
  const containerAttrs = options.dndTasks ? ` data-dnd-container="tasks"` : "";
  return `
    <section class="task-section">
      <div class="task-section-head">
        <span class="task-section-title${options.overdue ? " overdue" : ""}">${escapeHtml(title)}</span>
        <span class="task-section-count">${tasks.length}</span>
      </div>
      <div class="task-list"${containerAttrs}>
        ${tasks
          .map((t) =>
            renderTaskItem(
              t,
              options.showDate,
              options.showProject,
              options.dndTasks ? t.id : undefined
            )
          )
          .join("")}
      </div>
    </section>
  `;
}

function renderHabitBlock(habit: Habit, dateISO: string): string {
  const current = getHabitValue(habit, dateISO);
  const goal = getHabitGoal(habit);
  const done = isHabitCompletedOn(habit, dateISO);
  const pct = Math.min(100, Math.round((current / goal) * 100));
  const dndKey = `habit:${habit.id}`;
  const showProgressBar = habit.measure_type !== "boolean";

  const metaParts: string[] = [];
  if (habit.reminder_time) {
    metaParts.push(
      `<span class="meta-chip time" title="Horário âncora do hábito"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>${escapeHtml(habit.reminder_time)}</span>`
    );
  }
  metaParts.push(`<span class="meta-chip habit-kind-chip">hábito</span>`);

  return `
    <div
      class="habit-block timeline-block dnd-item${done ? " done" : ""}"
      data-dnd-key="${escapeHtml(dndKey)}"
    >
      <div class="habit-block-row">
        <span class="drag-handle" title="Arrastar para reordenar" aria-hidden="true">${DRAG_HANDLE_SVG}</span>
        <span
          class="habit-icon-badge sm"
          style="color:${escapeHtml(habit.color)};background-color:${hexToRgba(habit.color, 0.14)};border-color:${hexToRgba(habit.color, 0.3)}"
        >
          ${renderHabitIconSvg(habit.icon, 14)}
        </span>
        <div class="habit-block-body">
          <div class="habit-block-title">${escapeHtml(habit.name)}</div>
          <div class="task-meta">${metaParts.join("")}</div>
        </div>
        ${renderHabitControls(habit, dateISO, "today")}
      </div>
      ${
        showProgressBar
          ? `
        <div class="habit-block-progress">
          <div class="habit-progress-track">
            <div
              class="habit-progress-fill"
              data-progress-key="today:${escapeHtml(dateISO)}:${escapeHtml(habit.id)}"
              style="width:100%;transform:scaleX(${pct / 100});background-color:${escapeHtml(habit.color)}"
            ></div>
          </div>
        </div>
      `
          : ""
      }
    </div>
  `;
}

function renderTimelineBlock(
  block: TimelineBlock,
  dateISO: string,
  options: { showDate: boolean; showProject: boolean }
): string {
  if (block.kind === "task") {
    return renderTaskItem(
      block.task,
      options.showDate,
      options.showProject,
      block.key
    );
  }
  return renderHabitBlock(block.habit, dateISO);
}

function renderDailyTimelineSection(
  title: string,
  dateISO: string,
  blocks: TimelineBlock[],
  options: { showDate: boolean; showProject: boolean }
): string {
  if (blocks.length === 0) return "";
  return `
    <section class="task-section">
      <div class="task-section-head">
        <span class="task-section-title">${escapeHtml(title)}</span>
        <span class="task-section-count">${blocks.length}</span>
      </div>
      <div class="task-list" data-dnd-container="daily" data-dnd-date="${escapeHtml(dateISO)}">
        ${blocks
          .map((block) => renderTimelineBlock(block, dateISO, options))
          .join("")}
      </div>
    </section>
  `;
}

function renderUpcomingContent(): string {
  const now = new Date();
  const todayIso = getTodayISO(now);
  const pending = sortTasksChronologically(getPendingTasks()).filter(
    (t) => t.due_date !== null
  );

  const overdue = pending.filter((t) => (t.due_date ?? "") < todayIso);
  const futureFar = pending.filter((t) => diffDaysISO(t.due_date!, todayIso) > 6);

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

  // Próximos 7 dias (0..6): blocos unificados (tarefas + hábitos agendados) com trava cronológica
  for (let diff = 0; diff <= 6; diff++) {
    const dt = addDays(now, diff);
    const iso = formatDateISO(dt);
    const dayBlocks = getDailyTimelineBlocks(iso);
    if (dayBlocks.length > 0) {
      sections.push(
        renderDailyTimelineSection(
          formatUpcomingGroupTitle(iso, now),
          iso,
          dayBlocks,
          { showDate: false, showProject: true }
        )
      );
    }
  }

  // Semanas e meses distantes (> 6 dias): agrupamento de tarefas
  const groupedFar = new Map<
    string,
    { label: string; tasks: Task[] }
  >();

  for (const task of futureFar) {
    const iso = task.due_date!;
    const diff = diffDaysISO(iso, todayIso);
    const dt = parseISODate(iso);
    if (!dt) continue;

    let key: string;
    let label: string;

    if (diff <= 27) {
      const weekIndex = Math.floor(diff / 7);
      const weekStart = addDays(now, weekIndex * 7);
      const weekEnd = addDays(now, weekIndex * 7 + 6);
      key = `week:${weekIndex}`;
      label = `Semana de ${formatHumanDate(formatDateISO(weekStart), now)} a ${formatHumanDate(formatDateISO(weekEnd), now)}`;
    } else {
      key = `month:${dt.getFullYear()}-${dt.getMonth()}`;
      label = formatMonthHeading(dt.getFullYear(), dt.getMonth());
    }

    const bucket = groupedFar.get(key) ?? { label, tasks: [] };
    bucket.tasks.push(task);
    groupedFar.set(key, bucket);
  }

  for (const bucket of groupedFar.values()) {
    sections.push(
      renderTaskSection(bucket.label, bucket.tasks, {
        showDate: true,
        showProject: true,
      })
    );
  }

  if (sections.length === 0) {
    return `<div class="empty-state">Nenhuma tarefa agendada.<br/>Digite uma data na barra acima (ex: "amanhã 10h" ou "sexta") ou importe um texto longo.</div>`;
  }

  return sections.join("");
}

function renderHabitControls(
  habit: Habit,
  dateISO: string,
  contextPrefix: "today" | "habits",
  allowFocus = true
): string {
  const current = getHabitValue(habit, dateISO);
  const goal = getHabitGoal(habit);
  const done = current >= goal - 1e-9;
  const editKey = `${contextPrefix}:${dateISO}:${habit.id}`;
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
        ${
          allowFocus
            ? `<button
          type="button"
          class="habit-focus-btn"
          data-start-focus-habit="${escapeHtml(habit.id)}"
          data-habit-date="${escapeHtml(dateISO)}"
          title="Iniciar foco (Pomodoro)"
          aria-label="Iniciar foco em ${escapeHtml(habit.name)}"
        >▶</button>`
            : ""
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

function renderHabitsView(): string {
  const habits = sortHabitsByOrder(state.store.habits ?? []);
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
        <article class="habit-card dnd-item" data-dnd-key="${escapeHtml(habit.id)}">
          <div class="habit-card-top">
            <div class="habit-card-info">
              <span class="drag-handle" title="Arrastar para reordenar" aria-hidden="true">${DRAG_HANDLE_SVG}</span>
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
              <div
                class="habit-progress-fill"
                data-progress-key="habits:${escapeHtml(habit.id)}"
                style="width:100%;transform:scaleX(${pct / 100});background-color:${escapeHtml(habit.color)}"
              ></div>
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

  return `<div class="habits-grid" data-dnd-container="habits">${cardsHtml}</div>`;
}

function formatReadingDaysShort(days: number[]): string {
  const sorted = [...new Set(days)]
    .filter((d) => d >= 0 && d <= 6)
    .sort((a, b) => a - b);
  if (sorted.length === 7 || sorted.length === 0) return "Todos os dias";
  return sorted.map((d) => HABIT_WEEKDAY_LABELS[d]).join(", ");
}

function renderTodayReadingStrip(): string {
  const todayIso = getTodayISO();
  const goals = (state.store.reading_goals ?? []).filter((g) => !g.archived);
  const activeToday = goals
    .map((g) => ({ goal: g, status: computeReadingGoalStatus(g, state.readingSync, todayIso) }))
    .filter(({ status }) => !status.completed && status.scheduledToday);

  if (activeToday.length === 0) return "";

  const rowsHtml = activeToday
    .map(({ goal, status }) => {
      const targetText =
        status.todayTarget !== null
          ? `${status.pagesReadToday} / ${status.todayTarget} págs hoje`
          : status.totalProgressLabel || "Sem meta numérica";
      return `
        <div class="today-reading-row${status.todayGoalMet ? " met" : ""}">
          <div class="today-reading-info">
            <span class="today-reading-title">${escapeHtml(status.title)}</span>
            <span class="today-reading-meta${status.todayGoalMet ? " met" : ""}">${escapeHtml(targetText)}${status.todayGoalMet ? " ✓" : ""}</span>
          </div>
          <div class="today-reading-actions">
            <button
              type="button"
              class="btn-read-now sm"
              data-read-now="${escapeHtml(goal.id)}"
              title="Abrir no Blue Pages e iniciar Pomodoro"
            >▶ Ler agora</button>
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <section class="today-reading-strip">
      <div class="today-reading-strip-head">
        <span class="today-reading-strip-label">Leituras de hoje</span>
        <button type="button" class="btn-ghost-xs" data-open-readings-view>Abrir Leituras</button>
      </div>
      <div class="today-reading-strip-list">${rowsHtml}</div>
    </section>
  `;
}

function renderReadingsView(): string {
  const todayIso = getTodayISO();
  const allGoals = state.store.reading_goals ?? [];
  const items = allGoals.map((goal) => ({
    goal,
    status: computeReadingGoalStatus(goal, state.readingSync, todayIso),
  }));

  const activeItems = items.filter(
    ({ goal, status }) => !goal.archived && !status.completed
  );
  const completedItems = items.filter(
    ({ goal, status }) => !goal.archived && status.completed
  );
  const archivedItems = items.filter(({ goal }) => goal.archived);

  const visibleItems =
    state.readingsFilter === "completed"
      ? completedItems
      : state.readingsFilter === "archived"
        ? archivedItems
        : activeItems;

  const filterBarHtml = `
    <div class="readings-filter-bar" role="tablist" aria-label="Filtrar leituras">
      <button
        type="button"
        role="tab"
        aria-selected="${state.readingsFilter === "active" ? "true" : "false"}"
        class="readings-filter-pill${state.readingsFilter === "active" ? " active" : ""}"
        data-readings-filter="active"
      >Em leitura (${activeItems.length})</button>
      <button
        type="button"
        role="tab"
        aria-selected="${state.readingsFilter === "completed" ? "true" : "false"}"
        class="readings-filter-pill${state.readingsFilter === "completed" ? " active" : ""}"
        data-readings-filter="completed"
      >Concluídos (${completedItems.length})</button>
      <button
        type="button"
        role="tab"
        aria-selected="${state.readingsFilter === "archived" ? "true" : "false"}"
        class="readings-filter-pill${state.readingsFilter === "archived" ? " active" : ""}"
        data-readings-filter="archived"
      >Arquivados (${archivedItems.length})</button>
    </div>
  `;

  if (visibleItems.length === 0) {
    const emptyText =
      allGoals.length === 0
        ? `Nenhuma leitura cadastrada ainda.<br/>Clique em "+ Nova leitura" para acompanhar livros do Blue Pages.`
        : state.readingsFilter === "completed"
          ? `Nenhum livro concluído ainda.`
          : state.readingsFilter === "archived"
            ? `Nenhuma leitura arquivada.`
            : `Nenhuma leitura ativa no momento.<br/>Clique em "+ Nova leitura" para começar.`;
    return `
      <div class="readings-view">
        ${filterBarHtml}
        <div class="empty-state">${emptyText}</div>
      </div>
    `;
  }

  const cardsHtml = visibleItems
    .map(({ goal, status }) => {
      const isConfirmingDel = state.confirmDeleteReadingId === goal.id;
      const pct = Math.min(100, Math.max(0, status.totalPercent));
      const totalLabel = status.totalProgressLabel || "Aguardando sincronização do Blue Pages";

      let goalSummaryHtml = "";
      if (status.completed) {
        goalSummaryHtml = `<span class="reading-card-badge met">Livro concluído</span>`;
      } else if (goal.goal_type === "daily") {
        const isCustomDays =
          goal.days_of_week &&
          goal.days_of_week.length > 0 &&
          goal.days_of_week.length < 7;
        const freqLabel = isCustomDays
          ? formatReadingDaysShort(goal.days_of_week)
          : "Todos os dias";
        if (status.scheduledToday && status.todayTarget !== null) {
          goalSummaryHtml = `
            <span class="reading-card-badge${status.todayGoalMet ? " met" : ""}">
              ${status.pagesReadToday} / ${status.todayTarget} págs hoje${status.todayGoalMet ? " ✓" : ""}
            </span>
            <span class="reading-goal-meta">${escapeHtml(freqLabel)}</span>
          `;
        } else {
          const fallbackDaily = Math.max(1, Math.round(goal.daily_pages ?? 15));
          goalSummaryHtml = `
            <span class="reading-card-badge">${fallbackDaily} págs/dia</span>
            <span class="reading-goal-meta">Folga hoje · ${escapeHtml(freqLabel)}</span>
          `;
        }
      } else {
        if (status.missingTotalForDeadline) {
          goalSummaryHtml = `
            <span class="reading-card-badge">Prazo ${escapeHtml(goal.deadline ?? "")}</span>
            <span class="reading-goal-meta">Total de páginas ainda não sincronizado</span>
          `;
        } else if (status.todayTarget !== null) {
          const dueLabel = status.isOverdue
            ? `Prazo vencido há ${status.overdueDays}d`
            : `${status.daysRemaining} ${status.daysRemaining === 1 ? "dia restante" : "dias restantes"}`;
          goalSummaryHtml = `
            <span class="reading-card-badge${status.todayGoalMet ? " met" : status.isOverdue ? " overdue" : ""}">
              ${status.pagesReadToday} / ${status.todayTarget} págs hoje${status.todayGoalMet ? " ✓" : ""}
            </span>
            <span class="reading-goal-meta">${status.remainingPages} págs restantes · ${escapeHtml(dueLabel)}</span>
          `;
        }
      }

      return `
        <article class="reading-card${status.completed ? " completed" : ""}">
          <div class="reading-card-top">
            <div class="reading-card-titles">
              <div class="reading-card-title-row">
                <h2 class="reading-card-title">${escapeHtml(status.title)}</h2>
              </div>
              <span class="reading-card-path" title="${escapeHtml(goal.book_path)}">${escapeHtml(bookBasename(goal.book_path))}</span>
            </div>
            <div class="reading-card-actions">
              <button
                type="button"
                class="btn-read-now"
                data-read-now="${escapeHtml(goal.id)}"
                title="Abrir no Blue Pages e iniciar Pomodoro"
              >▶ Ler agora</button>
              <button
                type="button"
                class="btn-secondary"
                style="height:28px;padding:0 9px;font-size:12px;"
                data-edit-reading="${escapeHtml(goal.id)}"
              >Editar</button>
              <button
                type="button"
                class="btn-secondary"
                style="height:28px;padding:0 9px;font-size:12px;"
                data-archive-reading="${escapeHtml(goal.id)}"
              >${goal.archived ? "Restaurar" : "Arquivar"}</button>
              <button
                type="button"
                class="btn-danger-ghost${isConfirmingDel ? " confirming" : ""}"
                style="height:28px;padding:0 9px;font-size:12px;"
                data-delete-reading="${escapeHtml(goal.id)}"
              >${isConfirmingDel ? "Remover?" : "Remover"}</button>
            </div>
          </div>

          <div class="reading-progress-row">
            <span class="reading-progress-label">${escapeHtml(totalLabel)}</span>
            <div class="reading-progress-track">
              <div
                class="reading-progress-fill${status.completed ? " completed" : ""}"
                data-progress-key="reading:${escapeHtml(goal.id)}"
                style="width:100%;transform:scaleX(${pct / 100})"
              ></div>
            </div>
          </div>

          <div class="reading-goal-row">
            ${goalSummaryHtml}
          </div>
        </article>
      `;
    })
    .join("");

  return `
    <div class="readings-view">
      ${filterBarHtml}
      <div class="readings-list">${cardsHtml}</div>
    </div>
  `;
}

function isBoardViewSupported(kind: ActiveView["kind"]): boolean {
  return kind === "today" || kind === "inbox" || kind === "project";
}

function isBoardModeActive(): boolean {
  return isBoardViewSupported(state.view.kind) && state.layoutMode === "board";
}

function localDateFromISO(iso: string | null): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return formatDateISO(dt);
}

function renderLayoutSwitch(): string {
  return `
    <div class="view-mode-switch" role="tablist" aria-label="Modo de visualização">
      <button
        type="button"
        role="tab"
        aria-selected="${state.layoutMode === "list"}"
        class="view-mode-btn${state.layoutMode === "list" ? " active" : ""}"
        data-layout-mode="list"
      >Lista</button>
      <button
        type="button"
        role="tab"
        aria-selected="${state.layoutMode === "board"}"
        class="view-mode-btn${state.layoutMode === "board" ? " active" : ""}"
        data-layout-mode="board"
      >Quadro</button>
    </div>
  `;
}

function renderBoardHabitsStrip(todayIso: string): string {
  const now = new Date();
  const todayHabits = sortHabitsByOrder(state.store.habits ?? []).filter((h) =>
    isHabitScheduledOn(h, now)
  );
  if (todayHabits.length === 0) return "";

  const doneCount = todayHabits.filter((h) =>
    isHabitCompletedOn(h, todayIso)
  ).length;

  const itemsHtml = state.boardHabitsCollapsed
    ? ""
    : `
      <div class="board-habits-row">
        ${todayHabits
          .map((habit) => {
            const done = isHabitCompletedOn(habit, todayIso);
            return `
              <div class="board-habit-pill${done ? " done" : ""}">
                <span
                  class="habit-icon-badge sm"
                  style="color:${escapeHtml(habit.color)};background-color:${hexToRgba(habit.color, 0.14)};border-color:${hexToRgba(habit.color, 0.3)}"
                >
                  ${renderHabitIconSvg(habit.icon, 13)}
                </span>
                <span class="board-habit-name">${escapeHtml(habit.name)}</span>
                ${
                  habit.reminder_time
                    ? `<span class="meta-chip time">${escapeHtml(habit.reminder_time)}</span>`
                    : ""
                }
                ${renderHabitControls(habit, todayIso, "today")}
              </div>
            `;
          })
          .join("")}
      </div>
    `;

  return `
    <section class="board-habits-strip">
      <button
        type="button"
        class="board-habits-toggle"
        data-toggle-board-habits
        aria-expanded="${!state.boardHabitsCollapsed}"
      >
        <span class="board-habits-title">Hábitos de hoje · ${doneCount}/${todayHabits.length}</span>
        <span class="board-habits-chevron">${state.boardHabitsCollapsed ? "▸" : "▾"}</span>
      </button>
      ${itemsHtml}
    </section>
  `;
}

function renderKanbanCard(
  task: Task,
  options: { showDate: boolean; showProject: boolean }
): string {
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
  if ((options.showDate || isOverdue) && task.due_date) {
    metaChips.push(
      `<span class="meta-chip${isOverdue ? " overdue" : ""}">${escapeHtml(formatHumanDate(task.due_date))}</span>`
    );
  }
  if (options.showProject && project) {
    metaChips.push(
      `<span class="meta-chip project"><span class="project-dot" style="background:${escapeHtml(project.color)}"></span>#${escapeHtml(project.name)}</span>`
    );
  }
  if (task.priority < 4) {
    metaChips.push(
      `<span class="meta-chip prio-p${task.priority}">p${task.priority}</span>`
    );
  }
  const recLabel = formatRecurrenceLabel(task.recurrence);
  if (recLabel) {
    metaChips.push(
      `<span class="meta-chip recurrence" title="${escapeHtml(recLabel)}">↻</span>`
    );
  }
  if (subtasksTotal > 0) {
    metaChips.push(`<span class="meta-chip">${subtasksDone}/${subtasksTotal}</span>`);
  }
  if ((task.focused_minutes ?? 0) > 0) {
    metaChips.push(
      `<span class="meta-chip focus-time" title="Tempo focado acumulado">⏱ ${task.focused_minutes}m</span>`
    );
  }

  const checkPrioClass = task.priority < 4 ? ` p${task.priority}` : "";
  const checkPopClass = lastToggledTaskId === task.id ? " pop" : "";
  const detailPanel = isExpanded
    ? renderTaskDetailPanel(task, subtasksDone, subtasksTotal)
    : "";

  return `
    <div
      class="kanban-card${task.completed ? " completed" : ""}${isExpanded ? " expanded" : ""}"
      data-kanban-task-id="${escapeHtml(task.id)}"
    >
      <div class="kanban-card-main">
        <input
          type="checkbox"
          class="task-check kanban-check${checkPrioClass}${checkPopClass}"
          data-toggle-task="${escapeHtml(task.id)}"
          ${task.completed ? "checked" : ""}
          aria-label="Concluir tarefa"
        />
        <div class="kanban-card-body">
          ${
            isEditing
              ? `<input
                  type="text"
                  class="task-inline-input kanban-inline-input"
                  id="active-task-edit"
                  data-edit-task-id="${escapeHtml(task.id)}"
                  value="${escapeHtml(task.title)}"
                />`
              : `<span class="kanban-card-title" data-start-edit-task="${escapeHtml(task.id)}" title="Clique para editar título">${escapeHtml(task.title)}</span>`
          }
          ${
            metaChips.length > 0
              ? `<div class="kanban-card-meta">${metaChips.join("")}</div>`
              : ""
          }
          ${renderTaskBookProgressHtml(task)}
        </div>
        <div class="kanban-card-actions">
          ${
            !task.completed
              ? `
            <button
              type="button"
              class="icon-btn task-focus-btn"
              data-start-focus-task="${escapeHtml(task.id)}"
              title="Focar nesta tarefa (Pomodoro)"
              aria-label="Focar nesta tarefa"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="6 4 20 12 6 20 6 4"/>
              </svg>
            </button>
          `
              : ""
          }
          <button
            type="button"
            class="icon-btn"
            data-toggle-detail="${escapeHtml(task.id)}"
            title="${isExpanded ? "Fechar detalhes" : "Editar detalhes"}"
            aria-label="Editar detalhes"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="1"/>
              <circle cx="19" cy="12" r="1"/>
              <circle cx="5" cy="12" r="1"/>
            </svg>
          </button>
          <button
            type="button"
            class="icon-btn kanban-delete-btn"
            data-delete-task="${escapeHtml(task.id)}"
            title="Excluir tarefa"
            aria-label="Excluir tarefa"
          >×</button>
        </div>
      </div>
      ${detailPanel}
    </div>
  `;
}

function renderKanbanBoard(
  tasks: Task[],
  options: { showDate: boolean; showProject: boolean }
): string {
  const todoTasks = sortTasksForList(
    tasks.filter((t) => getTaskStatus(t) === "todo")
  );
  const doingTasks = sortTasksForList(
    tasks.filter((t) => getTaskStatus(t) === "doing")
  );
  const doneTasks = tasks
    .filter((t) => getTaskStatus(t) === "done")
    .sort((a, b) => {
      const oa =
        a.sort_order && a.sort_order > 0
          ? a.sort_order
          : Number.MAX_SAFE_INTEGER;
      const ob =
        b.sort_order && b.sort_order > 0
          ? b.sort_order
          : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return (b.completed_at ?? b.created_at).localeCompare(
        a.completed_at ?? a.created_at
      );
    });

  const columns: {
    status: TaskStatus;
    title: string;
    dotColor: string;
    items: Task[];
    allowAdd: boolean;
  }[] = [
    {
      status: "todo",
      title: "Início",
      dotColor: "#8f939e",
      items: todoTasks,
      allowAdd: true,
    },
    {
      status: "doing",
      title: "Em andamento",
      dotColor: "#d4a853",
      items: doingTasks,
      allowAdd: true,
    },
    {
      status: "done",
      title: "Concluído",
      dotColor: "#7ec2aa",
      items: doneTasks,
      allowAdd: false,
    },
  ];

  const colsHtml = columns
    .map((col) => {
      const isAddingHere = state.boardAddingCol === col.status;
      const addFooterHtml = col.allowAdd
        ? isAddingHere
          ? `
            <form class="kanban-add-form" data-kanban-add-form="${col.status}">
              <input
                type="text"
                id="input-kanban-add"
                class="kanban-add-input"
                data-kanban-add-input="${col.status}"
                placeholder="Nova tarefa... (ex: revisar às 15h)"
                value="${escapeHtml(state.boardAddingText)}"
                autocomplete="off"
              />
              <div class="kanban-add-actions">
                <button type="submit" class="btn-primary btn-xs">Adicionar</button>
                <button type="button" class="btn-ghost-xs" data-kanban-add-cancel>Cancelar</button>
              </div>
            </form>
          `
          : `
            <button
              type="button"
              class="kanban-add-trigger"
              data-kanban-add-open="${col.status}"
            >
              + Adicionar tarefa
            </button>
          `
        : "";

      return `
        <section class="kanban-col" data-kanban-col-root="${col.status}">
          <header class="kanban-col-head">
            <span class="kanban-col-title-wrap">
              <span class="kanban-col-dot" style="background:${col.dotColor}"></span>
              <span class="kanban-col-title">${col.title}</span>
            </span>
            <span class="kanban-col-count">${col.items.length}</span>
          </header>
          <div class="kanban-col-cards" data-kanban-col="${col.status}">
            ${col.items.map((t) => renderKanbanCard(t, options)).join("")}
          </div>
          ${addFooterHtml}
        </section>
      `;
    })
    .join("");

  return `<div class="kanban-board">${colsHtml}</div>`;
}

function getTasksForCalendarDate(dateISO: string): Task[] {
  const matches = state.store.tasks.filter((t) => t.due_date === dateISO);
  return [...matches].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const ta = a.due_time ?? "99:99";
    const tb = b.due_time ?? "99:99";
    if (ta !== tb) return ta.localeCompare(tb);
    const oa = a.sort_order && a.sort_order > 0 ? a.sort_order : Number.MAX_SAFE_INTEGER;
    const ob = b.sort_order && b.sort_order > 0 ? b.sort_order : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return a.priority - b.priority;
  });
}

function renderCalendarFilterSwitch(): string {
  const items: { id: CalendarFilter; label: string }[] = [
    { id: "all", label: "Tudo" },
    { id: "tasks", label: "Tarefas" },
    { id: "habits", label: "Hábitos" },
  ];
  return `
    <div class="view-mode-switch" role="tablist" aria-label="Filtro do calendário">
      ${items
        .map(
          (item) => `
        <button
          type="button"
          role="tab"
          aria-selected="${state.calendarFilter === item.id}"
          class="view-mode-btn${state.calendarFilter === item.id ? " active" : ""}"
          data-cal-filter="${item.id}"
        >${item.label}</button>
      `
        )
        .join("")}
    </div>
  `;
}

function renderCalendarView(): string {
  const todayIso = getTodayISO();
  const cells = buildMonthGrid(state.calendarYear, state.calendarMonth, todayIso);
  const allHabits = sortHabitsByOrder(state.store.habits ?? []);
  const showTasks = state.calendarFilter !== "habits";
  const showHabits = state.calendarFilter !== "tasks";

  const weekdayHeadersHtml = HABIT_WEEKDAY_LABELS.map(
    (lbl) => `<div class="cal-weekday">${lbl}</div>`
  ).join("");

  const gridCellsHtml = cells
    .map((cell) => {
      const isSelected = cell.dateISO === state.calendarSelectedDate;
      const dow = jsDateToHabitDow(cell.date);
      const dayTasks = showTasks ? getTasksForCalendarDate(cell.dateISO) : [];
      const dayHabits = showHabits
        ? allHabits.filter((h) => h.days_of_week.includes(dow))
        : [];
      const isFuture = cell.dateISO > todayIso;

      const visibleTasks = dayTasks.slice(0, 2);
      const extraCount = dayTasks.length - visibleTasks.length;

      const miniTasksHtml = visibleTasks
        .map((t) => {
          const isOverdue = !t.completed && cell.dateISO < todayIso;
          return `
            <div
              class="cal-mini-task${t.completed ? " done" : ""}${isOverdue ? " overdue" : ""}"
              data-cal-drag-task="${escapeHtml(t.id)}"
              data-cal-task-date="${escapeHtml(cell.dateISO)}"
              data-cal-task-title="${escapeHtml(t.title)}"
              title="${escapeHtml(t.title)}"
            >
              ${t.due_time ? `<span class="cal-mini-time">${escapeHtml(t.due_time)}</span>` : ""}
              <span class="cal-mini-title">${escapeHtml(t.title)}</span>
            </div>
          `;
        })
        .join("");

      const moreHtml =
        extraCount > 0
          ? `<div class="cal-more-count">+${extraCount} mais</div>`
          : "";

      const habitDotsHtml =
        dayHabits.length > 0
          ? `
            <div class="cal-habit-dots">
              ${dayHabits
                .map((h) => {
                  const done = isHabitCompletedOn(h, cell.dateISO);
                  const dotClass = done ? "done" : isFuture ? "future" : "pending";
                  const style = done
                    ? `background-color:${escapeHtml(h.color)};border-color:${escapeHtml(h.color)};`
                    : `border-color:${escapeHtml(h.color)};`;
                  return `<span class="cal-habit-dot ${dotClass}" style="${style}" title="${escapeHtml(h.name)}"></span>`;
                })
                .join("")}
            </div>
          `
          : "";

      return `
        <div
          class="cal-cell${cell.inCurrentMonth ? "" : " outside"}${isSelected ? " selected" : ""}${cell.isToday ? " today" : ""}"
          data-cal-date="${cell.dateISO}"
          role="button"
          tabindex="0"
          aria-label="${escapeHtml(formatCalendarDayHeading(cell.dateISO))}"
          aria-pressed="${isSelected}"
        >
          <div class="cal-cell-top">
            <span class="cal-day-num${cell.isToday ? " is-today" : ""}">${cell.dayNumber}</span>
          </div>
          <div class="cal-cell-tasks">
            ${miniTasksHtml}
            ${moreHtml}
          </div>
          ${habitDotsHtml}
        </div>
      `;
    })
    .join("");

  // Painel lateral do dia selecionado
  const selDate = state.calendarSelectedDate;
  const selObj = parseISODate(selDate) ?? new Date();
  const selDow = jsDateToHabitDow(selObj);
  const relBadge = getDateRelationBadge(selDate, todayIso);
  const selIsFuture = selDate > todayIso;
  const selIsToday = selDate === todayIso;

  const selTasks = showTasks ? getTasksForCalendarDate(selDate) : [];
  const selHabits = showHabits
    ? allHabits.filter((h) => h.days_of_week.includes(selDow))
    : [];

  const tasksSectionHtml = showTasks
    ? `
      <section class="cal-panel-section">
        <div class="cal-panel-section-head">
          <span>Tarefas</span>
          <span class="task-section-count">${selTasks.length}</span>
        </div>
        ${
          selTasks.length === 0
            ? `<div class="cal-panel-empty">Nenhuma tarefa neste dia.</div>`
            : `<div class="cal-panel-tasks">
                ${selTasks
                  .map((task) => {
                    const project = findProject(task.project_id);
                    const isEditing = state.editingTaskId === task.id;
                    const isExpanded = state.expandedTaskId === task.id;
                    const isOverdue = !task.completed && selDate < todayIso;
                    const subtasksTotal = task.subtasks.length;
                    const subtasksDone = task.subtasks.filter((s) => s.completed).length;
                    const checkPrioClass = task.priority < 4 ? ` p${task.priority}` : "";
                    const checkPopClass = lastToggledTaskId === task.id ? " pop" : "";

                    const chips: string[] = [];
                    if (task.due_time) {
                      chips.push(
                        `<span class="meta-chip time${isOverdue ? " overdue" : ""}">${escapeHtml(task.due_time)}</span>`
                      );
                    }
                    if (project) {
                      chips.push(
                        `<span class="meta-chip project"><span class="project-dot" style="background:${escapeHtml(project.color)}"></span>#${escapeHtml(project.name)}</span>`
                      );
                    }
                    if (!task.completed && getTaskStatus(task) === "doing") {
                      chips.push(`<span class="meta-chip doing-indicator">• em andamento</span>`);
                    }
                    if (task.priority < 4) {
                      chips.push(`<span class="meta-chip prio-p${task.priority}">p${task.priority}</span>`);
                    }
                    if ((task.focused_minutes ?? 0) > 0) {
                      chips.push(`<span class="meta-chip focus-time">⏱ ${task.focused_minutes}m</span>`);
                    }
                    if (subtasksTotal > 0) {
                      chips.push(`<span class="meta-chip">${subtasksDone}/${subtasksTotal}</span>`);
                    }

                    return `
                      <div
                        class="cal-task-card${task.completed ? " completed" : ""}${isExpanded ? " expanded" : ""}"
                        data-cal-drag-task="${escapeHtml(task.id)}"
                        data-cal-task-date="${escapeHtml(selDate)}"
                        data-cal-task-title="${escapeHtml(task.title)}"
                      >
                        <div class="cal-task-row">
                          <input
                            type="checkbox"
                            class="task-check cal-check${checkPrioClass}${checkPopClass}"
                            data-toggle-task="${escapeHtml(task.id)}"
                            ${task.completed ? "checked" : ""}
                            aria-label="Concluir tarefa"
                          />
                          <div class="cal-task-body">
                            ${
                              isEditing
                                ? `<input
                                    type="text"
                                    class="task-inline-input kanban-inline-input"
                                    id="active-task-edit"
                                    data-edit-task-id="${escapeHtml(task.id)}"
                                    value="${escapeHtml(task.title)}"
                                  />`
                                : `<span class="cal-task-title" data-start-edit-task="${escapeHtml(task.id)}" title="Clique para editar título">${escapeHtml(task.title)}</span>`
                            }
                            ${
                              chips.length > 0
                                ? `<div class="cal-task-meta">${chips.join("")}</div>`
                                : ""
                            }
                            ${renderTaskBookProgressHtml(task)}
                          </div>
                          <div class="cal-task-actions">
                            ${
                              !task.completed
                                ? `
                              <button
                                type="button"
                                class="icon-btn task-focus-btn"
                                data-start-focus-task="${escapeHtml(task.id)}"
                                title="Focar nesta tarefa (Pomodoro)"
                                aria-label="Focar nesta tarefa"
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                  <polygon points="6 4 20 12 6 20 6 4"/>
                                </svg>
                              </button>
                            `
                                : ""
                            }
                            <button
                              type="button"
                              class="icon-btn"
                              data-toggle-detail="${escapeHtml(task.id)}"
                              title="Editar detalhes"
                              aria-label="Editar detalhes"
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <circle cx="12" cy="12" r="1"/>
                                <circle cx="19" cy="12" r="1"/>
                                <circle cx="5" cy="12" r="1"/>
                              </svg>
                            </button>
                            <button
                              type="button"
                              class="icon-btn kanban-delete-btn"
                              data-delete-task="${escapeHtml(task.id)}"
                              title="Excluir tarefa"
                              aria-label="Excluir tarefa"
                            >×</button>
                          </div>
                        </div>
                        ${isExpanded ? renderTaskDetailPanel(task, subtasksDone, subtasksTotal) : ""}
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
        }
      </section>
    `
    : "";

  const habitsSectionHtml = showHabits
    ? `
      <section class="cal-panel-section">
        <div class="cal-panel-section-head">
          <span>Hábitos</span>
          <span class="task-section-count">${selHabits.length}</span>
        </div>
        ${
          selIsFuture && selHabits.length > 0
            ? `<div class="cal-future-note">Previsto para este dia (somente leitura)</div>`
            : ""
        }
        ${
          selHabits.length === 0
            ? `<div class="cal-panel-empty">Nenhum hábito previsto para este dia.</div>`
            : `<div class="cal-panel-habits">
                ${selHabits
                  .map((habit) => {
                    const done = isHabitCompletedOn(habit, selDate);
                    const goal = getHabitGoal(habit);
                    const unit = habit.unit ? ` ${habit.unit}` : "";
                    return `
                      <div class="cal-habit-card${done ? " done" : ""}${selIsFuture ? " future" : ""}">
                        <div class="cal-habit-top">
                          <span
                            class="habit-icon-badge sm"
                            style="color:${escapeHtml(habit.color)};background-color:${hexToRgba(habit.color, 0.14)};border-color:${hexToRgba(habit.color, 0.3)}"
                          >
                            ${renderHabitIconSvg(habit.icon, 13)}
                          </span>
                          <div class="cal-habit-info">
                            <span class="cal-habit-name">${escapeHtml(habit.name)}</span>
                            ${
                              habit.reminder_time
                                ? `<span class="meta-chip time">${escapeHtml(habit.reminder_time)}</span>`
                                : ""
                            }
                          </div>
                        </div>
                        ${
                          selIsFuture
                            ? `<div class="cal-habit-preview-meta">${
                                habit.measure_type === "boolean"
                                  ? "Sim/Não"
                                  : `Meta: ${formatHabitNumber(goal)}${escapeHtml(unit)}`
                              }</div>`
                            : renderHabitControls(habit, selDate, "today", selIsToday)
                        }
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
        }
      </section>
    `
    : "";

  return `
    <div class="calendar-layout">
      <div class="cal-grid-wrap">
        <div class="cal-weekdays">${weekdayHeadersHtml}</div>
        <div class="cal-grid">${gridCellsHtml}</div>
      </div>

      <aside class="cal-day-panel" aria-label="Detalhes do dia selecionado">
        <div class="cal-panel-head">
          <h2 class="cal-panel-title">${escapeHtml(formatCalendarDayHeading(selDate))}</h2>
          <span class="cal-rel-badge ${relBadge.kind}">${escapeHtml(relBadge.label)}</span>
        </div>

        <form class="cal-quick-form" id="form-cal-quick-add">
          <input
            type="text"
            id="input-cal-quick-add"
            class="cal-quick-input"
            placeholder="+ Nova tarefa para este dia..."
            value="${escapeHtml(state.calendarQuickInput)}"
            autocomplete="off"
          />
        </form>

        <div class="cal-panel-scroll">
          ${tasksSectionHtml}
          ${habitsSectionHtml}
        </div>
      </aside>
    </div>
  `;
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
    headerRightExtra = renderLayoutSwitch();
    if (state.layoutMode === "board") {
      const inboxAll = state.store.tasks.filter((t) => !t.project_id);
      bodyHtml = renderKanbanBoard(inboxAll, {
        showDate: true,
        showProject: false,
      });
    } else {
      const tasks = sortTasksForList(
        getPendingTasks().filter((t) => !t.project_id)
      );
      bodyHtml =
        tasks.length === 0
          ? `<div class="empty-state">Entrada limpa.<br/>Capture tarefas rápidas com Q ou cole uma rotina com Ctrl+Shift+V.</div>`
          : `<div class="task-list" data-dnd-container="tasks">${tasks.map((t) => renderTaskItem(t, true, false, t.id)).join("")}</div>`;
    }
  } else if (state.view.kind === "today") {
    headerLeftHtml = `
      <h1 class="view-title">
        <span>Hoje</span>
        <span class="view-date-sub">${escapeHtml(todayPretty)}</span>
      </h1>
    `;
    headerRightExtra = renderLayoutSwitch();

    if (state.layoutMode === "board") {
      const todayBoardTasks = state.store.tasks.filter((t) => {
        if (!t.completed) {
          return t.due_date !== null && t.due_date <= todayIso;
        }
        return (
          t.due_date === todayIso || localDateFromISO(t.completed_at) === todayIso
        );
      });
      bodyHtml = [
        renderTodayReadingStrip(),
        renderBoardHabitsStrip(todayIso),
        renderKanbanBoard(todayBoardTasks, {
          showDate: false,
          showProject: true,
        }),
      ].join("");
    } else {
      const pending = sortTasksChronologically(getPendingTasks());
      const overdue = pending.filter(
        (t) => t.due_date !== null && t.due_date < todayIso
      );
      const todayBlocks = getDailyTimelineBlocks(todayIso);
      const todayReadingStrip = renderTodayReadingStrip();

      if (overdue.length === 0 && todayBlocks.length === 0 && !todayReadingStrip) {
        bodyHtml = `<div class="empty-state">Nada agendado para hoje.<br/>Adicione uma tarefa acima ou importe sua rotina do dia.</div>`;
      } else {
        bodyHtml = [
          todayReadingStrip,
          renderTaskSection("Atrasadas", overdue, {
            overdue: true,
            showDate: true,
            showProject: true,
          }),
          todayBlocks.length > 0
            ? renderDailyTimelineSection("Hoje", todayIso, todayBlocks, {
                showDate: false,
                showProject: true,
              })
            : "",
        ].join("");
      }
    }
  } else if (state.view.kind === "upcoming") {
    headerLeftHtml = `<h1 class="view-title">Em breve</h1>`;
    bodyHtml = renderUpcomingContent();
  } else if (state.view.kind === "calendar") {
    const monthTitle = formatCalendarMonthTitle(
      state.calendarYear,
      state.calendarMonth
    );
    const nowDt = new Date();
    const isViewingToday =
      state.calendarYear === nowDt.getFullYear() &&
      state.calendarMonth === nowDt.getMonth() &&
      state.calendarSelectedDate === todayIso;
    headerLeftHtml = `
      <div class="cal-header-nav">
        <h1 class="view-title cal-month-title">${escapeHtml(monthTitle)}</h1>
        <div class="cal-nav-arrows">
          <button type="button" class="cal-nav-btn" id="btn-cal-prev" title="Mês anterior (Shift+←)" aria-label="Mês anterior">‹</button>
          <button type="button" class="cal-nav-btn" id="btn-cal-next" title="Próximo mês (Shift+→)" aria-label="Próximo mês">›</button>
          <button type="button" class="cal-today-btn${isViewingToday ? " at-today" : ""}" id="btn-cal-today" title="Voltar para hoje (T)">Hoje</button>
        </div>
      </div>
    `;
    headerRightExtra = renderCalendarFilterSwitch();
    bodyHtml = renderCalendarView();
  } else if (state.view.kind === "habits") {
    headerLeftHtml = `<h1 class="view-title">Hábitos</h1>`;
    headerRightExtra = `
      <button type="button" class="btn-primary" id="btn-new-habit">
        + Novo hábito
      </button>
    `;
    bodyHtml = renderHabitsView();
  } else if (state.view.kind === "readings") {
    headerLeftHtml = `<h1 class="view-title">Leituras</h1>`;
    headerRightExtra = `
      <button type="button" class="btn-primary" id="btn-new-reading">
        + Nova leitura
      </button>
    `;
    bodyHtml = renderReadingsView();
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
      ${renderLayoutSwitch()}
      <button type="button" class="btn-secondary" id="btn-rename-project">Renomear</button>
      <button
        type="button"
        class="btn-danger-ghost${isConfirmingDel ? " confirming" : ""}"
        id="btn-delete-project"
      >${isConfirmingDel ? "Excluir?" : "Excluir"}</button>
    `;

    if (state.layoutMode === "board") {
      const projectTasks = state.store.tasks.filter(
        (t) => t.project_id === project.id
      );
      bodyHtml = renderKanbanBoard(projectTasks, {
        showDate: true,
        showProject: false,
      });
    } else {
      const tasks = sortTasksForList(
        getPendingTasks().filter((t) => t.project_id === project.id)
      );
      bodyHtml =
        tasks.length === 0
          ? `<div class="empty-state">Nenhuma tarefa pendente neste projeto.<br/>Adicione acima ou importe um plano longo direto para cá.</div>`
          : `<div class="task-list" data-dnd-container="tasks">${tasks.map((t) => renderTaskItem(t, true, false, t.id)).join("")}</div>`;
    }
  }

  return `
    <main class="main-area">
      <div class="main-scroll">
        <div class="main-column${isBoardModeActive() ? " board-mode" : ""}${state.view.kind === "calendar" ? " calendar-mode" : ""}">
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

          ${
            state.view.kind === "calendar" || state.view.kind === "readings"
              ? ""
              : renderQuickAddBar()
          }
          ${bodyHtml}
        </div>
      </div>
    </main>
  `;
}

function renderStatusBar(): string {
  const isLocal = state.config.provider === "local";
  const counts = getCounts();
  const snap = pomodoro.getSnapshot();
  const daijiro = resolveDaijiroStatus({
    snap,
    todayAllDone: isTodayAllDone(),
    tempMood: daijiroTempMood,
  });
  lastRenderedDaijiroPose = daijiro.pose;
  const avatarTitle =
    snap.phase === "idle"
      ? "Fazer carinho no Daijiro"
      : snap.expanded
        ? "Minimizar Modo Foco"
        : "Abrir Modo Foco";

  return `
    <footer class="statusbar">
      <div class="statusbar-left">
        <button
          type="button"
          class="daijiro-avatar-btn${daijiroHop ? " hop" : ""}"
          id="btn-daijiro-avatar"
          title="${escapeHtml(avatarTitle)}"
          aria-label="${escapeHtml(avatarTitle)}"
        >${renderDaijiroSpriteSvg(daijiro.pose)}</button>

        <span class="daijiro-status-wrap">
          <span class="daijiro-status-dot ${daijiro.dotKind}" data-daijiro-status-dot></span>
          <span class="daijiro-status-text" data-daijiro-status-text>${escapeHtml(daijiro.text)}</span>
        </span>

        <button type="button" class="status-engine-btn status-engine-pill" id="btn-status-settings" title="Configurações do motor (Ctrl+,)">
          <span class="status-dot ${isLocal ? "local" : "ai"}"></span>
          <span>${escapeHtml(providerShortLabel(state.config.provider))}</span>
        </button>

        <button
          type="button"
          class="status-focus-pill"
          id="btn-footer-free-focus"
          title="Iniciar foco livre ou escolher item de hoje"
          ${snap.phase !== "idle" ? "hidden" : ""}
        >▶ Focar</button>
      </div>

      <div class="statusbar-right">
        <span class="status-pill">${counts.totalPending} pendente${counts.totalPending === 1 ? "" : "s"}</span>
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

function renderSettingsToggleRow(
  id: string,
  label: string,
  checked: boolean,
  disabled = false
): string {
  return `
    <label class="settings-toggle-row${disabled ? " disabled" : ""}">
      <span class="settings-toggle-label">${escapeHtml(label)}</span>
      <input
        type="checkbox"
        class="settings-switch-input"
        data-settings-toggle="${escapeHtml(id)}"
        ${checked ? "checked" : ""}
        ${disabled ? "disabled" : ""}
      />
      <span class="settings-switch" aria-hidden="true"></span>
    </label>
  `;
}

function renderSettingsModal(): string {
  if (!state.settingsOpen) return "";
  const d = state.draftConfig;
  const provider = d.provider;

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
                value="${escapeHtml(d.gemini.api_key)}"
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
              value="${escapeHtml(d.gemini.model)}"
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
              value="${escapeHtml(d.ollama.url)}"
            />
          </div>
          <div class="field">
            <label class="field-label" for="input-ollama-model">Modelo instalado</label>
            <input
              id="input-ollama-model"
              class="text-input mono"
              type="text"
              placeholder="llama3.2 ou qwen2.5"
              value="${escapeHtml(d.ollama.model)}"
            />
          </div>
        `;

  const leadOptions: { val: number; label: string }[] = [
    { val: 0, label: "Na hora" },
    { val: 5, label: "5 min" },
    { val: 10, label: "10 min" },
    { val: 15, label: "15 min" },
  ];
  const notifyDisabled = !d.notifications_enabled;

  return `
    <div class="modal-backdrop" id="settings-backdrop">
      <div class="modal modal-settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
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

          <section class="settings-section">
            <div class="settings-section-head">
              <span class="settings-section-title">Notificações e Sistema</span>
              <div class="settings-head-actions">
                <button
                  type="button"
                  class="btn-secondary btn-xs"
                  id="btn-test-sound"
                  ${state.testingSound ? "disabled" : ""}
                >
                  ${state.testingSound ? "Tocando..." : "Testar som"}
                </button>
                <button
                  type="button"
                  class="btn-secondary btn-xs"
                  id="btn-test-notification"
                  ${state.testingNotification ? "disabled" : ""}
                >
                  ${state.testingNotification ? "Enviando..." : "Testar notificação"}
                </button>
              </div>
            </div>

            <div class="settings-group-card">
              ${renderSettingsToggleRow(
                "notifications_enabled",
                "Notificações do sistema",
                d.notifications_enabled
              )}
              <div class="settings-sublist${notifyDisabled ? " disabled" : ""}">
                ${renderSettingsToggleRow(
                  "notify_habits",
                  "Lembretes de hábitos",
                  d.notify_habits,
                  notifyDisabled
                )}
                ${renderSettingsToggleRow(
                  "notify_tasks",
                  "Tarefas com horário marcado",
                  d.notify_tasks,
                  notifyDisabled
                )}
                <div class="settings-lead-row${notifyDisabled || !d.notify_tasks ? " disabled" : ""}">
                  <span class="settings-lead-label">Antecedência das tarefas</span>
                  <div class="lead-pills">
                    ${leadOptions
                      .map(
                        (opt) => `
                      <button
                        type="button"
                        class="lead-pill${d.task_reminder_lead_minutes === opt.val ? " active" : ""}"
                        data-set-lead-min="${opt.val}"
                        ${notifyDisabled || !d.notify_tasks ? "disabled" : ""}
                      >${opt.label}</button>
                    `
                      )
                      .join("")}
                  </div>
                </div>
                ${renderSettingsToggleRow(
                  "notify_pomodoro",
                  "Fim de ciclos do Pomodoro",
                  d.notify_pomodoro,
                  notifyDisabled
                )}
              </div>
            </div>

            <div class="settings-group-card">
              ${renderSettingsToggleRow(
                "sound_enabled",
                "Efeitos sonoros 8-bit",
                d.sound_enabled !== false
              )}
              ${renderSettingsToggleRow(
                "minimize_to_tray",
                "Manter na bandeja ao fechar a janela",
                state.trayAvailable ? d.minimize_to_tray : false,
                !state.trayAvailable
              )}
              ${
                !state.trayAvailable
                  ? `<div class="settings-tray-note">Bandeja indisponível neste sistema. Instale libayatana-appindicator para manter o app em segundo plano.</div>`
                  : ""
              }
              ${renderSettingsToggleRow(
                "autostart",
                "Iniciar com o sistema",
                state.draftAutostartEnabled
              )}
              ${
                state.draftAutostartEnabled
                  ? `<div class="settings-sublist${!state.trayAvailable ? " disabled" : ""}">
                      ${renderSettingsToggleRow(
                        "start_minimized",
                        "Iniciar minimizado na bandeja",
                        state.trayAvailable ? d.start_minimized : false,
                        !state.trayAvailable
                      )}
                    </div>`
                  : ""
              }
              <div class="field settings-bluepages-field">
                <label class="field-label" for="input-blue-pages-bin">Binário do Blue Pages (opcional)</label>
                <input
                  id="input-blue-pages-bin"
                  class="compact-input mono"
                  type="text"
                  placeholder="blue-pages (usa $PATH por padrão)"
                  value="${escapeHtml(d.blue_pages_binary ?? "")}"
                  autocomplete="off"
                />
              </div>
            </div>
          </section>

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

function renderReadingModal(): string {
  if (!state.readingModalOpen) return "";
  const d = state.readingDraft;
  const detectedBooks = listDetectedBooks(state.readingSync);
  const selectedDropdownVal = d.manualPathMode
    ? "__manual__"
    : detectedBooks.some((b) => b.path === d.book_path)
      ? d.book_path
      : "__manual__";

  const bookOptions: CustomSelectOption[] = [
    ...detectedBooks.map((b) => ({
      value: b.path,
      label: b.book.title || bookBasename(b.path),
    })),
    {
      value: "__manual__",
      label: "Informar caminho manualmente...",
    },
  ];

  const daysHtml = HABIT_WEEKDAY_LABELS.map((lbl, idx) => {
    const active = d.days_of_week.includes(idx);
    return `
      <button
        type="button"
        class="reading-day-pill${active ? " active" : ""}"
        data-reading-day="${idx}"
      >${lbl}</button>
    `;
  }).join("");

  let deadlinePreviewHtml = "";
  if (d.goal_type === "deadline") {
    const todayIso = getTodayISO();
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(d.deadline);
    if (!d.book_path.trim()) {
      deadlinePreviewHtml = `<div class="reading-modal-preview">Selecione ou informe um livro para calcular a meta diária.</div>`;
    } else if (!validDate) {
      deadlinePreviewHtml = `<div class="reading-modal-preview">Escolha uma data limite válida.</div>`;
    } else {
      const previewGoal: ReadingGoal = {
        id: "preview",
        book_path: d.book_path.trim(),
        title: d.title.trim() || null,
        goal_type: "deadline",
        daily_pages: null,
        days_of_week: [],
        deadline: d.deadline,
        archived: false,
        created_at: todayIso,
      };
      const st = computeReadingGoalStatus(previewGoal, state.readingSync, todayIso);
      if (st.completed) {
        deadlinePreviewHtml = `<div class="reading-modal-preview met">Este livro já está 100% concluído!</div>`;
      } else if (st.missingTotalForDeadline) {
        deadlinePreviewHtml = `<div class="reading-modal-preview">Total de páginas será calculado assim que o Blue Pages sincronizar este livro.</div>`;
      } else if (st.todayTarget !== null) {
        const daysLabel = st.isOverdue
          ? `Prazo vencido há ${st.overdueDays}d`
          : `${st.daysRemaining} ${st.daysRemaining === 1 ? "dia restante" : "dias restantes"}`;
        deadlinePreviewHtml = `
          <div class="reading-modal-preview${st.isOverdue ? " overdue" : ""}">
            Meta recalculada de hoje: <strong>${st.todayTarget} págs</strong> · ${st.remainingPages} págs restantes (${escapeHtml(daysLabel)})
          </div>
        `;
      }
    }
  }

  return `
    <div class="modal-backdrop" id="reading-backdrop">
      <div class="modal modal-reading" role="dialog" aria-modal="true" aria-labelledby="reading-modal-title">
        <div class="modal-header">
          <div>
            <h2 class="modal-title" id="reading-modal-title">${d.editingId ? "Editar leitura" : "Nova leitura"}</h2>
            <p class="modal-subtitle">Acompanhe livros do Blue Pages sem sair do seu fluxo.</p>
          </div>
          <button type="button" class="icon-btn" id="btn-close-reading-modal" aria-label="Fechar">✕</button>
        </div>

        <div class="modal-body" id="reading-modal-body">
          <div class="field">
            <label class="field-label">Livro (Blue Pages)</label>
            ${
              detectedBooks.length > 0
                ? renderCustomSelect({
                    id: "reading-book",
                    value: selectedDropdownVal,
                    options: bookOptions,
                  })
                : ""
            }
            ${
              d.manualPathMode || detectedBooks.length === 0
                ? `<input
                    id="input-reading-path"
                    type="text"
                    class="compact-input mono"
                    placeholder="/caminho/absoluto/do/livro.epub"
                    value="${escapeHtml(d.book_path)}"
                    autocomplete="off"
                  />`
                : ""
            }
          </div>

          <div class="field">
            <label class="field-label" for="input-reading-title">Título exibido (opcional)</label>
            <input
              id="input-reading-title"
              type="text"
              class="compact-input"
              placeholder="Deixe em branco para usar o título do Blue Pages"
              value="${escapeHtml(d.title)}"
              autocomplete="off"
            />
          </div>

          <div class="field">
            <label class="field-label">Tipo de meta</label>
            <div class="reading-type-switch">
              <button
                type="button"
                class="habit-freq-pill${d.goal_type === "daily" ? " active" : ""}"
                data-reading-goal-type="daily"
              >Meta diária recorrente</button>
              <button
                type="button"
                class="habit-freq-pill${d.goal_type === "deadline" ? " active" : ""}"
                data-reading-goal-type="deadline"
              >Meta por prazo</button>
            </div>
          </div>

          ${
            d.goal_type === "daily"
              ? `
                <div class="field">
                  <label class="field-label" for="input-reading-daily-pages">Páginas por dia</label>
                  <input
                    id="input-reading-daily-pages"
                    type="number"
                    min="1"
                    max="5000"
                    class="compact-input"
                    value="${escapeHtml(d.daily_pages)}"
                  />
                </div>
                <div class="field">
                  <label class="field-label">Frequência</label>
                  <div class="reading-freq-switch">
                    <button
                      type="button"
                      class="habit-freq-pill${d.frequency_mode === "daily" ? " active" : ""}"
                      data-reading-freq="daily"
                    >Todos os dias</button>
                    <button
                      type="button"
                      class="habit-freq-pill${d.frequency_mode === "custom" ? " active" : ""}"
                      data-reading-freq="custom"
                    >Dias específicos</button>
                  </div>
                  ${
                    d.frequency_mode === "custom"
                      ? `<div class="reading-days-row">${daysHtml}</div>`
                      : ""
                  }
                </div>
              `
              : `
                <div class="field">
                  <label class="field-label" for="input-reading-deadline">Data limite</label>
                  <input
                    id="input-reading-deadline"
                    type="date"
                    class="compact-input"
                    value="${escapeHtml(d.deadline)}"
                  />
                </div>
                ${deadlinePreviewHtml}
              `
          }

          ${
            d.error
              ? `<div class="alert alert-error"><span>${escapeHtml(d.error)}</span></div>`
              : ""
          }
        </div>

        <div class="modal-footer">
          <span></span>
          <div class="modal-footer-right">
            <button type="button" class="btn-secondary" id="btn-cancel-reading-modal">Cancelar</button>
            <button
              type="button"
              class="btn-primary"
              id="btn-save-reading"
              ${!d.book_path.trim() || d.saving ? "disabled" : ""}
            >${d.saving ? "Salvando..." : "Salvar"}</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

let lastRenderedViewKey = "";

function getViewKey(view: ActiveView): string {
  return view.kind === "project" ? `project:${view.projectId}` : view.kind;
}

function render(): void {
  const prevViewKey = lastRenderedViewKey;
  const nextViewKey = getViewKey(state.view);
  const sameView = prevViewKey === nextViewKey;
  const prevScroll = sameView
    ? (document.querySelector<HTMLElement>(".main-scroll")?.scrollTop ?? 0)
    : 0;
  lastRenderedViewKey = nextViewKey;

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const prevProgressTransforms = new Map<string, string>();
  if (sameView && !reducedMotion) {
    document
      .querySelectorAll<HTMLElement>("[data-progress-key]")
      .forEach((el) => {
        const key = el.dataset.progressKey;
        if (key && el.style.transform) {
          prevProgressTransforms.set(key, el.style.transform);
        }
      });
  }

  appRoot.innerHTML = `
    <div class="app-frame">
      <div class="workspace">
        ${renderSidebar()}
        ${renderMainContent()}
      </div>
      <div id="pomodoro-bar-root"></div>
      ${renderStatusBar()}
    </div>
    ${renderHabitModal()}
    ${renderReadingModal()}
    ${renderImportModal()}
    ${renderSettingsModal()}
  `;

  if (prevProgressTransforms.size > 0) {
    document
      .querySelectorAll<HTMLElement>("[data-progress-key]")
      .forEach((el) => {
        const key = el.dataset.progressKey;
        if (!key) return;
        const prevTransform = prevProgressTransforms.get(key);
        const nextTransform = el.style.transform;
        if (prevTransform && prevTransform !== nextTransform) {
          el.style.transition = "none";
          el.style.transform = prevTransform;
          void el.offsetWidth;
          el.style.transition = "";
          el.style.transform = nextTransform;
        }
      });
  }

  const nextScrollEl = document.querySelector<HTMLElement>(".main-scroll");
  if (nextScrollEl && prevScroll > 0) {
    nextScrollEl.scrollTop = prevScroll;
  }
  bindEvents();
  renderPomodoroBar();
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

  document
    .getElementById("btn-daijiro-avatar")
    ?.addEventListener("click", () => {
      const snap = pomodoro.getSnapshot();
      if (snap.phase === "idle") {
        playAppSound("pet");
        triggerDaijiroMood("happy", "Daijiro ronronou! (=^･ω･^=)", 2500, true);
      } else if (snap.phase !== "configuring") {
        pomodoro.setExpanded(!snap.expanded);
      }
    });

  document
    .getElementById("btn-footer-free-focus")
    ?.addEventListener("click", openFreeFocusModal);

  document.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nav = btn.dataset.nav as
        | "inbox"
        | "today"
        | "upcoming"
        | "calendar"
        | "habits"
        | "readings"
        | "completed"
        | undefined;
      if (!nav) return;
      state.view = { kind: nav };
      state.confirmClearCompleted = false;
      state.confirmDeleteProjectId = null;
      state.confirmDeleteHabitId = null;
      state.confirmDeleteReadingId = null;
      state.renamingProjectId = null;
      state.boardAddingCol = null;
      state.boardAddingText = "";
      render();
    });
  });

  document
    .querySelectorAll<HTMLButtonElement>("[data-open-readings-view]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        state.view = { kind: "readings" };
        state.confirmClearCompleted = false;
        state.confirmDeleteProjectId = null;
        state.confirmDeleteHabitId = null;
        state.confirmDeleteReadingId = null;
        render();
      });
    });

  document
    .getElementById("btn-new-reading")
    ?.addEventListener("click", openNewReadingModal);

  document
    .querySelectorAll<HTMLButtonElement>("[data-readings-filter]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextFilter = btn.dataset.readingsFilter as
          | ReadingsFilter
          | undefined;
        if (!nextFilter || nextFilter === state.readingsFilter) return;
        state.readingsFilter = nextFilter;
        state.confirmDeleteReadingId = null;
        render();
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-read-now]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.readNow;
        if (id) void handleStartReadingNow(id);
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-edit-reading]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.editReading;
        const goal = (state.store.reading_goals ?? []).find((g) => g.id === id);
        if (goal) openEditReadingModal(goal);
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-archive-reading]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.archiveReading;
        if (id) void handleToggleArchiveReadingGoal(id);
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-delete-reading]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.deleteReading;
        if (!id) return;
        if (state.confirmDeleteReadingId === id) {
          void handleDeleteReadingGoal(id);
        } else {
          state.confirmDeleteReadingId = id;
          render();
        }
      });
    });

  document.getElementById("btn-cal-prev")?.addEventListener("click", () => {
    const next = shiftMonth(state.calendarYear, state.calendarMonth, -1);
    state.calendarYear = next.year;
    state.calendarMonth = next.month;
    state.calendarSelectedDate = clampSelectedDateToMonth(
      state.calendarSelectedDate,
      next.year,
      next.month
    );
    render();
  });

  document.getElementById("btn-cal-next")?.addEventListener("click", () => {
    const next = shiftMonth(state.calendarYear, state.calendarMonth, 1);
    state.calendarYear = next.year;
    state.calendarMonth = next.month;
    state.calendarSelectedDate = clampSelectedDateToMonth(
      state.calendarSelectedDate,
      next.year,
      next.month
    );
    render();
  });

  document.getElementById("btn-cal-today")?.addEventListener("click", () => {
    const now = new Date();
    state.calendarYear = now.getFullYear();
    state.calendarMonth = now.getMonth();
    state.calendarSelectedDate = getTodayISO(now);
    render();
  });

  document
    .querySelectorAll<HTMLButtonElement>("[data-cal-filter]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const f = btn.dataset.calFilter as CalendarFilter | undefined;
        if (!f || f === state.calendarFilter) return;
        state.calendarFilter = f;
        render();
      });
    });

  document
    .querySelectorAll<HTMLElement>(".cal-cell[data-cal-date]")
    .forEach((cell) => {
      cell.addEventListener("click", () => {
        const dateISO = cell.dataset.calDate;
        if (!dateISO) return;
        state.calendarSelectedDate = dateISO;
        const dt = parseISODate(dateISO);
        if (dt) {
          state.calendarYear = dt.getFullYear();
          state.calendarMonth = dt.getMonth();
        }
        render();
      });
      cell.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          cell.click();
        }
      });
    });

  document
    .getElementById("input-cal-quick-add")
    ?.addEventListener("input", (e) => {
      state.calendarQuickInput = (e.target as HTMLInputElement).value;
    });

  document
    .getElementById("form-cal-quick-add")
    ?.addEventListener("submit", (e) => {
      e.preventDefault();
      void handleCalendarQuickAdd();
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-layout-mode]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.layoutMode as "list" | "board" | undefined;
        if (!mode || mode === state.layoutMode) return;
        state.layoutMode = mode;
        state.boardAddingCol = null;
        state.boardAddingText = "";
        window.localStorage.setItem("daijiro_layout_mode", mode);
        render();
      });
    });

  document
    .querySelector("[data-toggle-board-habits]")
    ?.addEventListener("click", () => {
      state.boardHabitsCollapsed = !state.boardHabitsCollapsed;
      render();
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-kanban-add-open]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const col = btn.dataset.kanbanAddOpen as TaskStatus | undefined;
        if (!col) return;
        state.boardAddingCol = col;
        state.boardAddingText = "";
        render();
        const inp = document.getElementById(
          "input-kanban-add"
        ) as HTMLInputElement | null;
        inp?.focus();
      });
    });

  document
    .querySelector<HTMLInputElement>("[data-kanban-add-input]")
    ?.addEventListener("input", (e) => {
      state.boardAddingText = (e.target as HTMLInputElement).value;
    });

  document
    .querySelector<HTMLInputElement>("[data-kanban-add-input]")
    ?.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        state.boardAddingCol = null;
        state.boardAddingText = "";
        render();
      }
    });

  document
    .querySelector<HTMLButtonElement>("[data-kanban-add-cancel]")
    ?.addEventListener("click", () => {
      state.boardAddingCol = null;
      state.boardAddingText = "";
      render();
    });

  document
    .querySelector<HTMLFormElement>("[data-kanban-add-form]")
    ?.addEventListener("submit", (e) => {
      e.preventDefault();
      const form = e.currentTarget as HTMLFormElement;
      const col = form.dataset.kanbanAddForm as TaskStatus | undefined;
      if (!col || !state.boardAddingText.trim()) return;
      const text = state.boardAddingText;
      state.boardAddingCol = null;
      state.boardAddingText = "";
      void (async () => {
        const created = await createTaskFromRawText(text, col);
        if (created) render();
      })();
    });

  // Habits & Pomodoro triggers
  document
    .getElementById("btn-new-habit")
    ?.addEventListener("click", openNewHabitModal);

  document
    .querySelectorAll<HTMLButtonElement>("[data-start-focus-habit]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const habitId = btn.dataset.startFocusHabit;
        const dateISO = btn.dataset.habitDate ?? getTodayISO();
        if (habitId) openHabitFocus(habitId, dateISO);
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-start-focus-task]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const taskId = btn.dataset.startFocusTask;
        if (taskId) openTaskFocus(taskId);
      });
    });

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

  if (state.readingModalOpen) {
    document
      .getElementById("reading-backdrop")
      ?.addEventListener("click", (e) => {
        if (e.target === e.currentTarget) closeReadingModal();
      });
    document
      .getElementById("btn-close-reading-modal")
      ?.addEventListener("click", closeReadingModal);
    document
      .getElementById("btn-cancel-reading-modal")
      ?.addEventListener("click", closeReadingModal);

    const rPathInp = document.getElementById(
      "input-reading-path"
    ) as HTMLInputElement | null;
    rPathInp?.addEventListener("input", () => {
      state.readingDraft.book_path = rPathInp.value;
      state.readingDraft.error = null;
      const saveBtn = document.getElementById(
        "btn-save-reading"
      ) as HTMLButtonElement | null;
      if (saveBtn) {
        saveBtn.disabled = !rPathInp.value.trim() || state.readingDraft.saving;
      }
    });

    const rTitleInp = document.getElementById(
      "input-reading-title"
    ) as HTMLInputElement | null;
    rTitleInp?.addEventListener("input", () => {
      state.readingDraft.title = rTitleInp.value;
    });

    document
      .querySelectorAll<HTMLButtonElement>("[data-reading-goal-type]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const gt = btn.dataset.readingGoalType as ReadingGoalType | undefined;
          if (!gt || gt === state.readingDraft.goal_type) return;
          state.readingDraft.goal_type = gt;
          state.readingDraft.error = null;
          renderPreservingReadingModalScroll();
        });
      });

    const rDailyInp = document.getElementById(
      "input-reading-daily-pages"
    ) as HTMLInputElement | null;
    rDailyInp?.addEventListener("input", () => {
      state.readingDraft.daily_pages = rDailyInp.value;
    });

    document
      .querySelectorAll<HTMLButtonElement>("[data-reading-freq]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const fm = btn.dataset.readingFreq as "daily" | "custom" | undefined;
          if (!fm || fm === state.readingDraft.frequency_mode) return;
          state.readingDraft.frequency_mode = fm;
          renderPreservingReadingModalScroll();
        });
      });

    document
      .querySelectorAll<HTMLButtonElement>("[data-reading-day]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const day = Number(btn.dataset.readingDay);
          if (!Number.isInteger(day) || day < 0 || day > 6) return;
          const cur = state.readingDraft.days_of_week;
          let next = cur.includes(day)
            ? cur.filter((x) => x !== day)
            : [...cur, day].sort((a, b) => a - b);
          if (next.length === 0) next = [day];
          state.readingDraft.days_of_week = next;
          renderPreservingReadingModalScroll();
        });
      });

    const rDeadlineInp = document.getElementById(
      "input-reading-deadline"
    ) as HTMLInputElement | null;
    rDeadlineInp?.addEventListener("change", () => {
      state.readingDraft.deadline = rDeadlineInp.value;
      renderPreservingReadingModalScroll();
    });

    document
      .getElementById("btn-save-reading")
      ?.addEventListener("click", () => {
        void handleSaveReadingGoal();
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
        state.boardAddingCol = null;
        state.boardAddingText = "";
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

        if (id.startsWith("task-book:")) {
          const taskId = id.slice("task-book:".length);
          const task = state.store.tasks.find((t) => t.id === taskId);
          if (task) {
            const nextPath = val || null;
            void handleUpdateTask({
              ...task,
              book_path: nextPath,
              book_auto_complete: nextPath ? (task.book_auto_complete ?? true) : false,
            }).then(() => {
              if (nextPath) void reconcileBluePagesSync(state.readingSync);
            });
          } else {
            render();
          }
          return;
        }

        if (id === "reading-book") {
          if (val === "__manual__") {
            state.readingDraft.manualPathMode = true;
            state.readingDraft.book_path = "";
          } else {
            state.readingDraft.manualPathMode = false;
            state.readingDraft.book_path = val;
            if (!state.readingDraft.title.trim()) {
              const b = getBookProgressForPath(state.readingSync, val);
              if (b?.title) {
                state.readingDraft.title = b.title;
              }
            }
          }
          state.readingDraft.error = null;
          renderPreservingReadingModalScroll();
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
    .querySelectorAll<HTMLInputElement>("[data-detail-book-path]")
    .forEach((inp) => {
      inp.addEventListener("change", () => {
        const task = state.store.tasks.find(
          (t) => t.id === inp.dataset.detailBookPath
        );
        const nextPath = inp.value.trim() || null;
        if (task && nextPath !== (task.book_path ?? null)) {
          void handleUpdateTask({
            ...task,
            book_path: nextPath,
            book_auto_complete: nextPath ? (task.book_auto_complete ?? true) : false,
          }).then(() => {
            if (nextPath) void reconcileBluePagesSync(state.readingSync);
          });
        }
      });
    });

  document
    .querySelectorAll<HTMLInputElement>("[data-detail-book-auto]")
    .forEach((chk) => {
      chk.addEventListener("change", () => {
        const task = state.store.tasks.find(
          (t) => t.id === chk.dataset.detailBookAuto
        );
        if (task) {
          void handleUpdateTask({
            ...task,
            book_auto_complete: chk.checked,
          });
        }
      });
    });

  document
    .querySelectorAll<HTMLButtonElement>("[data-open-book-task]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const taskId = btn.dataset.openBookTask;
        if (taskId) void handleOpenTaskBook(taskId);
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

    const bluePagesBinInp = document.getElementById(
      "input-blue-pages-bin"
    ) as HTMLInputElement | null;
    bluePagesBinInp?.addEventListener("input", () => {
      state.draftConfig.blue_pages_binary = bluePagesBinInp.value.trim() || null;
    });

    document
      .getElementById("btn-test-sound")
      ?.addEventListener("click", () => {
        void handleTestSound();
      });

    document
      .getElementById("btn-test-notification")
      ?.addEventListener("click", () => {
        void handleTestSystemNotification();
      });

    document
      .querySelectorAll<HTMLInputElement>("[data-settings-toggle]")
      .forEach((chk) => {
        chk.addEventListener("change", () => {
          const key = chk.dataset.settingsToggle;
          if (!key) return;
          if (key === "autostart") {
            state.draftAutostartEnabled = chk.checked;
          } else if (key === "sound_enabled") {
            state.draftConfig.sound_enabled = chk.checked;
          } else if (key === "notifications_enabled") {
            state.draftConfig.notifications_enabled = chk.checked;
          } else if (key === "notify_habits") {
            state.draftConfig.notify_habits = chk.checked;
          } else if (key === "notify_tasks") {
            state.draftConfig.notify_tasks = chk.checked;
          } else if (key === "notify_pomodoro") {
            state.draftConfig.notify_pomodoro = chk.checked;
          } else if (key === "minimize_to_tray") {
            state.draftConfig.minimize_to_tray = chk.checked;
          } else if (key === "start_minimized") {
            state.draftConfig.start_minimized = chk.checked;
          }
          render();
        });
      });

    document
      .querySelectorAll<HTMLButtonElement>("[data-set-lead-min]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = Number.parseInt(btn.dataset.setLeadMin ?? "0", 10);
          if (Number.isFinite(val)) {
            state.draftConfig.task_reminder_lead_minutes = val;
            render();
          }
        });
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
  const pomoSnap = pomodoro.getSnapshot();

  if (e.key === "Escape") {
    if (pomoSnap.pendingSwitchTarget) {
      e.preventDefault();
      pomodoro.dismissSwitch();
      return;
    }
    if (pomoSnap.phase === "configuring") {
      e.preventDefault();
      if (pomoTargetPickerOpen) {
        pomoTargetPickerOpen = false;
        renderPomodoroOverlay();
        return;
      }
      pomodoro.cancel();
      return;
    }
    if (pomoSnap.expanded) {
      e.preventDefault();
      pomodoro.setExpanded(false);
      return;
    }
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
    if (state.readingModalOpen) {
      e.preventDefault();
      closeReadingModal();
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
      state.confirmDeleteHabitId ||
      state.confirmDeleteReadingId
    ) {
      state.confirmClearCompleted = false;
      state.confirmDeleteProjectId = null;
      state.confirmDeleteHabitId = null;
      state.confirmDeleteReadingId = null;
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
    state.view.kind === "calendar" &&
    !state.importOpen &&
    !state.settingsOpen &&
    !state.habitModalOpen &&
    !state.readingModalOpen &&
    pomoSnap.phase !== "configuring" &&
    !pomoSnap.expanded &&
    !pomoSnap.pendingSwitchTarget &&
    !isTypingInField(e.target)
  ) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const dir = e.key === "ArrowLeft" ? -1 : 1;
      if (e.shiftKey) {
        const next = shiftMonth(state.calendarYear, state.calendarMonth, dir);
        state.calendarYear = next.year;
        state.calendarMonth = next.month;
        state.calendarSelectedDate = clampSelectedDateToMonth(
          state.calendarSelectedDate,
          next.year,
          next.month
        );
      } else {
        const base = parseISODate(state.calendarSelectedDate) ?? new Date();
        const nextDt = addDays(base, dir);
        state.calendarSelectedDate = formatDateISO(nextDt);
        state.calendarYear = nextDt.getFullYear();
        state.calendarMonth = nextDt.getMonth();
      }
      render();
      return;
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "t") {
      e.preventDefault();
      const now = new Date();
      state.calendarYear = now.getFullYear();
      state.calendarMonth = now.getMonth();
      state.calendarSelectedDate = getTodayISO(now);
      render();
      return;
    }
  }

  if (
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    e.key.toLowerCase() === "q" &&
    !state.importOpen &&
    !state.settingsOpen &&
    !state.habitModalOpen &&
    !state.readingModalOpen &&
    pomoSnap.phase !== "configuring" &&
    !pomoSnap.expanded &&
    !pomoSnap.pendingSwitchTarget &&
    !isTypingInField(e.target)
  ) {
    e.preventDefault();
    if (state.view.kind === "calendar") {
      const inp = document.getElementById(
        "input-cal-quick-add"
      ) as HTMLInputElement | null;
      inp?.focus();
    } else {
      focusQuickInput();
    }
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
  initDragController({
    getDailyBlocks: getDailyTimelineBlocks,
    onReorderDaily: (dateISO, orderedKeys) => {
      void handleReorderDaily(dateISO, orderedKeys);
    },
    onReorderTasks: (orderedIds) => {
      void handleReorderTasks(orderedIds);
    },
    onReorderHabits: (orderedIds) => {
      void handleReorderHabits(orderedIds);
    },
    onTimeLock: (_anchorKey, reason) => {
      showToast(reason, "info");
    },
  });
  initKanbanDrag({
    onMoveCard: (taskId, fromStatus, toStatus, orderedTargetIds) => {
      void handleMoveKanbanCard(taskId, fromStatus, toStatus, orderedTargetIds);
    },
  });
  initCalendarDrag({
    onReschedule: (taskId, targetDateISO) => {
      void handleRescheduleTask(taskId, targetDateISO);
    },
  });
  render();
  try {
    const [config, store, autostart, trayOk, readingSync] = await Promise.all([
      loadConfig(),
      getStore(),
      getAutostartEnabled().catch(() => false),
      isTrayAvailable().catch(() => true),
      getReadingProgress().catch(() => structuredClone(EMPTY_BLUE_PAGES_SYNC)),
    ]);
    state.config = {
      ...structuredClone(DEFAULT_CONFIG),
      ...config,
    };
    configLoaded = true;
    pomodoro.setMuted(state.config.sound_enabled === false);
    state.autostartEnabled = autostart;
    state.trayAvailable = trayOk;
    state.store = {
      projects: store.projects ?? [],
      tasks: store.tasks ?? [],
      habits: sortHabitsByOrder(store.habits ?? []),
      daily_order: store.daily_order ?? {},
      reading_goals: store.reading_goals ?? [],
    };
    await reconcileBluePagesSync(readingSync).catch((err) => {
      console.error("[blue-pages] Erro na reconciliação inicial:", err);
    });
    await syncPendingInkTasks();
  } catch (err) {
    showToast(`Falha ao carregar dados locais: ${formatError(err)}`, "error");
  }
  render();
  updateTopPomodoroLine(pomodoro.getSnapshot());
  focusQuickInput();

  void listen<BluePagesSync>("blue-pages-sync", (event) => {
    if (event.payload) {
      void reconcileBluePagesSync(event.payload);
    }
  }).catch(() => {});

  void listen<InkSyncTask[]>("daijiro-ink-sync", () => {
    void syncPendingInkTasks();
  }).catch(() => {});

  window.addEventListener("focus", () => {
    const nowMs = Date.now();
    if (nowMs - lastInkFocusCheckMs < 1500) return;
    lastInkFocusCheckMs = nowMs;
    void syncPendingInkTasks();
  });

  void listen<{ kind: string; id: string; title: string; body: string }>(
    "reminder-triggered",
    (event) => {
      const payload = event.payload;
      if (!payload) return;
      if (payload.kind === "habit") {
        state.activeReminderHabitId = payload.id;
        renderReminderToast();
      } else {
        showToast(`${payload.title} · ${payload.body}`, "info");
      }
    }
  ).catch(() => {});

  void listen("tray-quick-focus", () => {
    openFreeFocusModal();
  }).catch(() => {});
}

void bootstrap();
