import type { TaskStatus } from "./types";

export interface KanbanDragCallbacks {
  onMoveCard: (
    taskId: string,
    fromStatus: TaskStatus,
    toStatus: TaskStatus,
    orderedTargetIds: string[]
  ) => void;
}

type DragPhase = "idle" | "pending" | "dragging" | "settling";

interface KanbanSession {
  phase: Exclude<DragPhase, "idle">;
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  rafId: number;
  cardEl: HTMLElement;
  taskId: string;
  fromStatus: TaskStatus;
  fromIndex: number;
  ghostEl: HTMLElement | null;
  placeholderEl: HTMLElement | null;
  ghostInitLeft: number;
  ghostInitTop: number;
}

const ACTIVATION_DISTANCE_PX = 6;
const SETTLE_FALLBACK_MS = 200;
const INTERACTIVE_SELECTOR =
  'button, input, textarea, select, a, label, [contenteditable="true"], .custom-select';

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function preventNativeSelection(e: Event): void {
  e.preventDefault();
}

function stripCloneAttributes(root: HTMLElement): void {
  if (root.id) root.removeAttribute("id");
  root.removeAttribute("data-kanban-task-id");
  root.classList.remove("kanban-card-dragging-source");
  root.querySelectorAll<HTMLElement>("[id]").forEach((el) => {
    el.removeAttribute("id");
  });
}

export function initKanbanDrag(callbacks: KanbanDragCallbacks): void {
  let session: KanbanSession | null = null;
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

  function clearColHighlights(): void {
    document
      .querySelectorAll<HTMLElement>(".kanban-col.drag-over")
      .forEach((col) => col.classList.remove("drag-over"));
  }

  function getOrderedIdsFromList(
    listEl: HTMLElement,
    placeholderEl: HTMLElement,
    draggedTaskId: string
  ): string[] {
    const ids: string[] = [];
    for (const child of Array.from(listEl.children)) {
      if (child === placeholderEl) {
        ids.push(draggedTaskId);
      } else if (
        child instanceof HTMLElement &&
        child.classList.contains("kanban-card") &&
        !child.classList.contains("kanban-card-dragging-source")
      ) {
        const id = child.dataset.kanbanTaskId;
        if (id) ids.push(id);
      }
    }
    return ids;
  }

  function findTargetColumn(clientX: number, clientY: number): HTMLElement | null {
    const cols = Array.from(
      document.querySelectorAll<HTMLElement>(".kanban-col[data-kanban-col-root]")
    );
    if (cols.length === 0) return null;

    for (const col of cols) {
      const rect = col.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return col;
      }
    }

    // Fallback: coluna mais próxima horizontalmente dentro da faixa do quadro
    let best: HTMLElement | null = null;
    let bestDist = Infinity;
    for (const col of cols) {
      const rect = col.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const dist = Math.abs(clientX - centerX);
      if (dist < bestDist) {
        bestDist = dist;
        best = col;
      }
    }
    return best;
  }

  function movePlaceholderWithFlip(
    targetList: HTMLElement,
    placeholderEl: HTMLElement,
    beforeNode: HTMLElement | null
  ): void {
    const alreadyInPlace =
      placeholderEl.parentElement === targetList &&
      placeholderEl.nextElementSibling === beforeNode;
    if (alreadyInPlace) return;

    const reduced = prefersReducedMotion();
    const affectedCards: HTMLElement[] = [];
    const oldTops = new Map<HTMLElement, number>();

    if (!reduced) {
      const listsToMeasure = new Set<HTMLElement>([targetList]);
      if (placeholderEl.parentElement instanceof HTMLElement) {
        listsToMeasure.add(placeholderEl.parentElement);
      }
      for (const list of listsToMeasure) {
        const cards = list.querySelectorAll<HTMLElement>(
          ".kanban-card:not(.kanban-card-dragging-source)"
        );
        for (const c of cards) {
          affectedCards.push(c);
          oldTops.set(c, c.getBoundingClientRect().top);
        }
      }
    }

    targetList.insertBefore(placeholderEl, beforeNode);

    if (!reduced && affectedCards.length > 0) {
      const animated: HTMLElement[] = [];
      for (const c of affectedCards) {
        const prevTop = oldTops.get(c);
        if (prevTop === undefined) continue;
        const nextTop = c.getBoundingClientRect().top;
        const dy = prevTop - nextTop;
        if (Math.abs(dy) >= 1) {
          c.style.transition = "none";
          c.style.transform = `translate3d(0, ${dy}px, 0)`;
          animated.push(c);
        }
      }
      if (animated.length > 0) {
        // Força leitura única para iniciar a transição FLIP no próximo frame
        void targetList.offsetHeight;
        for (const c of animated) {
          c.style.transition = "transform 160ms cubic-bezier(0.22, 1, 0.36, 1)";
          c.style.transform = "translate3d(0, 0, 0)";
        }
      }
    }
  }

  function updateHoverPosition(s: KanbanSession): void {
    if (!s.placeholderEl) return;
    const colRoot = findTargetColumn(s.lastX, s.lastY);
    if (!colRoot) return;

    document
      .querySelectorAll<HTMLElement>(".kanban-col[data-kanban-col-root]")
      .forEach((col) => {
        col.classList.toggle("drag-over", col === colRoot);
      });

    const targetList = colRoot.querySelector<HTMLElement>("[data-kanban-col]");
    if (!targetList) return;

    const cards = Array.from(
      targetList.querySelectorAll<HTMLElement>(
        ".kanban-card:not(.kanban-card-dragging-source)"
      )
    );

    let insertBefore: HTMLElement | null = null;
    for (const c of cards) {
      const rect = c.getBoundingClientRect();
      if (s.lastY < rect.top + rect.height / 2) {
        insertBefore = c;
        break;
      }
    }

    movePlaceholderWithFlip(targetList, s.placeholderEl, insertBefore);
  }

  function applyGhostFrame(): void {
    if (!session || session.phase !== "dragging" || !session.ghostEl) return;
    session.rafId = 0;
    const dx = session.lastX - session.startX;
    const dy = session.lastY - session.startY;
    session.ghostEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
    updateHoverPosition(session);
  }

  function startDrag(s: KanbanSession): void {
    const rect = s.cardEl.getBoundingClientRect();
    s.phase = "dragging";
    s.ghostInitLeft = rect.left;
    s.ghostInitTop = rect.top;

    window.getSelection()?.removeAllRanges();
    document.body.classList.add("is-dragging");

    const placeholder = document.createElement("div");
    placeholder.className = "kanban-placeholder";
    placeholder.style.height = `${Math.round(rect.height)}px`;

    const clone = s.cardEl.cloneNode(true) as HTMLElement;
    stripCloneAttributes(clone);
    clone.classList.add("kanban-card-clone");

    const ghost = document.createElement("div");
    ghost.className = "kanban-ghost";
    ghost.style.left = `${rect.left}px`;
    ghost.style.top = `${rect.top}px`;
    ghost.style.width = `${rect.width}px`;
    ghost.appendChild(clone);
    document.body.appendChild(ghost);

    const parentList = s.cardEl.parentElement;
    if (parentList) {
      parentList.insertBefore(placeholder, s.cardEl);
    }
    s.cardEl.classList.add("kanban-card-dragging-source");

    s.ghostEl = ghost;
    s.placeholderEl = placeholder;

    const dx = s.lastX - s.startX;
    const dy = s.lastY - s.startY;
    ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
    updateHoverPosition(s);
  }

  function cleanupSession(s: KanbanSession): void {
    if (s.rafId) {
      window.cancelAnimationFrame(s.rafId);
      s.rafId = 0;
    }
    s.ghostEl?.remove();
    s.placeholderEl?.remove();
    s.cardEl.classList.remove("kanban-card-dragging-source");
    document.querySelectorAll<HTMLElement>(".kanban-card").forEach((c) => {
      c.style.transition = "";
      c.style.transform = "";
    });
    clearColHighlights();
    document.body.classList.remove("is-dragging");
    removeSelectionGuards();
    session = null;
  }

  function finishDrag(s: KanbanSession, commit: boolean): void {
    if (s.rafId) {
      window.cancelAnimationFrame(s.rafId);
      s.rafId = 0;
    }

    const targetList = s.placeholderEl?.closest<HTMLElement>("[data-kanban-col]");
    const toStatus =
      (targetList?.dataset.kanbanCol as TaskStatus | undefined) ?? s.fromStatus;
    const orderedIds =
      commit && targetList && s.placeholderEl
        ? getOrderedIdsFromList(targetList, s.placeholderEl, s.taskId)
        : [];
    const targetIdx = orderedIds.indexOf(s.taskId);
    const changed =
      commit &&
      targetList !== null &&
      orderedIds.length > 0 &&
      (toStatus !== s.fromStatus || targetIdx !== s.fromIndex);

    clearColHighlights();
    suppressClickUntil = Date.now() + 260;

    if (!s.ghostEl || !s.placeholderEl || prefersReducedMotion()) {
      const taskId = s.taskId;
      const fromStatus = s.fromStatus;
      cleanupSession(s);
      if (changed) {
        callbacks.onMoveCard(taskId, fromStatus, toStatus, orderedIds);
      }
      return;
    }

    s.phase = "settling";
    const targetRect = s.placeholderEl.getBoundingClientRect();
    const destDx = targetRect.left - s.ghostInitLeft;
    const destDy = targetRect.top - s.ghostInitTop;

    s.ghostEl.classList.add("settling");
    s.ghostEl.style.transform = `translate3d(${destDx}px, ${destDy}px, 0) scale(1)`;

    let finalized = false;
    const finalize = () => {
      if (finalized) return;
      finalized = true;
      const taskId = s.taskId;
      const fromStatus = s.fromStatus;
      cleanupSession(s);
      if (changed) {
        callbacks.onMoveCard(taskId, fromStatus, toStatus, orderedIds);
      }
    };

    s.ghostEl.addEventListener("transitionend", finalize, { once: true });
    window.setTimeout(finalize, SETTLE_FALLBACK_MS);
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || session !== null) return;
    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;
    if (targetEl.closest(INTERACTIVE_SELECTOR)) return;

    const cardEl = targetEl.closest<HTMLElement>(".kanban-card[data-kanban-task-id]");
    if (!cardEl) return;

    const listEl = cardEl.closest<HTMLElement>("[data-kanban-col]");
    const fromStatus = listEl?.dataset.kanbanCol as TaskStatus | undefined;
    const taskId = cardEl.dataset.kanbanTaskId;
    if (!listEl || !fromStatus || !taskId) return;

    const visibleSiblings = Array.from(
      listEl.querySelectorAll<HTMLElement>(".kanban-card[data-kanban-task-id]")
    );
    const fromIndex = visibleSiblings.indexOf(cardEl);

    addSelectionGuards();
    session = {
      phase: "pending",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      rafId: 0,
      cardEl,
      taskId,
      fromStatus,
      fromIndex,
      ghostEl: null,
      placeholderEl: null,
      ghostInitLeft: 0,
      ghostInitTop: 0,
    };
  }

  function onPointerMove(e: PointerEvent): void {
    if (!session || e.pointerId !== session.pointerId) return;
    if (session.phase === "settling") return;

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
      session.rafId = window.requestAnimationFrame(applyGhostFrame);
    }
  }

  function onPointerUpOrCancel(e: PointerEvent): void {
    if (!session || e.pointerId !== session.pointerId) return;
    if (session.phase === "pending") {
      removeSelectionGuards();
      session = null;
      return;
    }
    if (session.phase === "dragging") {
      finishDrag(session, e.type === "pointerup");
    }
  }

  function onWindowBlur(): void {
    if (!session) return;
    if (session.phase === "pending") {
      removeSelectionGuards();
      session = null;
      return;
    }
    if (session.phase === "dragging") {
      finishDrag(session, false);
    }
  }

  document.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUpOrCancel);
  window.addEventListener("pointercancel", onPointerUpOrCancel);
  window.addEventListener("blur", onWindowBlur);
}
