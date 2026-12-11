import { computeShiftOffsets, computeTargetIndex } from "./dragMath";
import { canMoveBlock, type TimelineBlock } from "./timelineOrder";

export interface DragControllerCallbacks {
  getDailyBlocks: (dateISO: string) => TimelineBlock[];
  onReorderDaily: (dateISO: string, orderedKeys: string[]) => void;
  onReorderTasks: (orderedIds: string[]) => void;
  onReorderHabits: (orderedIds: string[]) => void;
  onTimeLock: (anchorKey: string, reason: string) => void;
}

type DragPhase = "idle" | "pending" | "dragging" | "settling";

interface DragSession {
  phase: Exclude<DragPhase, "idle">;
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  currentDx: number;
  currentDy: number;
  rafId: number;
  itemEl: HTMLElement;
  containerEl: HTMLElement;
  containerType: "daily" | "tasks" | "habits";
  dateISO: string | null;
  itemEls: HTMLElement[];
  keys: string[];
  baseTop: number[];
  baseLeft: number[];
  heights: number[];
  mids: number[];
  gap: number;
  offsets: number[];
  fromIndex: number;
  currentTarget: number;
  ghostInitLeft: number;
  ghostInitTop: number;
  wrapperEl: HTMLElement | null;
  dailyBlocks: TimelineBlock[];
  lastShakenAnchorKey: string | null;
  lastLockFeedbackAt: number;
}

const ACTIVATION_DISTANCE_PX = 6;
const TIME_LOCK_COOLDOWN_MS = 400;
const SETTLE_FALLBACK_MS = 220;
const INTERACTIVE_SELECTOR =
  'button, input, textarea, select, a, label, [contenteditable="true"], .custom-select, .task-detail-panel, .habit-controls, .habit-week-strip';

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function initDragController(callbacks: DragControllerCallbacks): void {
  let session: DragSession | null = null;
  let suppressClickUntil = 0;

  // Evita disparar edição inline ou click logo após soltar um arrasto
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

  function preventNativeSelection(e: Event): void {
    e.preventDefault();
  }

  function stripCloneAttributes(root: HTMLElement): void {
    if (root.id) root.removeAttribute("id");
    root.removeAttribute("data-dnd-key");
    root.classList.remove("dnd-item", "expanded", "dnd-anchor-blocked");
    root.querySelector(".task-detail-panel")?.remove();
    root.querySelectorAll<HTMLElement>("[id]").forEach((el) => {
      el.removeAttribute("id");
    });
  }

  function clearAnchorHighlights(containerEl: HTMLElement): void {
    containerEl
      .querySelectorAll<HTMLElement>(".dnd-anchor-blocked")
      .forEach((el) => el.classList.remove("dnd-anchor-blocked"));
  }

  function evaluateDailyTarget(
    dailyBlocks: TimelineBlock[],
    fromIndex: number,
    rawToIndex: number
  ): {
    validToIndex: number;
    blocked: boolean;
    anchorKey: string | null;
    reason: string | null;
  } {
    if (rawToIndex === fromIndex) {
      return {
        validToIndex: fromIndex,
        blocked: false,
        anchorKey: null,
        reason: null,
      };
    }

    const direct = canMoveBlock(dailyBlocks, fromIndex, rawToIndex);
    if (direct.allowed) {
      return {
        validToIndex: rawToIndex,
        blocked: false,
        anchorKey: null,
        reason: null,
      };
    }

    const step = rawToIndex < fromIndex ? -1 : 1;
    let lastAllowed = fromIndex;
    let blockingAnchor = direct.blockedBy;
    let blockingReason =
      direct.reason ?? "Movimento bloqueado pela ordem cronológica.";

    for (
      let idx = fromIndex + step;
      step < 0 ? idx >= rawToIndex : idx <= rawToIndex;
      idx += step
    ) {
      const check = canMoveBlock(dailyBlocks, fromIndex, idx);
      if (check.allowed) {
        lastAllowed = idx;
      } else {
        if (check.blockedBy) blockingAnchor = check.blockedBy;
        if (check.reason) blockingReason = check.reason;
        break;
      }
    }

    return {
      validToIndex: lastAllowed,
      blocked: true,
      anchorKey: blockingAnchor?.key ?? null,
      reason: blockingReason,
    };
  }

  function autoScrollViewport(clientY: number): void {
    const scrollEl = document.querySelector<HTMLElement>(".main-scroll");
    if (!scrollEl) return;
    const rect = scrollEl.getBoundingClientRect();
    const edge = 48;
    if (clientY < rect.top + edge) {
      scrollEl.scrollTop -= 12;
    } else if (clientY > rect.bottom - edge) {
      scrollEl.scrollTop += 12;
    }
  }

  function applyDisplacements(s: DragSession, nextTarget: number): void {
    if (nextTarget === s.currentTarget) return;
    s.currentTarget = nextTarget;
    s.offsets = computeShiftOffsets(s.fromIndex, nextTarget, s.heights, s.gap);
    for (let i = 0; i < s.itemEls.length; i++) {
      const offset = s.offsets[i];
      s.itemEls[i].style.transform = offset
        ? `translate3d(0, ${offset}px, 0)`
        : "";
    }
  }

  function updateTimeLockFeedback(
    s: DragSession,
    blocked: boolean,
    anchorKey: string | null,
    reason: string | null
  ): void {
    if (!blocked || !anchorKey) {
      clearAnchorHighlights(s.containerEl);
      s.wrapperEl?.classList.remove("blocked");
      s.lastShakenAnchorKey = null;
      return;
    }

    const anchorEl = s.itemEls.find((el) => el.dataset.dndKey === anchorKey);
    for (const el of s.itemEls) {
      if (el !== anchorEl) el.classList.remove("dnd-anchor-blocked");
    }
    anchorEl?.classList.add("dnd-anchor-blocked");
    s.wrapperEl?.classList.add("blocked");

    const now = performance.now();
    if (
      anchorKey !== s.lastShakenAnchorKey ||
      now - s.lastLockFeedbackAt > TIME_LOCK_COOLDOWN_MS
    ) {
      s.lastShakenAnchorKey = anchorKey;
      s.lastLockFeedbackAt = now;

      if (anchorEl && !prefersReducedMotion()) {
        anchorEl.classList.remove("dnd-time-lock");
        void anchorEl.offsetWidth;
        anchorEl.classList.add("dnd-time-lock");
        anchorEl.addEventListener(
          "animationend",
          () => anchorEl.classList.remove("dnd-time-lock"),
          { once: true }
        );
      }

      if (reason) {
        callbacks.onTimeLock(anchorKey, reason);
      }
    }
  }

  function processDragFrame(s: DragSession): void {
    if (s.phase !== "dragging") return;
    if (!s.containerEl.isConnected) {
      commitAndCleanup(s, true);
      return;
    }

    s.currentDx = (s.lastX - s.startX) * 0.28;
    s.currentDy = s.lastY - s.startY;
    if (s.wrapperEl) {
      s.wrapperEl.style.transform = `translate3d(${s.currentDx}px, ${s.currentDy}px, 0)`;
    }

    autoScrollViewport(s.lastY);

    const containerRect = s.containerEl.getBoundingClientRect();
    const pointerYInContainer = s.lastY - containerRect.top;
    const rawTarget = computeTargetIndex(pointerYInContainer, s.mids, s.fromIndex);

    if (s.containerType === "daily") {
      const evalRes = evaluateDailyTarget(s.dailyBlocks, s.fromIndex, rawTarget);
      applyDisplacements(s, evalRes.validToIndex);
      updateTimeLockFeedback(
        s,
        evalRes.blocked,
        evalRes.anchorKey,
        evalRes.reason
      );
    } else {
      applyDisplacements(s, rawTarget);
      updateTimeLockFeedback(s, false, null, null);
    }
  }

  function activateDrag(s: DragSession): boolean {
    window.getSelection()?.removeAllRanges();

    const itemEls = Array.from(
      s.containerEl.querySelectorAll<HTMLElement>(":scope > .dnd-item")
    );
    const fromIndex = itemEls.indexOf(s.itemEl);
    if (fromIndex === -1 || itemEls.length <= 1) {
      return false;
    }

    const containerRect = s.containerEl.getBoundingClientRect();
    const baseTop: number[] = [];
    const baseLeft: number[] = [];
    const heights: number[] = [];
    const mids: number[] = [];

    for (const el of itemEls) {
      const r = el.getBoundingClientRect();
      const relTop = r.top - containerRect.top;
      baseTop.push(relTop);
      baseLeft.push(r.left - containerRect.left);
      heights.push(r.height);
      mids.push(relTop + r.height / 2);
    }

    const gap = Number.parseFloat(getComputedStyle(s.containerEl).rowGap) || 0;
    const itemRect = s.itemEl.getBoundingClientRect();

    // Clona ANTES de marcar o item original como placeholder
    const cardClone = s.itemEl.cloneNode(true) as HTMLElement;
    stripCloneAttributes(cardClone);
    cardClone.classList.add("dnd-ghost-card");

    const wrapper = document.createElement("div");
    wrapper.className = "dnd-ghost";
    wrapper.style.left = `${itemRect.left}px`;
    wrapper.style.top = `${itemRect.top}px`;
    wrapper.style.width = `${itemRect.width}px`;
    wrapper.appendChild(cardClone);
    document.body.appendChild(wrapper);

    s.phase = "dragging";
    s.itemEls = itemEls;
    s.keys = itemEls.map((el) => el.dataset.dndKey ?? "");
    s.baseTop = baseTop;
    s.baseLeft = baseLeft;
    s.heights = heights;
    s.mids = mids;
    s.gap = gap;
    s.offsets = new Array<number>(itemEls.length).fill(0);
    s.fromIndex = fromIndex;
    s.currentTarget = fromIndex;
    s.ghostInitLeft = itemRect.left;
    s.ghostInitTop = itemRect.top;
    s.wrapperEl = wrapper;

    if (s.containerType === "daily" && s.dateISO) {
      s.dailyBlocks = callbacks.getDailyBlocks(s.dateISO);
    }

    try {
      s.itemEl.setPointerCapture(s.pointerId);
    } catch {
      // Listeners globais garantem continuidade sem pointer capture
    }

    s.itemEl.classList.add("dnd-placeholder");
    document.body.classList.add("dnd-active", "is-dragging");
    window.getSelection()?.removeAllRanges();

    requestAnimationFrame(() => {
      if (session === s && s.phase === "dragging" && wrapper.isConnected) {
        wrapper.classList.add("lifted");
      }
    });

    return true;
  }

  function detachWindowListeners(): void {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("blur", onWindowBlur);
    document.removeEventListener("selectstart", preventNativeSelection, true);
    document.removeEventListener("dragstart", preventNativeSelection, true);
  }

  function commitAndCleanup(s: DragSession, cancelled: boolean): void {
    const moved =
      !cancelled &&
      s.currentTarget !== s.fromIndex &&
      s.containerEl.isConnected;

    if (moved) {
      const nextKeys = [...s.keys];
      const [picked] = nextKeys.splice(s.fromIndex, 1);
      nextKeys.splice(s.currentTarget, 0, picked);

      if (s.containerType === "daily" && s.dateISO) {
        callbacks.onReorderDaily(s.dateISO, nextKeys);
      } else if (s.containerType === "tasks") {
        callbacks.onReorderTasks(nextKeys);
      } else if (s.containerType === "habits") {
        callbacks.onReorderHabits(nextKeys);
      }
    } else if (s.containerEl.isConnected) {
      s.containerEl.classList.add("dnd-no-transition");
      for (const el of s.itemEls) {
        el.style.transform = "";
        el.classList.remove("dnd-anchor-blocked", "dnd-time-lock");
      }
      s.itemEl.classList.remove("dnd-placeholder");
      void s.containerEl.offsetWidth;
      const containerRef = s.containerEl;
      requestAnimationFrame(() => {
        if (containerRef.isConnected) {
          containerRef.classList.remove("dnd-no-transition");
        }
      });
    }

    s.wrapperEl?.remove();
    document.body.classList.remove("dnd-active", "is-dragging");
    detachWindowListeners();
    if (session === s) {
      session = null;
    }
  }

  function beginSettle(s: DragSession, cancelled: boolean): void {
    detachWindowListeners();
    if (s.rafId) {
      cancelAnimationFrame(s.rafId);
      s.rafId = 0;
    }

    try {
      if (s.itemEl.hasPointerCapture(s.pointerId)) {
        s.itemEl.releasePointerCapture(s.pointerId);
      }
    } catch {
      // Ignora caso já tenha sido liberado
    }

    if (s.phase === "pending") {
      if (session === s) session = null;
      return;
    }

    suppressClickUntil = Date.now() + 250;
    s.phase = "settling";

    if (cancelled) {
      applyDisplacements(s, s.fromIndex);
    }

    if (!s.containerEl.isConnected || !s.wrapperEl || prefersReducedMotion()) {
      commitAndCleanup(s, cancelled);
      return;
    }

    const nowContainerRect = s.containerEl.getBoundingClientRect();
    const targetViewportTop =
      nowContainerRect.top + s.baseTop[s.fromIndex] + s.offsets[s.fromIndex];
    const targetViewportLeft = nowContainerRect.left + s.baseLeft[s.fromIndex];

    const finalDx = targetViewportLeft - s.ghostInitLeft;
    const finalDy = targetViewportTop - s.ghostInitTop;

    const wrapper = s.wrapperEl;
    wrapper.classList.remove("lifted", "blocked");
    wrapper.classList.add("settling");
    wrapper.style.transform = `translate3d(${finalDx}px, ${finalDy}px, 0)`;

    let committed = false;
    let fallbackTimer = 0;

    const finishOnce = () => {
      if (committed) return;
      committed = true;
      window.clearTimeout(fallbackTimer);
      wrapper.removeEventListener("transitionend", onTransitionEnd);
      commitAndCleanup(s, cancelled);
    };

    const onTransitionEnd = (ev: TransitionEvent) => {
      if (ev.target === wrapper && ev.propertyName === "transform") {
        finishOnce();
      }
    };

    wrapper.addEventListener("transitionend", onTransitionEnd);
    fallbackTimer = window.setTimeout(finishOnce, SETTLE_FALLBACK_MS);
  }

  function onPointerMove(e: PointerEvent): void {
    if (!session || e.pointerId !== session.pointerId) return;
    const s = session;
    if (s.phase === "settling") return;

    s.lastX = e.clientX;
    s.lastY = e.clientY;

    if (s.phase === "pending") {
      const dist = Math.hypot(s.lastX - s.startX, s.lastY - s.startY);
      if (dist < ACTIVATION_DISTANCE_PX) return;
      if (!activateDrag(s)) {
        detachWindowListeners();
        session = null;
        return;
      }
    }

    if (!s.rafId) {
      s.rafId = requestAnimationFrame(() => {
        s.rafId = 0;
        processDragFrame(s);
      });
    }
  }

  function onPointerUp(e: PointerEvent): void {
    if (!session || e.pointerId !== session.pointerId) return;
    const s = session;
    if (s.phase === "dragging") {
      s.lastX = e.clientX;
      s.lastY = e.clientY;
      if (s.rafId) {
        cancelAnimationFrame(s.rafId);
        s.rafId = 0;
      }
      processDragFrame(s);
    }
    beginSettle(s, false);
  }

  function onPointerCancel(e: PointerEvent): void {
    if (!session || e.pointerId !== session.pointerId) return;
    beginSettle(session, true);
  }

  function onWindowBlur(): void {
    if (!session) return;
    if (session.phase === "pending" || session.phase === "dragging") {
      beginSettle(session, true);
    }
  }

  document.addEventListener("pointerdown", (e: PointerEvent) => {
    if (e.button !== 0 || session !== null) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('input, textarea, [contenteditable="true"]')) return;
    if (target.closest(".modal-backdrop")) return;

    const itemEl = target.closest<HTMLElement>(".dnd-item");
    if (!itemEl) return;

    const containerEl = itemEl.closest<HTMLElement>("[data-dnd-container]");
    if (!containerEl) return;

    const isHandle = Boolean(target.closest(".drag-handle"));
    if (!isHandle && target.closest(INTERACTIVE_SELECTOR)) {
      return;
    }

    const siblingCount =
      containerEl.querySelectorAll(":scope > .dnd-item").length;
    if (siblingCount <= 1) return;

    const containerType = containerEl.dataset.dndContainer as
      | "daily"
      | "tasks"
      | "habits"
      | undefined;
    if (!containerType) return;

    session = {
      phase: "pending",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      currentDx: 0,
      currentDy: 0,
      rafId: 0,
      itemEl,
      containerEl,
      containerType,
      dateISO: containerEl.dataset.dndDate ?? null,
      itemEls: [],
      keys: [],
      baseTop: [],
      baseLeft: [],
      heights: [],
      mids: [],
      gap: 0,
      offsets: [],
      fromIndex: -1,
      currentTarget: -1,
      ghostInitLeft: 0,
      ghostInitTop: 0,
      wrapperEl: null,
      dailyBlocks: [],
      lastShakenAnchorKey: null,
      lastLockFeedbackAt: 0,
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("selectstart", preventNativeSelection, true);
    document.addEventListener("dragstart", preventNativeSelection, true);
  });
}
