import { jsDateToHabitDow } from "./habitCatalog.ts";
import { formatDateISO, parseISODate } from "./naturalParser.ts";

export type CalendarFilter = "all" | "tasks" | "habits";

export interface CalendarDayCell {
  dateISO: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  date: Date;
}

export function buildMonthGrid(
  year: number,
  monthIndex: number,
  todayISO: string
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const leadingDays = jsDateToHabitDow(firstOfMonth);
  const lastOfMonth = new Date(year, monthIndex + 1, 0);
  const daysInMonth = lastOfMonth.getDate();
  const totalCells = leadingDays + daysInMonth > 35 ? 42 : 35;

  const start = new Date(year, monthIndex, 1 - leadingDays);
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const dateISO = formatDateISO(dt);
    cells.push({
      dateISO,
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getFullYear() === year && dt.getMonth() === monthIndex,
      isToday: dateISO === todayISO,
      date: dt,
    });
  }

  return cells;
}

export function shiftMonth(
  year: number,
  monthIndex: number,
  deltaMonths: number
): { year: number; month: number } {
  const dt = new Date(year, monthIndex + deltaMonths, 1);
  return {
    year: dt.getFullYear(),
    month: dt.getMonth(),
  };
}

export function clampSelectedDateToMonth(
  currentISO: string,
  year: number,
  monthIndex: number
): string {
  const parsed = parseISODate(currentISO);
  const wantedDay = parsed ? parsed.getDate() : 1;
  const maxDay = new Date(year, monthIndex + 1, 0).getDate();
  const safeDay = Math.min(wantedDay, maxDay);
  return formatDateISO(new Date(year, monthIndex, safeDay));
}

export function formatCalendarMonthTitle(
  year: number,
  monthIndex: number
): string {
  const raw = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));
  return raw.replace(/\s+de\s+/i, " ").toLowerCase();
}

export function formatCalendarDayHeading(dateISO: string): string {
  const dt = parseISODate(dateISO);
  if (!dt) return dateISO;
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(dt);
}

export function formatShortDayMonth(dateISO: string): string {
  const dt = parseISODate(dateISO);
  if (!dt) return dateISO;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "short",
  }).format(dt);
}

export function getDateRelationBadge(
  dateISO: string,
  todayISO: string
): { label: string; kind: "today" | "past" | "future" } {
  if (dateISO === todayISO) {
    return { label: "Hoje", kind: "today" };
  }
  if (dateISO < todayISO) {
    return { label: "Atrasado", kind: "past" };
  }
  return { label: "Em breve", kind: "future" };
}
