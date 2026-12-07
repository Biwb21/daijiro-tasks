import * as chrono from "chrono-node";
import type {
  ImportMode,
  ParsedLongText,
  ParsedTaskDraft,
  Priority,
  RecurrenceRule,
} from "./types";

export type HighlightKind = "date" | "recurrence" | "project" | "priority";

export interface HighlightSpan {
  start: number;
  end: number;
  kind: HighlightKind;
}

export interface ParsedQuickTask {
  title: string;
  due_date: string | null;
  due_date_label: string | null;
  due_time: string | null;
  project_name: string | null;
  priority: Priority;
  has_explicit_priority: boolean;
  recurrence: RecurrenceRule | null;
  highlights: HighlightSpan[];
}

const WEEKDAY_MAP: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  "segunda-feira": 1,
  terca: 2,
  "terça": 2,
  "terca-feira": 2,
  "terça-feira": 2,
  quarta: 3,
  "quarta-feira": 3,
  quinta: 4,
  "quinta-feira": 4,
  sexta: 5,
  "sexta-feira": 5,
  sabado: 6,
  "sábado": 6,
};

const WEEKDAY_TO_RULE: Record<number, RecurrenceRule> = {
  0: "weekly:sun",
  1: "weekly:mon",
  2: "weekly:tue",
  3: "weekly:wed",
  4: "weekly:thu",
  5: "weekly:fri",
  6: "weekly:sat",
};

const RULE_TO_WEEKDAY: Partial<Record<RecurrenceRule, number>> = {
  "weekly:sun": 0,
  "weekly:mon": 1,
  "weekly:tue": 2,
  "weekly:wed": 3,
  "weekly:thu": 4,
  "weekly:fri": 5,
  "weekly:sat": 6,
};

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  daily: "Todo dia",
  weekdays: "Dias úteis",
  weekly: "Toda semana",
  monthly: "Todo mês",
  "weekly:mon": "Toda segunda",
  "weekly:tue": "Toda terça",
  "weekly:wed": "Toda quarta",
  "weekly:thu": "Toda quinta",
  "weekly:fri": "Toda sexta",
  "weekly:sat": "Todo sábado",
  "weekly:sun": "Todo domingo",
};

const SHORT_WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const FULL_WEEKDAYS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];
const SHORT_MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];
const FULL_MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatRecurrenceLabel(
  rule: RecurrenceRule | string | null | undefined
): string | null {
  if (!rule) return null;
  return RECURRENCE_LABELS[rule as RecurrenceRule] ?? null;
}

export function formatDateISO(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseISODate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

export function getTodayISO(now = new Date()): string {
  return formatDateISO(now);
}

export function addDays(base: Date, days: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function diffDaysISO(isoA: string, isoB: string): number {
  const a = parseISODate(isoA);
  const b = parseISODate(isoB);
  if (!a || !b) return 0;
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

export function formatShortDDMM(iso: string): string {
  const dt = parseISODate(iso);
  if (!dt) return iso;
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}`;
}

export function formatHumanDate(iso: string, now = new Date()): string {
  const target = parseISODate(iso);
  if (!target) return iso;
  const todayIso = getTodayISO(now);
  const diff = diffDaysISO(iso, todayIso);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  if (diff === -1) return "Ontem";

  const day = target.getDate();
  const mon = SHORT_MONTHS[target.getMonth()];
  if (diff > 1 && diff <= 6) {
    return `${SHORT_WEEKDAYS[target.getDay()]}, ${day} ${mon}`;
  }
  if (target.getFullYear() !== now.getFullYear()) {
    return `${day} ${mon} ${target.getFullYear()}`;
  }
  return `${day} ${mon}`;
}

export function formatUpcomingGroupTitle(iso: string, now = new Date()): string {
  const target = parseISODate(iso);
  if (!target) return iso;
  const todayIso = getTodayISO(now);
  const diff = diffDaysISO(iso, todayIso);
  const day = target.getDate();
  const mon = SHORT_MONTHS[target.getMonth()];
  const wd = FULL_WEEKDAYS[target.getDay()];

  if (diff === 0) return `Hoje · ${wd}, ${day} ${mon}`;
  if (diff === 1) return `Amanhã · ${wd}, ${day} ${mon}`;
  return `${wd}, ${day} ${mon}`;
}

export function formatMonthHeading(year: number, monthIndex: number): string {
  return `${FULL_MONTHS[monthIndex]} ${year}`;
}

function nextWeekdayDate(
  refDay: Date,
  targetDow: number,
  includeToday: boolean
): Date {
  const currentDow = refDay.getDay();
  let delta = (targetDow - currentDow + 7) % 7;
  if (delta === 0 && !includeToday) {
    delta = 7;
  }
  return addDays(refDay, delta);
}

function resolveDayOfMonth(refDay: Date, day: number): Date | null {
  if (day < 1 || day > 31) return null;
  const year = refDay.getFullYear();
  const month = refDay.getMonth();
  const thisMonth = new Date(year, month, day);
  if (
    thisMonth.getMonth() === month &&
    thisMonth.getDate() === day &&
    thisMonth >= refDay
  ) {
    return thisMonth;
  }
  const nextMonth = new Date(year, month + 1, day);
  if (nextMonth.getDate() === day) {
    return nextMonth;
  }
  return null;
}

function capitalizeFirst(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ============================================================================
// Offset-mapped PT-BR Pre-normalizer
// ============================================================================

interface MappedText {
  text: string;
  origStarts: number[];
  origEnds: number[];
}

function createMappedText(input: string): MappedText {
  const origStarts = new Array<number>(input.length);
  const origEnds = new Array<number>(input.length);
  for (let i = 0; i < input.length; i++) {
    origStarts[i] = i;
    origEnds[i] = i + 1;
  }
  return { text: input, origStarts, origEnds };
}

function replaceMapped(
  mapped: MappedText,
  regex: RegExp,
  replacer: (match: RegExpExecArray) => string | null
): MappedText {
  const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
  const re = new RegExp(regex.source, flags);

  let outText = "";
  const outStarts: number[] = [];
  const outEnds: number[] = [];
  let cursor = 0;

  let m: RegExpExecArray | null;
  while ((m = re.exec(mapped.text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex += 1;
      continue;
    }
    const replacement = replacer(m);
    if (replacement === null) continue;

    // Copia trecho anterior intacto
    for (let i = cursor; i < m.index; i++) {
      outText += mapped.text[i];
      outStarts.push(mapped.origStarts[i]);
      outEnds.push(mapped.origEnds[i]);
    }

    // Mapeia todos os chars da substituição para o span original exato do match
    const spanOrigStart = mapped.origStarts[m.index];
    const spanOrigEnd = mapped.origEnds[m.index + m[0].length - 1];
    outText += replacement;
    for (let k = 0; k < replacement.length; k++) {
      outStarts.push(spanOrigStart);
      outEnds.push(spanOrigEnd);
    }

    cursor = m.index + m[0].length;
  }

  for (let i = cursor; i < mapped.text.length; i++) {
    outText += mapped.text[i];
    outStarts.push(mapped.origStarts[i]);
    outEnds.push(mapped.origEnds[i]);
  }

  return { text: outText, origStarts: outStarts, origEnds: outEnds };
}

function normalizePtBrForChrono(maskedInput: string): MappedText {
  let mapped = createMappedText(maskedInput);

  // 1. Acentos faltantes (mesmo comprimento, preservando capitalização aproximada)
  const accentPairs: [RegExp, string][] = [
    [/\bamanha\b/gi, "amanhã"],
    [/\bterca\b/gi, "terça"],
    [/\bsabado\b/gi, "sábado"],
    [/\bproximo\b/gi, "próximo"],
    [/\bproxima\b/gi, "próxima"],
    [/\bmes\b/gi, "mês"],
    [/\buteis\b/gi, "úteis"],
  ];

  for (const [re, rep] of accentPairs) {
    mapped = replaceMapped(mapped, re, () => rep);
  }

  // 2. "meio dia" / "meio-dia" -> "12:00"
  mapped = replaceMapped(mapped, /\bmeio[\s-]dia\b/gi, () => "12:00");

  // 3. Horários informais: "14h30" -> "14:30", "10h" -> "10:00", "as 10h" / "às 10h" -> "às 10:00"
  mapped = replaceMapped(
    mapped,
    /(?:^|(?<=[\s(,]))(?:(às|as)\s+)?([01]?\d|2[0-3])h([0-5]\d)?(?=$|[\s.,;!?)])/gi,
    (m) => {
      const prefix = m[1] ? "às " : "";
      const hh = pad2(Number(m[2]));
      const mm = pad2(Number(m[3] ?? "0"));
      return `${prefix}${hh}:${mm}`;
    }
  );

  // 4. "as 10" / "às 10" (sem "h" nem ":00", evitando confundir com "as 10/12" ou "as 10 dias")
  mapped = replaceMapped(
    mapped,
    /(?:^|(?<=[\s(,]))(?:às|as)\s+([01]?\d|2[0-3])(?=$|[\s.,;!?)])(?!\s*(?:\/|:|h|min|minutos?|dias?|semanas?|meses?|m[êe]s))/gi,
    (m) => `às ${pad2(Number(m[1]))}:00`
  );

  // 5. "as 09:30" -> "às 09:30"
  mapped = replaceMapped(
    mapped,
    /(?:^|(?<=[\s(,]))as\s+([01]?\d|2[0-3]:[0-5]\d)(?=$|[\s.,;!?)])/gi,
    (m) => `às ${m[1]}`
  );

  return mapped;
}

function maskRange(chars: string[], start: number, end: number): void {
  for (let i = start; i < end && i < chars.length; i++) {
    chars[i] = " ";
  }
}

function looksLikeExplicitTimeSlice(slice: string): boolean {
  const lower = slice.toLowerCase();
  return (
    lower.includes(":") ||
    /\d\s*h\b/.test(lower) ||
    /\b(?:às|as)\s+\d/.test(lower) ||
    lower.includes("meio") ||
    /\b(?:am|pm)\b/.test(lower)
  );
}

/**
 * Parser 100% local e instantâneo em PT-BR usando chrono-node + regex com mapa de índices.
 * Sempre retorna exatamente 1 tarefa (nunca quebra em " e ").
 */
export function parseQuickTask(
  input: string,
  refDate: Date = new Date()
): ParsedQuickTask {
  const refDay = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  );
  const chars = Array.from(input);
  const highlights: HighlightSpan[] = [];

  let priority: Priority = 4;
  let hasExplicitPriority = false;
  let projectName: string | null = null;
  let recurrence: RecurrenceRule | null = null;
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let periodDefaultTime: string | null = null;

  // 1. Prioridade: p1/p2/p3/p4 ou !1/!2/!3/!4
  {
    const masked = chars.join("");
    const re = /(?:^|(?<=[\s(,]))(?:p|!)([1-4])(?=$|[\s.,;!?)])/i;
    const m = re.exec(masked);
    if (m) {
      priority = Number(m[1]) as Priority;
      hasExplicitPriority = true;
      const start = m.index;
      const end = start + m[0].length;
      highlights.push({ start, end, kind: "priority" });
      maskRange(chars, start, end);
    }
  }

  // 2. Projeto: #nome
  {
    const masked = chars.join("");
    const re = /(?:^|(?<=[\s(,]))#([\p{L}\p{N}_-]+)(?=$|[\s.,;!?)])/u;
    const m = re.exec(masked);
    if (m) {
      projectName = m[1].replace(/[-_]+/g, " ").trim();
      const start = m.index;
      const end = start + m[0].length;
      highlights.push({ start, end, kind: "project" });
      maskRange(chars, start, end);
    }
  }

  // 3. Recorrência (antes de chrono.pt para evitar conflito com "dia" / "segunda")
  {
    const masked = chars.join("");
    const recurrencePatterns: {
      re: RegExp;
      resolve: (m: RegExpExecArray) => RecurrenceRule | null;
    }[] = [
      {
        re: /(?:^|(?<=[\s(,]))(?:todos\s+os\s+dias|todo\s+dia|diariamente)(?=$|[\s.,;!?)])/i,
        resolve: () => "daily",
      },
      {
        re: /(?:^|(?<=[\s(,]))(?:de\s+segunda\s+a\s+sexta|dias\s+[úu]teis)(?=$|[\s.,;!?)])/i,
        resolve: () => "weekdays",
      },
      {
        re: /(?:^|(?<=[\s(,]))(?:toda\s+semana|semanalmente)(?=$|[\s.,;!?)])/i,
        resolve: () => "weekly",
      },
      {
        re: /(?:^|(?<=[\s(,]))(?:todo\s+m[êe]s|mensalmente)(?=$|[\s.,;!?)])/i,
        resolve: () => "monthly",
      },
      {
        re: /(?:^|(?<=[\s(,]))tod[oa]\s+(segunda(?:-feira)?|ter[çc]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[áa]bado|domingo)(?=$|[\s.,;!?)])/i,
        resolve: (m) => {
          const dow = WEEKDAY_MAP[m[1].toLowerCase()];
          return dow !== undefined ? WEEKDAY_TO_RULE[dow] : null;
        },
      },
    ];

    for (const pat of recurrencePatterns) {
      const m = pat.re.exec(masked);
      if (m) {
        const rule = pat.resolve(m);
        if (rule) {
          recurrence = rule;
          const start = m.index;
          const end = start + m[0].length;
          highlights.push({ start, end, kind: "recurrence" });
          maskRange(chars, start, end);
          break;
        }
      }
    }
  }

  // 4. Expressões relativas PT-BR que chrono.pt não cobre bem sozinho
  {
    const masked = chars.join("");
    const customDatePatterns: {
      re: RegExp;
      resolve: (m: RegExpExecArray) => Date | null;
    }[] = [
      {
        re: /(?:^|(?<=[\s(,]))depois\s+de\s+amanh[ãa](?=$|[\s.,;!?)])/i,
        resolve: () => addDays(refDay, 2),
      },
      {
        re: /(?:^|(?<=[\s(,]))daqui\s+a\s+(\d{1,3})\s+dias?(?=$|[\s.,;!?)])/i,
        resolve: (m) => addDays(refDay, Number(m[1])),
      },
      {
        re: /(?:^|(?<=[\s(,]))pr[óo]xim[oa]\s+(segunda(?:-feira)?|ter[çc]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[áa]bado|domingo)(?=$|[\s.,;!?)])/i,
        resolve: (m) => {
          const dow = WEEKDAY_MAP[m[1].toLowerCase()];
          return dow !== undefined ? nextWeekdayDate(refDay, dow, false) : null;
        },
      },
      {
        re: /(?:^|(?<=[\s(,]))dia\s+(\d{1,2})(?=$|[\s.,;!?)])/i,
        resolve: (m) => resolveDayOfMonth(refDay, Number(m[1])),
      },
    ];

    for (const pat of customDatePatterns) {
      const m = pat.re.exec(masked);
      if (m) {
        const resolved = pat.resolve(m);
        if (resolved) {
          dueDate = formatDateISO(resolved);
          const start = m.index;
          const end = start + m[0].length;
          highlights.push({ start, end, kind: "date" });
          maskRange(chars, start, end);
          break;
        }
      }
    }
  }

  // 4.5. Turnos do dia em PT-BR (horário padrão caso não haja horário explícito)
  {
    const masked = chars.join("");
    const periodPatterns: { re: RegExp; defaultTime: string }[] = [
      {
        re: /(?:^|(?<=[\s(,]))(?:(?:pela|de|na)\s+)?manh[ãa](?=$|[\s.,;!?)])/i,
        defaultTime: "08:00",
      },
      {
        re: /(?:^|(?<=[\s(,]))(?:[àa]|de|pela|na)\s+tarde(?=$|[\s.,;!?)])/i,
        defaultTime: "14:00",
      },
      {
        re: /(?:^|(?<=[\s(,]))(?:[àa]|de|pela|na)\s+noite(?=$|[\s.,;!?)])/i,
        defaultTime: "19:00",
      },
      {
        re: /(?:^|(?<=[\s(,]))(?:de|na|pela)\s+madrugada(?=$|[\s.,;!?)])/i,
        defaultTime: "05:00",
      },
    ];

    for (const pat of periodPatterns) {
      const m = pat.re.exec(masked);
      if (m) {
        periodDefaultTime = pat.defaultTime;
        const start = m.index;
        const end = start + m[0].length;
        highlights.push({ start, end, kind: "date" });
        maskRange(chars, start, end);
        break;
      }
    }
  }

  // 5. chrono-node (chrono.pt.parse) sobre o texto normalizado com mapa de índices exato
  {
    const maskedStr = chars.join("");
    const mapped = normalizePtBrForChrono(maskedStr);
    const results = chrono.pt.parse(mapped.text, refDate, {
      forwardDate: true,
    });

    for (const res of results) {
      if (res.text.length === 0) continue;
      const normStart = res.index;
      const normEnd = res.index + res.text.length;
      if (normStart < 0 || normEnd > mapped.origEnds.length) continue;

      const origStart = mapped.origStarts[normStart];
      const origEnd = mapped.origEnds[normEnd - 1];
      const origSlice = input.slice(origStart, origEnd);

      const hasCertainDate =
        res.start.isCertain("day") ||
        res.start.isCertain("month") ||
        res.start.isCertain("weekday");

      const rawCertainTime = res.start.isCertain("hour");
      const hasCertainTime =
        rawCertainTime &&
        (hasCertainDate || looksLikeExplicitTimeSlice(origSlice));

      let used = false;

      if (hasCertainDate && !dueDate) {
        dueDate = formatDateISO(res.start.date());
        used = true;
      }

      if (hasCertainTime && !dueTime) {
        const h = res.start.get("hour");
        const min = res.start.get("minute") ?? 0;
        if (h !== null && h >= 0 && h <= 23 && min >= 0 && min <= 59) {
          dueTime = `${pad2(h)}:${pad2(min)}`;
          used = true;
        }
      }

      if (used) {
        // Expande 1 token à esquerda se houver preposição "às "/"as " colada ao horário
        let finalStart = origStart;
        if (hasCertainTime && !hasCertainDate) {
          const before = input.slice(0, origStart);
          const prepMatch = /(?:^|[\s(,])(às|as)\s+$/i.exec(before);
          if (prepMatch) {
            finalStart =
              origStart - prepMatch[1].length - (before.length - (prepMatch.index + prepMatch[0].length - prepMatch[1].length - 1) - 1);
            // Cálculo exato do início de "às"/"as"
            const prepStart = before.toLowerCase().lastIndexOf(prepMatch[1].toLowerCase());
            if (prepStart >= 0) {
              finalStart = prepStart;
            }
          }
        }
        highlights.push({ start: finalStart, end: origEnd, kind: "date" });
        maskRange(chars, finalStart, origEnd);
      }
    }
  }

  // 5.5. Aplica o horário padrão do turno se nenhum horário explícito foi informado
  if (!dueTime && periodDefaultTime) {
    dueTime = periodDefaultTime;
  }

  // 6. Se houver recorrência semanal específica (ex: "toda segunda") sem data explícita,
  // define due_date automaticamente para a próxima ocorrência desse dia.
  if (recurrence && !dueDate) {
    const targetDow = RULE_TO_WEEKDAY[recurrence];
    if (targetDow !== undefined) {
      dueDate = formatDateISO(nextWeekdayDate(refDay, targetDow, true));
    } else if (recurrence === "weekdays") {
      const dow = refDay.getDay();
      if (dow === 6) {
        dueDate = formatDateISO(addDays(refDay, 2));
      } else if (dow === 0) {
        dueDate = formatDateISO(addDays(refDay, 1));
      } else {
        dueDate = formatDateISO(refDay);
      }
    } else {
      dueDate = formatDateISO(refDay);
    }
  }

  // 7. Ordena e mescla spans sem sobreposição
  const mergedHighlights = mergeHighlights(highlights);

  // 8. Reconstrói o título limpo removendo os spans detectados e preposições órfãs nas pontas
  let cleanTitle = "";
  let pos = 0;
  for (const span of mergedHighlights) {
    if (span.start > pos) {
      cleanTitle += input.slice(pos, span.start);
    }
    cleanTitle += " ";
    pos = Math.max(pos, span.end);
  }
  if (pos < input.length) {
    cleanTitle += input.slice(pos);
  }

  cleanTitle = cleanEdgeConnectors(cleanTitle);

  return {
    title: capitalizeFirst(cleanTitle),
    due_date: dueDate,
    due_date_label: dueDate ? formatHumanDate(dueDate, refDate) : null,
    due_time: dueTime,
    project_name: projectName,
    priority,
    has_explicit_priority: hasExplicitPriority,
    recurrence,
    highlights: mergedHighlights,
  };
}

function mergeHighlights(spans: HighlightSpan[]): HighlightSpan[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: HighlightSpan[] = [];
  for (const s of sorted) {
    if (s.end <= s.start) continue;
    const prev = out[out.length - 1];
    if (prev && s.start < prev.end) {
      // Ignora sobreposição mantendo o primeiro span mais específico
      continue;
    }
    out.push(s);
  }
  return out;
}

function cleanEdgeConnectors(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();

  // Remove pontuação e preposições órfãs apenas nas pontas (repete até estabilizar)
  let prev = "";
  while (s !== prev) {
    prev = s;
    s = s
      .replace(/^[-–—,:;|•*]+\s*/, "")
      .replace(/\s*[-–—,:;|]+$/, "")
      .replace(/^(?:às|as|para|no|na|em)\s+(?=\S)/i, "")
      .replace(/\s+(?:às|as|para|no|na|em)$/i, "")
      .trim();
  }

  return s;
}

// ============================================================================
// Pipeline Determinístico em Lote (Motor Local no Modal de Importação)
// ============================================================================

function stripListPrefix(line: string): string {
  return line
    .trim()
    .replace(/^(?:[-*•◦▪—–]\s*\[[ xX]\]\s*|\[[ xX]\]\s*|[-*•◦▪—–]\s+|\d{1,3}[.)]\s+|\d{1,3}\s+-\s+)/, "")
    .trim();
}

function looksLikeListItem(line: string): boolean {
  const t = line.trim();
  return /^(?:[-*•◦▪—–]\s|\[[ xX]\]\s|\d{1,3}[.)]\s|\d{1,3}\s+-\s)/.test(t);
}

function parseBlockHeader(
  line: string,
  refDay: Date,
  startDay: Date
): { dateISO: string | null; inlineRest: string | null; isHeader: boolean } {
  const trimmed = line.trim();
  if (!trimmed || looksLikeListItem(trimmed)) {
    return { dateISO: null, inlineRest: null, isHeader: false };
  }

  // Markdown heading ## / ###
  let candidate = trimmed;
  let forcedHeading = false;
  if (/^#{2,6}\s+/.test(candidate)) {
    candidate = candidate.replace(/^#{2,6}\s+/, "").trim();
    forcedHeading = true;
  } else if (/^\*\*[^*]+\*\*$/.test(candidate)) {
    candidate = candidate.slice(2, -2).trim();
    forcedHeading = true;
  }

  // Separa possível conteúdo inline após ":" (ex: "Dia 1: estudar; revisar" ou "Dia 2 — Revisão:")
  let labelPart = candidate;
  let inlineRest: string | null = null;
  const colonIdx = candidate.indexOf(":");
  if (colonIdx > 0) {
    const left = candidate.slice(0, colonIdx).trim();
    const right = candidate.slice(colonIdx + 1).trim();
    const leftHead = left.split(/[—–-]/)[0].trim();
    if (isTemporalLabel(leftHead)) {
      labelPart = left;
      inlineRest = right.length > 0 ? right : null;
    } else if (
      right.length === 0 &&
      left.length <= 45 &&
      !/\d{1,2}[:h]\d{0,2}/.test(left)
    ) {
      // Cabeçalho temático simples terminando com ":" (ex: "Manhã:", "Prioridades:")
      return { dateISO: null, inlineRest: null, isHeader: true };
    }
  }

  const headPart = labelPart.split(/[—–-]/)[0].trim();
  const resolved = resolveTemporalHeaderDate(headPart, refDay, startDay);
  if (resolved) {
    // Evita confundir "Hoje almoçar às 10h" com cabeçalho (só é cabeçalho se for puro ou tiver ":" / "—" / "##")
    const isPureOrDelimited =
      forcedHeading ||
      colonIdx > 0 ||
      /[—–-]/.test(labelPart) ||
      isTemporalLabel(candidate);
    if (isPureOrDelimited) {
      return {
        dateISO: formatDateISO(resolved),
        inlineRest,
        isHeader: true,
      };
    }
  }

  if (forcedHeading) {
    return { dateISO: null, inlineRest: null, isHeader: true };
  }

  return { dateISO: null, inlineRest: null, isHeader: false };
}

function isTemporalLabel(s: string): boolean {
  const lower = s.trim().toLowerCase();
  if (/^(?:dia|day|semana|week|m[êe]s|month)\s+\d{1,2}$/.test(lower)) {
    return true;
  }
  if (
    /^(?:hoje|amanh[ãa]|depois de amanh[ãa]|segunda(?:-feira)?|ter[çc]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[áa]bado|domingo)$/.test(
      lower
    )
  ) {
    return true;
  }
  if (/^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$/.test(lower)) {
    return true;
  }
  return false;
}

function resolveTemporalHeaderDate(
  label: string,
  refDay: Date,
  startDay: Date
): Date | null {
  const lower = label.trim().toLowerCase();
  if (lower === "hoje" || lower === "today") return refDay;
  if (lower === "amanhã" || lower === "amanha" || lower === "tomorrow") {
    return addDays(refDay, 1);
  }
  if (lower === "depois de amanhã" || lower === "depois de amanha") {
    return addDays(refDay, 2);
  }

  const unitMatch = /^(dia|day|semana|week|m[êe]s|month)\s+(\d{1,2})$/i.exec(
    lower
  );
  if (unitMatch) {
    const unit = unitMatch[1].toLowerCase();
    const num = Number(unitMatch[2]);
    if (num >= 1) {
      if (unit === "dia" || unit === "day") return addDays(startDay, num - 1);
      if (unit === "semana" || unit === "week") {
        return addDays(startDay, (num - 1) * 7);
      }
      return addDays(startDay, (num - 1) * 30);
    }
  }

  const dow = WEEKDAY_MAP[lower];
  if (dow !== undefined) {
    return nextWeekdayDate(startDay, dow, true);
  }

  const ddmm = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(lower);
  if (ddmm) {
    const d = Number(ddmm[1]);
    const mo = Number(ddmm[2]);
    let y = refDay.getFullYear();
    if (ddmm[3]) {
      const py = Number(ddmm[3]);
      y = py < 100 ? 2000 + py : py;
    }
    const dt = new Date(y, mo - 1, d);
    if (dt.getMonth() === mo - 1 && dt.getDate() === d) return dt;
  }

  return null;
}

/**
 * Pipeline determinístico em 3 etapas para o Motor Local no Modal de Importação:
 * 1. Quebra por `\n` e `;` (nunca em " e "), reconhece cabeçalhos temporais como contexto herdado.
 * 2. Passa cada item por `parseQuickTask(...)`, herdando a data do cabeçalho quando ausente.
 * 3. Retorna `ParsedLongText` pronto para a Prévia editável (Passo 2).
 */
export function parseLocalBatchText(
  text: string,
  startDateISO: string,
  mode: ImportMode,
  allowSuggestedProject: boolean,
  refDate: Date = new Date()
): ParsedLongText {
  const refDay = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  );
  const startDay = parseISODate(startDateISO) ?? refDay;
  const rawLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);

  let projetoSugerido: string | null = null;
  let inheritedDate: string | null = null;
  const tarefas: ParsedTaskDraft[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    const indent = rawLine.length - rawLine.trimStart().length;
    const trimmed = rawLine.trim();

    // H1 no topo do texto sugere projeto
    if (
      i === 0 &&
      rawLines.length > 1 &&
      trimmed.startsWith("# ") &&
      !trimmed.startsWith("##")
    ) {
      const candidate = trimmed.replace(/^#\s+/, "").trim();
      if (candidate && allowSuggestedProject) {
        projetoSugerido = candidate;
      }
      continue;
    }

    // Subtarefa indentada vinculada à tarefa anterior
    if (indent >= 2 && looksLikeListItem(trimmed) && tarefas.length > 0) {
      const sub = stripListPrefix(trimmed);
      if (sub) {
        tarefas[tarefas.length - 1].subtarefas.push(capitalizeFirst(sub));
        continue;
      }
    }

    // Cabeçalho temporal de bloco (ex: "Dia 1:", "Dia 2 — Revisão", "Quarta:")
    const header = parseBlockHeader(trimmed, refDay, startDay);
    if (header.isHeader) {
      if (header.dateISO) {
        inheritedDate = header.dateISO;
      }
      if (header.inlineRest) {
        const inlineParts = header.inlineRest
          .split(";")
          .map((p) => p.trim())
          .filter(Boolean);
        for (const part of inlineParts) {
          pushParsedLine(part, inheritedDate, refDate, tarefas);
        }
      }
      continue;
    }

    // Quebra por ";" (NUNCA por " e ")
    const cleaned = stripListPrefix(trimmed);
    const segments = cleaned.includes(";")
      ? cleaned
          .split(";")
          .map((p) => p.trim())
          .filter(Boolean)
      : [cleaned];

    for (const seg of segments) {
      pushParsedLine(seg, inheritedDate, refDate, tarefas);
    }
  }

  // Modo Distribuir: espalha tarefas sem data a partir da data de início
  if (mode === "distribuir") {
    const undatedIndices: number[] = [];
    for (let i = 0; i < tarefas.length; i++) {
      if (!tarefas[i].data) undatedIndices.push(i);
    }
    if (undatedIndices.length > 0) {
      const perDay = undatedIndices.length <= 4 ? 1 : 3;
      for (let pos = 0; pos < undatedIndices.length; pos++) {
        const idx = undatedIndices[pos];
        const offsetDays = Math.floor(pos / perDay);
        tarefas[idx].data = formatDateISO(addDays(startDay, offsetDays));
      }
    }
  }

  return {
    projeto_sugerido: allowSuggestedProject ? projetoSugerido : null,
    tarefas,
  };
}

// ============================================================================
// Separação inteligente de ações compostas (Motor Local no Modal de Texto Longo)
// ============================================================================

const NOUN_INFINITIVE_STOPLIST = new Set([
  "açúcar",
  "acucar",
  "colher",
  "talher",
  "mulher",
  "lugar",
  "mar",
  "ar",
  "bar",
  "par",
  "lar",
  "calor",
  "amor",
  "dor",
  "cor",
  "flor",
  "computador",
  "celular",
  "monitor",
  "professor",
  "ventilador",
  "elevador",
  "refrigerador",
  "caderno",
  "motor",
  "setor",
  "valor",
  "favor",
  "doutor",
  "autor",
  "leitor",
  "servidor",
  "provedor",
  "carregador",
  "adaptador",
  "por",
  "corredor",
  "vendedor",
  "diretor",
  "escritor",
  "ator",
  "fator",
  "trator",
  "sensor",
  "roteador",
  "processador",
  "controlador",
  "navegador",
  "editor",
  "jogador",
  "treinador",
  "organizador",
  "despertador",
  "contador",
  "conector",
  "protetor",
  "interruptor",
  "conversor",
  "interior",
  "exterior",
  "superior",
  "inferior",
  "melhor",
  "pior",
  "maior",
  "menor",
  "senhor",
  "humor",
  "sabor",
  "odor",
  "suor",
  "solar",
  "lunar",
  "militar",
  "familiar",
  "particular",
  "regular",
  "popular",
  "escolar",
  "pilar",
  "altar",
  "radar",
  "bazar",
  "hambúrguer",
  "hamburguer",
  "prazer",
  "lazer",
  "pôster",
  "poster",
  "suéter",
  "sueter",
  "líder",
  "lider",
]);

const LEADING_FILLER_PHRASES = [
  "tenho que",
  "preciso de",
  "preciso",
  "vou",
  "ir",
  "depois",
  "também",
  "tambem",
  "ainda",
  "então",
  "entao",
  "logo",
  "sempre",
];

const OBLIQUE_PRONOUNS = new Set(["me", "te", "se", "nos", "lhe", "lhes"]);

/**
 * Verifica se um segmento em PT-BR inicia com um verbo de ação no infinitivo
 * (ignorando conectivos/advérbios opcionais e pronomes oblíquos como "me alongar").
 */
export function startsWithActionVerb(segment: string): boolean {
  let working = segment
    .trim()
    .replace(/^[-–—,:;|•*]+\s*/, "")
    .toLowerCase();

  if (!working) return false;

  // Remove conectivos/advérbios/auxiliares iniciais (até estabilizar)
  let changed = true;
  while (changed) {
    changed = false;
    for (const phrase of LEADING_FILLER_PHRASES) {
      if (working.startsWith(`${phrase} `)) {
        working = working.slice(phrase.length).trimStart();
        changed = true;
        break;
      }
    }
    const firstSpace = working.indexOf(" ");
    if (firstSpace > 0) {
      const firstWord = working.slice(0, firstSpace);
      if (OBLIQUE_PRONOUNS.has(firstWord)) {
        working = working.slice(firstSpace + 1).trimStart();
        changed = true;
      }
    }
  }

  // Extrai a primeira palavra principal
  const wordMatch = /^([\p{L}]+)/u.exec(working);
  if (!wordMatch) return false;
  const word = wordMatch[1].toLowerCase();

  if (NOUN_INFINITIVE_STOPLIST.has(word)) {
    return false;
  }

  // Infinitivos em PT-BR: terminados em ar, er, ir, pôr / *por (ex: compor, repor)
  if (word === "pôr" || (word.length >= 4 && word.endsWith("por"))) {
    return true;
  }
  if (word.length >= 3 && /(?:ar|er|ir)$/.test(word)) {
    return true;
  }

  return false;
}

function startsWithTemporalExpression(segment: string, refDate: Date): boolean {
  const trimmed = segment.trim();
  if (!trimmed) return false;
  const parsed = parseQuickTask(trimmed, refDate);
  if (parsed.highlights.length === 0) return false;
  const first = parsed.highlights[0];
  return (
    first.start === 0 && (first.kind === "date" || first.kind === "recurrence")
  );
}

function hasAnyTemporalExpression(segment: string, refDate: Date): boolean {
  const parsed = parseQuickTask(segment, refDate);
  return Boolean(parsed.due_date || parsed.due_time || parsed.recurrence);
}

/**
 * Divide uma frase composta por `,`, ` e depois `, ` depois ` e ` e ` apenas quando
 * os segmentos representam ações distintas — sem estragar listas de substantivos
 * como "comprar pão e leite" ou "revisar física e matemática".
 */
export function splitCompoundActions(
  text: string,
  refDate: Date = new Date()
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Encontra candidatos de separadores na frase: ",", " e depois ", " depois " (não "depois de"), " e "
  const sepRegex =
    /,\s*(?:e\s+depois\s+|depois\s+(?!de\b)|e\s+)?|\s+e\s+depois\s+|\s+depois\s+(?!de\b)|\s+e\s+/gi;

  interface SepMatch {
    start: number;
    end: number;
    isComma: boolean;
  }

  const seps: SepMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = sepRegex.exec(trimmed)) !== null) {
    seps.push({
      start: m.index,
      end: m.index + m[0].length,
      isComma: m[0].trimStart().startsWith(","),
    });
  }

  if (seps.length === 0) {
    return [trimmed];
  }

  // Decide quais separadores são fronteiras reais entre ações
  const cutPoints: SepMatch[] = [];
  let chunkStart = 0;

  for (let i = 0; i < seps.length; i++) {
    const sep = seps[i];
    const nextEnd = i + 1 < seps.length ? seps[i + 1].start : trimmed.length;
    const leftChunk = trimmed.slice(chunkStart, sep.start).trim();
    const rightChunk = trimmed.slice(sep.end, nextEnd).trim();
    const rightTail = trimmed.slice(sep.end).trim();

    if (!leftChunk || !rightChunk) continue;

    const rightIsAction = startsWithActionVerb(rightChunk);
    const rightStartsTemporal = startsWithTemporalExpression(rightTail, refDate);
    const leftIsAction = startsWithActionVerb(leftChunk);
    const bothHaveOwnTime =
      hasAnyTemporalExpression(leftChunk, refDate) &&
      hasAnyTemporalExpression(rightChunk, refDate) &&
      !rightChunk.toLowerCase().startsWith("de ");

    let shouldSplit = false;
    if (rightIsAction || rightStartsTemporal) {
      // Quebra quando o lado direito inicia uma nova ação ou novo bloco temporal
      shouldSplit = leftIsAction || sep.isComma || hasAnyTemporalExpression(leftChunk, refDate) || bothHaveOwnTime;
    } else if (sep.isComma && bothHaveOwnTime) {
      shouldSplit = true;
    } else if (bothHaveOwnTime && !sep.isComma) {
      // Ex: "academia 08h e dentista 14h" (ambos com horário/data próprios)
      shouldSplit = true;
    }

    if (shouldSplit) {
      cutPoints.push(sep);
      chunkStart = sep.end;
    }
  }

  if (cutPoints.length === 0) {
    return [trimmed];
  }

  const result: string[] = [];
  let cursor = 0;
  for (const cut of cutPoints) {
    const part = trimmed.slice(cursor, cut.start).trim();
    if (part) result.push(part);
    cursor = cut.end;
  }
  const tail = trimmed.slice(cursor).trim();
  if (tail) result.push(tail);

  return result.length > 0 ? result : [trimmed];
}

interface SharedLineContext {
  due_date: string | null;
  due_time: string | null;
  project_name: string | null;
  priority: Priority;
  has_explicit_priority: boolean;
  recurrence: RecurrenceRule | null;
  body: string;
}

/**
 * Passo A: Extrai contexto compartilhado no prefixo (ex: "amanhã pela manhã ...")
 * e metadados no sufixo global (ex: "... #ifam p1") antes de quebrar ações compostas.
 */
function extractSharedLineContext(
  line: string,
  refDate: Date
): SharedLineContext {
  const ctx: SharedLineContext = {
    due_date: null,
    due_time: null,
    project_name: null,
    priority: 4,
    has_explicit_priority: false,
    recurrence: null,
    body: line.trim(),
  };

  // 1. Extrai prefixo contíguo de tokens no início da linha (ex: "amanhã pela manhã ", "hoje à noite ")
  const initialParsed = parseQuickTask(ctx.body, refDate);
  let leadEnd = 0;
  for (const span of initialParsed.highlights) {
    const gap = ctx.body.slice(leadEnd, span.start);
    if (/^[\s,:-]*$/.test(gap)) {
      leadEnd = span.end;
    } else {
      break;
    }
  }

  if (leadEnd > 0 && leadEnd < ctx.body.length) {
    const prefixSlice = ctx.body.slice(0, leadEnd).trim();
    const afterPrefix = ctx.body
      .slice(leadEnd)
      .replace(/^[\s,:-]+/, "")
      .trim();
    if (afterPrefix.length > 0) {
      const prefixParsed = parseQuickTask(prefixSlice, refDate);
      ctx.due_date = prefixParsed.due_date;
      ctx.due_time = prefixParsed.due_time;
      ctx.project_name = prefixParsed.project_name;
      ctx.recurrence = prefixParsed.recurrence;
      if (prefixParsed.has_explicit_priority) {
        ctx.priority = prefixParsed.priority;
        ctx.has_explicit_priority = true;
      }
      ctx.body = afterPrefix;
    }
  }

  // 2. Extrai sufixo contíguo de metadados globais no fim da linha (#projeto, p1/!1, recorrência)
  const afterParsed = parseQuickTask(ctx.body, refDate);
  let tailStart = ctx.body.length;
  for (let i = afterParsed.highlights.length - 1; i >= 0; i--) {
    const span = afterParsed.highlights[i];
    if (
      span.kind !== "project" &&
      span.kind !== "priority" &&
      span.kind !== "recurrence"
    ) {
      break;
    }
    const gap = ctx.body.slice(span.end, tailStart);
    if (/^[\s,.;:-]*$/.test(gap)) {
      tailStart = span.start;
    } else {
      break;
    }
  }

  if (tailStart < ctx.body.length && tailStart > 0) {
    const suffixSlice = ctx.body.slice(tailStart).trim();
    const beforeSuffix = ctx.body.slice(0, tailStart).trim();
    if (beforeSuffix.length > 0) {
      const suffixParsed = parseQuickTask(suffixSlice, refDate);
      if (suffixParsed.project_name && !ctx.project_name) {
        ctx.project_name = suffixParsed.project_name;
      }
      if (suffixParsed.recurrence && !ctx.recurrence) {
        ctx.recurrence = suffixParsed.recurrence;
        if (!ctx.due_date && suffixParsed.due_date) {
          ctx.due_date = suffixParsed.due_date;
        }
      }
      if (suffixParsed.has_explicit_priority && !ctx.has_explicit_priority) {
        ctx.priority = suffixParsed.priority;
        ctx.has_explicit_priority = true;
      }
      ctx.body = beforeSuffix;
    }
  }

  return ctx;
}

function pushParsedLine(
  segment: string,
  inheritedDate: string | null,
  refDate: Date,
  out: ParsedTaskDraft[]
): void {
  const cleaned = stripListPrefix(segment);
  if (!cleaned) return;

  // Passo A: extrai contexto compartilhado (prefixo temporal + sufixo #projeto/prioridade)
  const shared = extractSharedLineContext(cleaned, refDate);
  // Passo B: tenta dividir ações compostas por "," / " e " / " depois "
  const actions = splitCompoundActions(shared.body, refDate);

  if (actions.length <= 1) {
    // Frase simples (1 tarefa): interpreta o texto original intacto
    const parsed = parseQuickTask(cleaned, refDate);
    const title = parsed.title || capitalizeFirst(cleaned);
    out.push({
      titulo: title,
      data: parsed.due_date ?? inheritedDate,
      horario: parsed.due_time,
      prioridade: parsed.priority,
      recorrencia: parsed.recurrence,
      projeto: parsed.project_name,
      subtarefas: [],
    });
    return;
  }

  // Múltiplas ações detectadas na mesma frase
  const parsedActions = actions.map((act) => ({
    raw: act,
    parsed: parseQuickTask(act, refDate),
  }));

  // Se não havia prefixo temporal e só a última ação trouxe data/horário numa lista com vírgula
  // (ex: "meditar, ler e me alongar amanhã pela manhã"), compartilha com as ações anteriores sem data.
  let trailingDate: string | null = null;
  let trailingTime: string | null = null;
  if (!shared.due_date && !shared.due_time && shared.body.includes(",")) {
    const earlierHasTemporal = parsedActions
      .slice(0, -1)
      .some((item) => item.parsed.due_date || item.parsed.due_time);
    const last = parsedActions[parsedActions.length - 1].parsed;
    if (!earlierHasTemporal && (last.due_date || last.due_time)) {
      trailingDate = last.due_date;
      trailingTime = last.due_time;
    }
  }

  for (const { raw, parsed } of parsedActions) {
    const title = parsed.title || capitalizeFirst(raw);
    out.push({
      titulo: title,
      data: parsed.due_date ?? shared.due_date ?? trailingDate ?? inheritedDate,
      horario: parsed.due_time ?? shared.due_time ?? trailingTime,
      prioridade: parsed.has_explicit_priority
        ? parsed.priority
        : shared.priority,
      recorrencia: parsed.recurrence ?? shared.recurrence,
      projeto: parsed.project_name ?? shared.project_name,
      subtarefas: [],
    });
  }
}
