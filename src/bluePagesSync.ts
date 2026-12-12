import type {
  BluePagesBook,
  BluePagesSync,
  Habit,
  Task,
  TaskBookGoalType,
} from "./types.ts";

export const EMPTY_BLUE_PAGES_SYNC: BluePagesSync = {
  version: 1,
  updated_at: null,
  books: {},
};

export interface BookTotalProgress {
  label: string;
  percent: number;
  hasTotalPages: boolean;
}

export interface TaskReadingStatus {
  book: BluePagesBook | null;
  title: string;
  completed: boolean;
  hasTotalPages: boolean;
  totalProgressLabel: string;
  totalPercent: number;
  pagesReadToday: number;
  goalType: TaskBookGoalType | null;
  todayTarget: number | null;
  todayGoalMet: boolean;
  remainingPages: number | null;
  daysRemaining: number | null;
  overdueDays: number;
  isOverdue: boolean;
  missingTotalForDeadline: boolean;
  shouldAutoComplete: boolean;
}

export interface HabitReadingStatus {
  book: BluePagesBook | null;
  title: string | null;
  completed: boolean;
  hasTotalPages: boolean;
  totalProgressLabel: string | null;
  totalPercent: number;
  pagesReadToday: number;
  todayTarget: number;
  todayGoalMet: boolean;
}

export function getBookProgressForPath(
  sync: BluePagesSync,
  path: string | null | undefined
): BluePagesBook | null {
  const clean = path?.trim();
  if (!clean || !sync?.books) return null;
  return sync.books[clean] ?? null;
}

export function formatReadingPercentPtBr(percent: number): string {
  const clamped = Math.max(
    0,
    Math.min(100, Number.isFinite(percent) ? percent : 0)
  );
  const rounded = Math.round(clamped * 10) / 10;
  return Number.isInteger(rounded)
    ? `${rounded}%`
    : `${rounded.toFixed(1).replace(".", ",")}%`;
}

export function formatBookPercent(percent: number): string {
  const clamped = Math.max(
    0,
    Math.min(100, Number.isFinite(percent) ? percent : 0)
  );
  const rounded = Math.round(clamped * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

export function formatBookProgressLabel(book: BluePagesBook): string {
  const cur = Math.max(0, Math.round(book.current_page || 0));
  const total = Math.max(0, Math.round(book.total_pages || 0));
  const pct = formatBookPercent(book.percent);
  if (total > 0) {
    return `pág. ${cur} / ${total} — ${pct}`;
  }
  return `pág. ${cur} — ${pct}`;
}

export function isBookCompleted(book: BluePagesBook | null): boolean {
  if (!book) return false;
  if (Number.isFinite(book.percent) && book.percent >= 100 - 1e-6) {
    return true;
  }
  return (
    Number.isFinite(book.total_pages) &&
    book.total_pages > 0 &&
    Number.isFinite(book.current_page) &&
    book.current_page >= book.total_pages
  );
}

export function getPagesReadToday(
  book: BluePagesBook | null,
  todayISO: string
): number {
  if (!book || book.last_read_date !== todayISO) return 0;
  return Math.max(0, Math.round(book.pages_read_today || 0));
}

export function formatBookTotalProgress(
  book: BluePagesBook | null
): BookTotalProgress {
  if (!book) {
    return {
      label: "Aguardando sincronização do Blue Pages",
      percent: 0,
      hasTotalPages: false,
    };
  }

  const cur = Math.max(0, Math.round(book.current_page || 0));
  const total = Math.max(0, Math.round(book.total_pages || 0));

  if (total > 0) {
    const rawPct =
      Number.isFinite(book.percent) && book.percent > 0
        ? book.percent
        : (cur / total) * 100;
    const clampedPct = Math.max(0, Math.min(100, rawPct));
    return {
      label: `pág. ${cur} / ${total} — ${formatReadingPercentPtBr(clampedPct)}`,
      percent: clampedPct,
      hasTotalPages: true,
    };
  }

  const fallbackPct = Math.max(
    0,
    Math.min(100, Number.isFinite(book.percent) ? book.percent : 0)
  );
  return {
    label: cur > 0 ? `pág. ${cur}` : "Total de páginas não detectado",
    percent: fallbackPct,
    hasTotalPages: false,
  };
}

export function bookBasename(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? filePath;
}

export function listDetectedBooks(
  sync: BluePagesSync
): { path: string; book: BluePagesBook }[] {
  const entries = Object.entries(sync?.books ?? {}).map(([path, book]) => ({
    path,
    book,
  }));
  return entries.sort((a, b) => {
    const da = a.book.last_read_date || "";
    const db = b.book.last_read_date || "";
    if (da !== db) return db.localeCompare(da);
    return (a.book.title || a.path).localeCompare(
      b.book.title || b.path,
      "pt-BR"
    );
  });
}

function parseISOUTC(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number.parseInt(m[1], 10);
  const mo = Number.parseInt(m[2], 10);
  const d = Number.parseInt(m[3], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) {
    return null;
  }
  return Date.UTC(y, mo - 1, d);
}

export function diffCalendarDays(fromISO: string, toISO: string): number {
  const fromUtc = parseISOUTC(fromISO);
  const toUtc = parseISOUTC(toISO);
  if (fromUtc === null || toUtc === null) return 0;
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function isoDateToWeekdayMon0(dateISO: string): number {
  const utc = parseISOUTC(dateISO);
  if (utc === null) return 0;
  const jsDay = new Date(utc).getUTCDay();
  return (jsDay + 6) % 7;
}

export function computeTaskReadingStatus(
  task: Pick<
    Task,
    | "completed"
    | "book_path"
    | "book_auto_complete"
    | "book_goal_type"
    | "book_pages_target"
    | "book_deadline"
  >,
  sync: BluePagesSync,
  todayISO: string
): TaskReadingStatus | null {
  const cleanPath = task.book_path?.trim();
  if (!cleanPath) return null;

  const book = getBookProgressForPath(sync, cleanPath);
  const title = book?.title?.trim() || bookBasename(cleanPath);
  const completed = isBookCompleted(book);
  const progress = formatBookTotalProgress(book);
  const pagesReadToday = getPagesReadToday(book, todayISO);
  const goalType: TaskBookGoalType | null =
    task.book_goal_type === "deadline"
      ? "deadline"
      : task.book_goal_type === "pages"
        ? "pages"
        : task.book_pages_target && task.book_pages_target > 0
          ? "pages"
          : task.book_deadline
            ? "deadline"
            : null;

  if (goalType === "deadline") {
    const rawDiff = task.book_deadline
      ? diffCalendarDays(todayISO, task.book_deadline)
      : 0;
    const daysRemaining = Math.max(1, rawDiff + 1);
    const isOverdue = !completed && Boolean(task.book_deadline) && rawDiff < 0;
    const overdueDays = isOverdue ? Math.abs(rawDiff) : 0;

    if (!book || !progress.hasTotalPages) {
      const shouldAutoComplete =
        !task.completed && Boolean(task.book_auto_complete) && completed;
      return {
        book,
        title,
        completed,
        hasTotalPages: false,
        totalProgressLabel: progress.label,
        totalPercent: progress.percent,
        pagesReadToday,
        goalType,
        todayTarget: null,
        todayGoalMet: completed,
        remainingPages: null,
        daysRemaining,
        overdueDays,
        isOverdue,
        missingTotalForDeadline: !completed,
        shouldAutoComplete,
      };
    }

    const cur = Math.max(0, Math.round(book.current_page || 0));
    const total = Math.max(0, Math.round(book.total_pages || 0));
    const remainingPages = Math.max(0, total - cur);
    const todayTarget = completed ? 0 : Math.ceil(remainingPages / daysRemaining);
    const todayGoalMet =
      completed || (todayTarget > 0 && pagesReadToday >= todayTarget);
    const autoTrigger = Boolean(task.book_auto_complete) || task.book_auto_complete === undefined;
    const shouldAutoComplete =
      !task.completed && autoTrigger && (completed || (todayTarget > 0 && pagesReadToday >= todayTarget));

    return {
      book,
      title,
      completed,
      hasTotalPages: true,
      totalProgressLabel: progress.label,
      totalPercent: progress.percent,
      pagesReadToday,
      goalType,
      todayTarget,
      todayGoalMet,
      remainingPages,
      daysRemaining,
      overdueDays,
      isOverdue,
      missingTotalForDeadline: false,
      shouldAutoComplete,
    };
  }

  const todayTarget =
    goalType === "pages"
      ? Math.max(1, Math.round(task.book_pages_target ?? 15))
      : null;
  const todayGoalMet =
    completed || (todayTarget !== null && pagesReadToday >= todayTarget);
  const autoTrigger =
    Boolean(task.book_auto_complete) ||
    (goalType !== null && task.book_auto_complete === undefined);
  const shouldAutoComplete =
    !task.completed &&
    autoTrigger &&
    (completed || (todayTarget !== null && pagesReadToday >= todayTarget));

  return {
    book,
    title,
    completed,
    hasTotalPages: progress.hasTotalPages,
    totalProgressLabel: progress.label,
    totalPercent: progress.percent,
    pagesReadToday,
    goalType,
    todayTarget,
    todayGoalMet,
    remainingPages:
      book && progress.hasTotalPages
        ? Math.max(
            0,
            Math.round(book.total_pages) - Math.round(book.current_page)
          )
        : null,
    daysRemaining: null,
    overdueDays: 0,
    isOverdue: false,
    missingTotalForDeadline: false,
    shouldAutoComplete,
  };
}

export function shouldAutoCompleteTaskFromBook(
  task: Pick<
    Task,
    | "completed"
    | "book_path"
    | "book_auto_complete"
    | "book_goal_type"
    | "book_pages_target"
    | "book_deadline"
  >,
  sync: BluePagesSync,
  todayISO = ""
): boolean {
  const st = computeTaskReadingStatus(task, sync, todayISO);
  return Boolean(st?.shouldAutoComplete);
}

export function computeHabitPagesFromSync(
  habit: Pick<Habit, "book_sync_mode" | "book_path">,
  sync: BluePagesSync,
  todayISO: string
): number | null {
  if (!habit.book_sync_mode) return null;
  const books = sync?.books ?? {};
  const entries = Object.values(books);
  if (entries.length === 0) return null;

  if (habit.book_sync_mode === "any") {
    let total = 0;
    for (const book of entries) {
      total += getPagesReadToday(book, todayISO);
    }
    return total;
  }

  if (habit.book_sync_mode === "book" && habit.book_path) {
    const book = getBookProgressForPath(sync, habit.book_path);
    if (!book) return null;
    return getPagesReadToday(book, todayISO);
  }

  return null;
}

export function computeHabitReadingStatus(
  habit: Pick<Habit, "book_sync_mode" | "book_path" | "target">,
  sync: BluePagesSync,
  todayISO: string
): HabitReadingStatus | null {
  if (!habit.book_sync_mode) return null;
  const todayTarget = Math.max(1, Math.round(habit.target ?? 15));

  if (habit.book_sync_mode === "any") {
    const pages = computeHabitPagesFromSync(habit, sync, todayISO) ?? 0;
    return {
      book: null,
      title: null,
      completed: false,
      hasTotalPages: false,
      totalProgressLabel: null,
      totalPercent: 0,
      pagesReadToday: pages,
      todayTarget,
      todayGoalMet: pages >= todayTarget,
    };
  }

  const cleanPath = habit.book_path?.trim();
  const book = cleanPath ? getBookProgressForPath(sync, cleanPath) : null;
  const completed = isBookCompleted(book);
  const progress = formatBookTotalProgress(book);
  const pagesReadToday = getPagesReadToday(book, todayISO);

  return {
    book,
    title: cleanPath ? book?.title?.trim() || bookBasename(cleanPath) : null,
    completed,
    hasTotalPages: progress.hasTotalPages,
    totalProgressLabel: cleanPath ? progress.label : null,
    totalPercent: progress.percent,
    pagesReadToday,
    todayTarget,
    todayGoalMet: completed || pagesReadToday >= todayTarget,
  };
}
