import type { Habit, Task, TaskStatus } from "./types.ts";

export type TimelineBlock =
  | { kind: "task"; key: string; task: Task }
  | { kind: "habit"; key: string; habit: Habit };

export interface MoveBlockResult {
  allowed: boolean;
  blockedBy?: TimelineBlock;
  reason?: string;
}

export function makeTimelineKey(kind: "task" | "habit", id: string): string {
  return `${kind}:${id}`;
}

export function makeTaskBlock(task: Task): TimelineBlock {
  return {
    kind: "task",
    key: makeTimelineKey("task", task.id),
    task,
  };
}

export function makeHabitBlock(habit: Habit): TimelineBlock {
  return {
    kind: "habit",
    key: makeTimelineKey("habit", habit.id),
    habit,
  };
}

function normalizeHHMM(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const h = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getBlockTime(item: TimelineBlock): string | null {
  if (item.kind === "task") {
    return normalizeHHMM(item.task.due_time);
  }
  return normalizeHHMM(item.habit.reminder_time);
}

export function isChronologicallyValid(items: TimelineBlock[]): boolean {
  let lastTime: string | null = null;
  for (const item of items) {
    const t = getBlockTime(item);
    if (t === null) continue;
    if (lastTime !== null && t < lastTime) {
      return false;
    }
    lastTime = t;
  }
  return true;
}

export function canMoveBlock(
  items: TimelineBlock[],
  fromIndex: number,
  toIndex: number
): MoveBlockResult {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length
  ) {
    return { allowed: false, reason: "Posição fora dos limites da lista." };
  }
  if (fromIndex === toIndex) {
    return { allowed: true };
  }

  const simulated = [...items];
  const [moved] = simulated.splice(fromIndex, 1);
  simulated.splice(toIndex, 0, moved);

  if (isChronologicallyValid(simulated)) {
    return { allowed: true };
  }

  const movedTime = getBlockTime(moved);
  if (movedTime !== null) {
    if (toIndex < fromIndex) {
      // Movido para cima: conflita com blocos posteriores que possuem horário menor
      for (let i = toIndex + 1; i < simulated.length; i++) {
        const anchor = simulated[i];
        const anchorTime = getBlockTime(anchor);
        if (anchorTime !== null && anchorTime < movedTime) {
          return {
            allowed: false,
            blockedBy: anchor,
            reason: `${movedTime} não pode ficar antes de ${anchorTime}.`,
          };
        }
      }
    } else {
      // Movido para baixo: conflita com blocos anteriores que possuem horário maior
      for (let i = toIndex - 1; i >= 0; i--) {
        const anchor = simulated[i];
        const anchorTime = getBlockTime(anchor);
        if (anchorTime !== null && anchorTime > movedTime) {
          return {
            allowed: false,
            blockedBy: anchor,
            reason: `${movedTime} não pode ficar depois de ${anchorTime}.`,
          };
        }
      }
    }
  }

  // Fallback defensivo caso a lista original já estivesse inconsistente
  let lastTime: string | null = null;
  let lastAnchor: TimelineBlock | undefined;
  for (const item of simulated) {
    const t = getBlockTime(item);
    if (t === null) continue;
    if (lastTime !== null && t < lastTime) {
      return {
        allowed: false,
        blockedBy: lastAnchor ?? item,
        reason: "Ordem cronológica inválida para este horário.",
      };
    }
    lastTime = t;
    lastAnchor = item;
  }

  return { allowed: false, reason: "Ordem cronológica inválida." };
}

function getBlockSortOrder(item: TimelineBlock): number {
  const raw =
    item.kind === "task"
      ? (item.task.sort_order ?? 0)
      : (item.habit.sort_order ?? 0);
  return raw > 0 ? raw : Number.MAX_SAFE_INTEGER;
}

function getBlockCreatedAt(item: TimelineBlock): string {
  return item.kind === "task" ? item.task.created_at : item.habit.created_at;
}

function compareNewBlocks(a: TimelineBlock, b: TimelineBlock): number {
  const ta = getBlockTime(a);
  const tb = getBlockTime(b);

  // Itens com horário vêm antes dos sem horário e em ordem cronológica
  if (ta !== null && tb === null) return -1;
  if (ta === null && tb !== null) return 1;
  if (ta !== null && tb !== null && ta !== tb) {
    return ta.localeCompare(tb);
  }

  const oa = getBlockSortOrder(a);
  const ob = getBlockSortOrder(b);
  if (oa !== ob) return oa - ob;

  // Hábitos sem horário podem ficar agrupados discretamente antes ou com tarefas; prioridade nas tarefas
  if (a.kind === "task" && b.kind === "task" && a.task.priority !== b.task.priority) {
    return a.task.priority - b.task.priority;
  }
  if (a.kind !== b.kind) {
    return a.kind === "task" ? -1 : 1;
  }

  return getBlockCreatedAt(a).localeCompare(getBlockCreatedAt(b));
}

export function normalizeDailyOrder(
  items: TimelineBlock[],
  savedKeys?: string[]
): TimelineBlock[] {
  if (items.length === 0) return [];

  const byKey = new Map<string, TimelineBlock>();
  for (const item of items) {
    if (!byKey.has(item.key)) {
      byKey.set(item.key, item);
    }
  }

  const usedKeys = new Set<string>();
  const savedItems: TimelineBlock[] = [];

  for (const rawKey of savedKeys ?? []) {
    const found = byKey.get(rawKey);
    if (found && !usedKeys.has(rawKey)) {
      usedKeys.add(rawKey);
      savedItems.push(found);
    }
  }

  // Se alguma edição de horário tornou a ordem salva inválida, reordena apenas os slots com horário
  if (!isChronologicallyValid(savedItems)) {
    const timedSlots: number[] = [];
    const timedBlocks: TimelineBlock[] = [];
    savedItems.forEach((item, idx) => {
      if (getBlockTime(item) !== null) {
        timedSlots.push(idx);
        timedBlocks.push(item);
      }
    });
    timedBlocks.sort((a, b) => {
      const ta = getBlockTime(a)!;
      const tb = getBlockTime(b)!;
      return ta.localeCompare(tb);
    });
    timedSlots.forEach((slotIdx, i) => {
      savedItems[slotIdx] = timedBlocks[i];
    });
  }

  const newItems = Array.from(byKey.values())
    .filter((item) => !usedKeys.has(item.key))
    .sort(compareNewBlocks);

  const result = [...savedItems];

  for (const item of newItems) {
    const t = getBlockTime(item);
    if (t === null) {
      result.push(item);
      continue;
    }

    let lastLeqIdx = -1;
    let firstGtIdx = -1;
    for (let i = 0; i < result.length; i++) {
      const existingTime = getBlockTime(result[i]);
      if (existingTime === null) continue;
      if (existingTime <= t) {
        lastLeqIdx = i;
      } else if (firstGtIdx === -1) {
        firstGtIdx = i;
      }
    }

    if (lastLeqIdx !== -1) {
      result.splice(lastLeqIdx + 1, 0, item);
    } else if (firstGtIdx !== -1) {
      result.splice(firstGtIdx, 0, item);
    } else {
      result.push(item);
    }
  }

  return result;
}

export function getTaskStatus(task: Pick<Task, "completed" | "status">): TaskStatus {
  if (task.completed) return "done";
  return task.status === "doing" ? "doing" : "todo";
}

export function sortTasksForList(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const oa = a.sort_order && a.sort_order > 0 ? a.sort_order : Number.MAX_SAFE_INTEGER;
    const ob = b.sort_order && b.sort_order > 0 ? b.sort_order : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;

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

export function sortHabitsByOrder(habits: Habit[]): Habit[] {
  return [...habits].sort((a, b) => {
    const oa = a.sort_order && a.sort_order > 0 ? a.sort_order : Number.MAX_SAFE_INTEGER;
    const ob = b.sort_order && b.sort_order > 0 ? b.sort_order : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return a.created_at.localeCompare(b.created_at);
  });
}
