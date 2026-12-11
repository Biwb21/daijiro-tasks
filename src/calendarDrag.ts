export interface CalendarDragCallbacks {
  onReschedule: (taskId: string, targetDateISO: string) => void;
}

interface CalDragSession {
  phase: "pending" | "dragging";
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  rafId: number;
  taskId: string;
  originDate: string | null;
  titleText: string;
  ghostEl: HTMLElement | null;
  hoveredDate: string | null;
}

const ACTIVATION_DISTANCE_PX = 6;
const INTERACTIVE_SELECTOR =
  'button, input, textarea, select, a, label, [contenteditable="true"], .custom-select';

function preventNativeSelection(e: Event): void {
  e.preventDefault();
}

export function initCalendarDrag(callbacks: CalendarDragCallbacks): void {
  let session: CalDragSession | null = null;
  let suppressClickUntil = 0;

  document.addEventListener(
    "click",
    (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  function addSelectionGuards(): void {
    document.addEventListener("selectstart", preventNativeSelection, true);
    document.addEventListener("dragstart", preventNativeSelection, true);
  }

  function removeSelectionGuards(): void {
    document.removeEventListener("selectstart", preventNativeSelection, true);
    document.removeEventListener("dragstart", preventNativeSelection, true);
  }

  function clearDropTargets(): void {
    document
      .querySelectorAll<HTMLElement>(".cal-cell.cal-drop-target")
      .forEach((cell) => cell.classList.remove("cal-drop-target"));
  }

  function findDayCellAt(clientX: number, clientY: number): HTMLElement | null {
    const cells = document.querySelectorAll<HTMLElement>(".cal-cell[data-cal-date]");
    for (const cell of cells) {
      const rect = cell.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return cell;
      }
    }
    return null;
  }

  function updateGhostAndHighlight(): void {
    if (!session || session.phase !== "dragging" || !session.ghostEl) return;
    session.rafId = 0;

    session.ghostEl.style.transform = `translate3d(${session.lastX + 12}px, ${session.lastY - 16}px, 0)`;

    const hoveredCell = findDayCellAt(session.lastX, session.lastY);
    const hoveredDate = hoveredCell?.dataset.calDate ?? null;
    session.hoveredDate = hoveredDate;

    clearDropTargets();
    if (hoveredCell && hoveredDate && hoveredDate !== session.originDate) {
      hoveredCell.classList.add("cal-drop-target");
    }
  }

  function startDrag(s: CalDragSession): void {
    s.phase = "dragging";
    window.getSelection()?.removeAllRanges();
    document.body.classList.add("is-dragging");

    const ghost = document.createElement("div");
    ghost.className = "cal-drag-ghost";
    ghost.textContent = s.titleText;
    ghost.style.transform = `translate3d(${s.lastX + 12}px, ${s.lastY - 16}px, 0)`;
    document.body.appendChild(ghost);
    s.ghostEl = ghost;

    updateGhostAndHighlight();
  }

  function cleanupSession(s: CalDragSession): void {
    if (s.rafId) {
      window.cancelAnimationFrame(s.rafId);
      s.rafId = 0;
    }
    s.ghostEl?.remove();
    clearDropTargets();
    document.body.classList.remove("is-dragging");
    removeSelectionGuards();
    session = null;
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || session !== null) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest(INTERACTIVE_SELECTOR)) return;

    const dragEl = target.closest<HTMLElement>("[data-cal-drag-task]");
    if (!dragEl) return;

    const taskId = dragEl.dataset.calDragTask;
    if (!taskId) return;

    const titleNode = dragEl.querySelector<HTMLElement>(
      ".cal-task-title, .cal-mini-title"
    );
    const titleText =
      dragEl.dataset.calTaskTitle ||
      titleNode?.textContent?.trim() ||
      "Tarefa";
    const originDate = dragEl.dataset.calTaskDate || null;

    addSelectionGuards();
    session = {
      phase: "pending",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      rafId: 0,
      taskId,
      originDate,
      titleText,
      ghostEl: null,
      hoveredDate: null,
    };
  }

  function onPointerMove(e: PointerEvent): void {
    if (!session || e.pointerId !== session.pointerId) return;
    session.lastX = e.clientX;
    session.lastY = e.clientY;

    if (session.phase === "pending") {
      const dist = Math.hypot(
        session.lastX - session.startX,
        session.lastY - session.startY
      );
      if (dist < ACTIVATION_DISTANCE_PX) return;
      startDrag(session);
      return;
    }

    if (!session.rafId) {
      session.rafId = window.requestAnimationFrame(updateGhostAndHighlight);
    }
  }

  function finishDrag(s: CalDragSession, commit: boolean): void {
    const targetCell = commit ? findDayCellAt(s.lastX, s.lastY) : null;
    const targetDate = targetCell?.dataset.calDate ?? null;
    const taskId = s.taskId;
    const originDate = s.originDate;

    suppressClickUntil = Date.now() + 260;
    cleanupSession(s);

    if (commit && targetDate && targetDate !== originDate) {
      callbacks.onReschedule(taskId, targetDate);
    }
  }

  function onPointerUpOrCancel(e: PointerEvent): void {
    if (!session || e.pointerId !== session.pointerId) return;
    if (session.phase === "pending") {
      removeSelectionGuards();
      session = null;
      return;
    }
    finishDrag(session, e.type === "pointerup");
  }

  function onWindowBlur(): void {
    if (!session) return;
    if (session.phase === "pending") {
      removeSelectionGuards();
      session = null;
      return;
    }
    finishDrag(session, false);
  }

  document.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUpOrCancel);
  window.addEventListener("pointercancel", onPointerUpOrCancel);
  window.addEventListener("blur", onWindowBlur);
}
