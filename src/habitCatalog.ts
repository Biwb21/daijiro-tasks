import { addDays, formatDateISO } from "./naturalParser.ts";
import type { Habit } from "./types.ts";

export interface HabitIconDef {
  key: string;
  label: string;
  svgInner: string;
}

export const PRIMARY_HABIT_ICONS: HabitIconDef[] = [
  {
    key: "book",
    label: "Livro",
    svgInner: `<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>`,
  },
  {
    key: "graduation",
    label: "Estudo",
    svgInner: `<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/>`,
  },
  {
    key: "apple",
    label: "Alimentação",
    svgInner: `<path d="M12 6.5c-2.5-1.5-6-.5-6.5 3.5-.6 4.5 2.5 10 5 10 1 0 1.5-.6 2.5-.6s1.5.6 2.5.6c2.5 0 5.6-5.5 5-10-.5-4-4-5-6.5-3.5z"/><path d="M12 6.5c0-2 1.5-3.5 3.5-3.5"/>`,
  },
  {
    key: "run",
    label: "Corrida",
    svgInner: `<circle cx="15" cy="4.5" r="2"/><path d="m7 21 3-6 2.5 2v5"/><path d="m10 15 2.5-5.5-3.5-1-2.5 3"/><path d="m12.5 9.5 3.5 2.5 2.5-1.5"/>`,
  },
  {
    key: "dumbbell",
    label: "Treino",
    svgInner: `<path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3.5 9v6"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/>`,
  },
  {
    key: "briefcase",
    label: "Trabalho",
    svgInner: `<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>`,
  },
  {
    key: "laptop",
    label: "Notebook",
    svgInner: `<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/>`,
  },
  {
    key: "list",
    label: "Lista",
    svgInner: `<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>`,
  },
  {
    key: "clock",
    label: "Relógio",
    svgInner: `<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>`,
  },
  {
    key: "calendar",
    label: "Calendário",
    svgInner: `<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`,
  },
  {
    key: "medical",
    label: "Saúde",
    svgInner: `<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 8v8"/><path d="M8 12h8"/>`,
  },
  {
    key: "heart",
    label: "Coração",
    svgInner: `<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>`,
  },
  {
    key: "bed",
    label: "Sono",
    svgInner: `<path d="M2 4v16"/><path d="M2 14h20v6"/><path d="M22 20v-9a3 3 0 0 0-3-3h-8v6"/><circle cx="6.5" cy="10.5" r="2"/>`,
  },
  {
    key: "coffee",
    label: "Café",
    svgInner: `<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/>`,
  },
  {
    key: "bulb",
    label: "Ideia",
    svgInner: `<path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.1 14c.2-1 .9-1.7 1.6-2.5A6 6 0 1 0 7.3 11.5c.7.8 1.4 1.5 1.6 2.5"/>`,
  },
  {
    key: "chart",
    label: "Progresso",
    svgInner: `<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>`,
  },
  {
    key: "check",
    label: "Check",
    svgInner: `<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>`,
  },
  {
    key: "brain",
    label: "Foco",
    svgInner: `<path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.04Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.04Z"/>`,
  },
  {
    key: "pencil",
    label: "Escrita",
    svgInner: `<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>`,
  },
  {
    key: "sprout",
    label: "Planta",
    svgInner: `<path d="M12 22v-9"/><path d="M7 13c-3.5 0-5-2.5-5-6 3.5 0 6 1.5 6 5v1H7z"/><path d="M17 11c3.5 0 5-2.5 5-6-3.5 0-6 1.5-6 5v1h1z"/>`,
  },
];

export const EXTRA_HABIT_ICONS: HabitIconDef[] = [
  {
    key: "droplet",
    label: "Água",
    svgInner: `<path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z"/>`,
  },
  {
    key: "music",
    label: "Música",
    svgInner: `<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>`,
  },
  {
    key: "code",
    label: "Código",
    svgInner: `<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>`,
  },
  {
    key: "sun",
    label: "Sol",
    svgInner: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>`,
  },
  {
    key: "moon",
    label: "Lua",
    svgInner: `<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>`,
  },
  {
    key: "flame",
    label: "Chama",
    svgInner: `<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>`,
  },
  {
    key: "meditation",
    label: "Meditação",
    svgInner: `<circle cx="12" cy="5" r="2"/><path d="M7 20h10"/><path d="M12 9v5"/><path d="m8 12 4-2 4 2"/><path d="m6 17 6-3 6 3"/>`,
  },
  {
    key: "bike",
    label: "Bicicleta",
    svgInner: `<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2"/>`,
  },
  {
    key: "palette",
    label: "Arte",
    svgInner: `<circle cx="13.5" cy="6.5" r=".8"/><circle cx="17.5" cy="10.5" r=".8"/><circle cx="8.5" cy="7.5" r=".8"/><circle cx="6.5" cy="12.5" r=".8"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-5-4.5-8.6-10-8.6z"/>`,
  },
  {
    key: "camera",
    label: "Câmera",
    svgInner: `<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>`,
  },
  {
    key: "cat",
    label: "Gato",
    svgInner: `<path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3.1-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5Z"/><path d="M8 14v.5"/><path d="M16 14v.5"/><path d="M11.25 16.25h1.5L12 17l-.75-.75Z"/>`,
  },
  {
    key: "star",
    label: "Estrela",
    svgInner: `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`,
  },
];

export const ALL_HABIT_ICONS: HabitIconDef[] = [
  ...PRIMARY_HABIT_ICONS,
  ...EXTRA_HABIT_ICONS,
];

const ICON_MAP = new Map<string, HabitIconDef>(
  ALL_HABIT_ICONS.map((ic) => [ic.key, ic])
);

// Grade 3x6 = 18 cores equilibradas para fundo escuro (zero #ffffff)
export const HABIT_COLORS: string[] = [
  "#d96b6b", // vermelho coral
  "#de8454", // laranja
  "#d99f4e", // âmbar
  "#d4b85a", // dourado
  "#9ec45a", // verde-lima
  "#62b882", // verde-esmeralda
  "#55b8a6", // turquesa
  "#58b2c9", // ciano
  "#68a4db", // azul-céu
  "#6b89d9", // azul
  "#7e7ad9", // índigo
  "#9b82db", // lavanda
  "#b580d6", // lilás
  "#cc78bc", // rosa-orquídea
  "#d67e9d", // rosa-suave
  "#db8c7d", // salmão
  "#7b93ad", // azul-ardósia
  "#e2dfd5", // cinza-areia / creme Daijiro Ink
];

export const HABIT_WEEKDAY_LABELS = [
  "SEG",
  "TER",
  "QUA",
  "QUI",
  "SEX",
  "SÁB",
  "DOM",
];

export function renderHabitIconSvg(key: string, size = 18): string {
  const def = ICON_MAP.get(key) ?? ICON_MAP.get("check")!;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${def.svgInner}</svg>`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(226, 223, 213, ${alpha})`;
}

/** Converte `Date.getDay()` (0=Dom..6=Sáb) para `0=Seg..6=Dom`. */
export function jsDateToHabitDow(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function getHabitGoal(habit: Habit): number {
  if (habit.measure_type === "boolean") return 1;
  return habit.target && habit.target > 0 ? habit.target : 1;
}

export function getHabitValue(habit: Habit, dateISO: string): number {
  return habit.logs[dateISO] ?? 0;
}

export function isHabitCompletedOn(habit: Habit, dateISO: string): boolean {
  return getHabitValue(habit, dateISO) >= getHabitGoal(habit) - 1e-9;
}

export function isHabitScheduledOn(habit: Habit, date: Date): boolean {
  return habit.days_of_week.includes(jsDateToHabitDow(date));
}

export function formatHabitNumber(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function formatHabitFrequencyLabel(habit: Habit): string {
  if (habit.frequency_mode === "daily" || habit.days_of_week.length === 7) {
    return "Todos os dias";
  }
  if (
    habit.frequency_mode === "weekdays" ||
    (habit.days_of_week.length === 5 &&
      habit.days_of_week.every((d, i) => d === i))
  ) {
    return "Seg a sex";
  }
  return habit.days_of_week
    .map((d) => HABIT_WEEKDAY_LABELS[d] ?? "")
    .filter(Boolean)
    .join(" · ");
}

export function computeHabitStreak(habit: Habit, now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayISO = formatDateISO(today);
  let streak = 0;
  let startOffset = 0;

  if (isHabitCompletedOn(habit, todayISO)) {
    streak = 1;
    startOffset = -1;
  } else {
    startOffset = -1;
  }

  for (let offset = startOffset; offset >= -3650; offset--) {
    const dt = addDays(today, offset);
    const iso = formatDateISO(dt);
    const completed = isHabitCompletedOn(habit, iso);
    const scheduled = isHabitScheduledOn(habit, dt);

    if (completed) {
      streak += 1;
    } else if (scheduled) {
      break;
    }
  }

  return streak;
}

export interface HabitDayCell {
  dateISO: string;
  dowLabel: string;
  scheduled: boolean;
  completed: boolean;
  isToday: boolean;
}

export function getLast7DaysCells(habit: Habit, now = new Date()): HabitDayCell[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cells: HabitDayCell[] = [];

  for (let offset = -6; offset <= 0; offset++) {
    const dt = addDays(today, offset);
    const iso = formatDateISO(dt);
    const dow = jsDateToHabitDow(dt);
    cells.push({
      dateISO: iso,
      dowLabel: HABIT_WEEKDAY_LABELS[dow],
      scheduled: habit.days_of_week.includes(dow),
      completed: isHabitCompletedOn(habit, iso),
      isToday: offset === 0,
    });
  }

  return cells;
}
