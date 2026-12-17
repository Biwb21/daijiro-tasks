import type { InkSyncTask } from "./types.ts";

export function filterPendingInkTasks(
  items: InkSyncTask[],
  alreadyProcessed: ReadonlySet<string>
): InkSyncTask[] {
  const seen = new Set<string>();
  const pending: InkSyncTask[] = [];

  for (const item of items) {
    const id = (item.id ?? "").trim();
    const text = (item.text ?? "").trim();
    const status = (item.status ?? "pending").trim().toLowerCase();
    if (!id || !text || status !== "pending") continue;
    if (alreadyProcessed.has(id) || seen.has(id)) continue;
    seen.add(id);
    pending.push({
      ...item,
      id,
      text,
      status: "pending",
    });
  }

  return pending;
}

export function formatInkOriginNote(sourceNote?: string | null): string {
  const clean = sourceNote?.trim();
  return clean ? `origem: ${clean}` : "origem: Daijiro Ink";
}

export function formatInkImportToast(titles: string[]): string {
  if (titles.length === 1) {
    return `Nova tarefa do Daijiro Ink: "${titles[0]}"`;
  }
  return `${titles.length} novas tarefas importadas do Daijiro Ink.`;
}
