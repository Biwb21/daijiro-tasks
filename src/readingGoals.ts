import type {
  BluePagesBook,
  BluePagesSync,
  ReadingGoal,
} from "./types.ts";
import { bookBasename, getBookProgressForPath } from "./bluePagesSync.ts";

export interface ReadingTotalProgress {
  label: string;
  percent: number;
  hasTotalPages: boolean;
}

export interface ReadingGoalStatus {
  title: string;
  book: BluePagesBook | null;
  completed: boolean;
  hasTotalPages: boolean;
  totalProgressLabel: string;
  totalPercent: number;
  pagesReadToday: number;
  scheduledToday: boolean;
  todayTarget: number | null;
  todayGoalMet: boolean;
  remainingPages: number | null;
  daysRemaining: number | null;
  overdueDays: number;
  isOverdue: boolean;
  missingTotalForDeadline: boolean;
}

export function getReadingBookTitle(
  goal: Pick<ReadingGoal, "book_path" | "title">,
  book: BluePagesBook | null
): string {
  const syncedTitle = book?.title?.trim();
  if (syncedTitle) return syncedTitle;
  const savedTitle = goal.title?.trim();
  if (savedTitle) return savedTitle;
  return bookBasename(goal.book_path);
}

export function isReadingBookCompleted(book: BluePagesBook | null): boolean {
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

export function formatReadingPercentPtBr(percent: number): string {
  const clamped = Math.max(
    0,
    Math.min(100, Number.isFinite(percent) ? percent : 0)
  );
  const rounded = Math.round(clamped * 10) / 10;
  if (Number.isInteger(rounded)) return `${rounded}%`;
  return `${rounded.toFixed(1).replace(".", ",")}%`;
}

export function formatReadingTotalProgress(
  book: BluePagesBook | null
): ReadingTotalProgress {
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
    label: cur > 0 ? `pág. ${cur}` : "Total de páginas ainda não detectado",
    percent: fallbackPct,
    hasTotalPages: false,
  };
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

export function computeReadingGoalStatus(
  goal: ReadingGoal,
  sync: BluePagesSync,
  todayISO: string
): ReadingGoalStatus {
  const book = getBookProgressForPath(sync, goal.book_path);
  const title = getReadingBookTitle(goal, book);
  const completed = isReadingBookCompleted(book);
  const progress = formatReadingTotalProgress(book);
  const pagesReadToday = getPagesReadToday(book, todayISO);

  if (goal.goal_type === "daily") {
    const days =
      goal.days_of_week && goal.days_of_week.length > 0
        ? goal.days_of_week
        : [0, 1, 2, 3, 4, 5, 6];
    const scheduledToday =
      !completed && days.includes(isoDateToWeekdayMon0(todayISO));
    const target = Math.max(1, Math.round(goal.daily_pages ?? 15));
    const todayTarget = scheduledToday ? target : null;
    const todayGoalMet =
      completed || (todayTarget !== null && pagesReadToday >= todayTarget);

    return {
      title,
      book,
      completed,
      hasTotalPages: progress.hasTotalPages,
      totalProgressLabel: progress.label,
      totalPercent: progress.percent,
      pagesReadToday,
      scheduledToday,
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
    };
  }

  // goal_type === "deadline"
  const scheduledToday = !completed;
  const rawDiff = goal.deadline ? diffCalendarDays(todayISO, goal.deadline) : 0;
  const daysRemaining = Math.max(1, rawDiff + 1);
  const isOverdue = !completed && Boolean(goal.deadline) && rawDiff < 0;
  const overdueDays = isOverdue ? Math.abs(rawDiff) : 0;

  if (!book || !progress.hasTotalPages) {
    return {
      title,
      book,
      completed,
      hasTotalPages: false,
      totalProgressLabel: progress.label,
      totalPercent: progress.percent,
      pagesReadToday,
      scheduledToday,
      todayTarget: null,
      todayGoalMet: completed,
      remainingPages: null,
      daysRemaining,
      overdueDays,
      isOverdue,
      missingTotalForDeadline: !completed,
    };
  }

  const cur = Math.max(0, Math.round(book.current_page || 0));
  const total = Math.max(0, Math.round(book.total_pages || 0));
  const remainingPages = Math.max(0, total - cur);
  const todayTarget = completed ? 0 : Math.ceil(remainingPages / daysRemaining);
  const todayGoalMet =
    completed || (todayTarget > 0 && pagesReadToday >= todayTarget);

  return {
    title,
    book,
    completed,
    hasTotalPages: true,
    totalProgressLabel: progress.label,
    totalPercent: progress.percent,
    pagesReadToday,
    scheduledToday,
    todayTarget,
    todayGoalMet,
    remainingPages,
    daysRemaining,
    overdueDays,
    isOverdue,
    missingTotalForDeadline: false,
  };
}
