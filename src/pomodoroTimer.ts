import type { DaijiroPose } from "./daijiroSprite.ts";

export type PomodoroPhase =
  | "idle"
  | "configuring"
  | "running"
  | "paused"
  | "completed"
  | "break_running"
  | "break_paused";

export type PomodoroTarget =
  | {
      kind: "habit";
      id: string;
      title: string;
      color: string;
      dateISO: string;
      targetMinutes: number;
      loggedBefore: number;
    }
  | {
      kind: "task";
      id: string;
      title: string;
      color: string;
      focusedBefore: number;
    }
  | {
      kind: "reading";
      id: string;
      title: string;
      color: string;
      bookPath: string;
    }
  | {
      kind: "free";
      id: "free";
      title: string;
      color: string;
    };

export interface PendingSwitchRequest {
  target: PomodoroTarget;
  suggestedMinutes: number;
}

export interface PomodoroSnapshot {
  phase: PomodoroPhase;
  target: PomodoroTarget | null;
  pendingSwitchTarget: PendingSwitchRequest | null;
  focusDurationMin: number;
  breakDurationMin: number;
  remainingSeconds: number;
  totalSeconds: number;
  elapsedFocusSeconds: number;
  lastSavedMinutes: number;
  expanded: boolean;
  muted: boolean;
}

export interface PomodoroControllerOptions {
  nowFn?: () => number;
  initialMuted?: boolean;
  onTick?: (snapshot: PomodoroSnapshot) => void;
  onStateChange?: (snapshot: PomodoroSnapshot) => void;
  onFocusComplete?: (snapshot: PomodoroSnapshot, savedMinutes: number) => void;
  onBreakComplete?: (snapshot: PomodoroSnapshot) => void;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

/**
 * Tenta detectar uma duração explícita no título de uma tarefa
 * (ex: "25min", "30 min", "1h", "1h30", "2 horas"), ignorando horários
 * precedidos por "às"/"as"/"à".
 */
export function detectDurationMinutesFromTitle(title: string): number | null {
  if (!title) return null;

  const hmRegex = /(\d{1,2})\s*h\s*(\d{1,2})(?:\s*(?:min|m))?\b/gi;
  for (const match of title.matchAll(hmRegex)) {
    const idx = match.index ?? 0;
    const prefix = title.slice(0, idx);
    if (/(?:às|as|à|a)\s+$/i.test(prefix)) continue;
    const h = Number.parseInt(match[1], 10);
    const m = Number.parseInt(match[2], 10);
    if (h >= 0 && h <= 3 && m >= 0 && m < 60) {
      const total = h * 60 + m;
      if (total > 0) return clampInt(total, 1, 180);
    }
  }

  const hourWordRegex = /(\d{1,2})\s*(?:horas?|hrs?)\b/gi;
  for (const match of title.matchAll(hourWordRegex)) {
    const idx = match.index ?? 0;
    const prefix = title.slice(0, idx);
    if (/(?:às|as|à|a)\s+$/i.test(prefix)) continue;
    const h = Number.parseInt(match[1], 10);
    if (h >= 1 && h <= 12) {
      return clampInt(h * 60, 1, 180);
    }
  }

  const shortHourRegex = /(\d)\s*h\b/gi;
  for (const match of title.matchAll(shortHourRegex)) {
    const idx = match.index ?? 0;
    const prefix = title.slice(0, idx);
    if (/(?:às|as|à|a)\s+$/i.test(prefix)) continue;
    const h = Number.parseInt(match[1], 10);
    if (h >= 1 && h <= 3) {
      return clampInt(h * 60, 1, 180);
    }
  }

  const minRegex = /(\d{1,3})\s*(?:minutos?|min|m)\b/gi;
  for (const match of title.matchAll(minRegex)) {
    const m = Number.parseInt(match[1], 10);
    if (m >= 1) {
      return clampInt(m, 1, 180);
    }
  }

  return null;
}

/**
 * Calcula sugestão de foco para hábito de duração:
 * se faltar <= 25 min para a meta, pré-define o restante exato;
 * se faltar > 25 min, sugere ciclo Pomodoro de 25 min.
 */
export function computeHabitFocusMinutes(
  target: number | null | undefined,
  loggedToday: number
): number {
  const goal = target && target > 0 ? target : 25;
  const remaining = Math.max(1, Math.ceil(goal - loggedToday));
  return remaining <= 25 ? remaining : 25;
}

export function formatClockMMSS(remainingSeconds: number): string {
  const safe = Math.max(0, Math.ceil(remainingSeconds));
  const mm = Math.floor(safe / 60);
  const ss = safe % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

export interface PomodoroController {
  getSnapshot: () => PomodoroSnapshot;
  openConfigure: (target: PomodoroTarget, suggestedMinutes: number) => void;
  confirmSwitch: (saveCurrent: boolean) => void;
  dismissSwitch: () => void;
  setFocusDuration: (minutes: number) => void;
  setBreakDuration: (minutes: number) => void;
  startFocus: () => void;
  pause: () => void;
  resume: () => void;
  addFiveMinutes: () => void;
  finishEarlyAndSave: () => void;
  startBreak: () => void;
  startNextBlock: (nextSuggestedMin: number) => void;
  cancel: () => void;
  setExpanded: (expanded: boolean) => void;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
  tick: () => void;
}

export function createPomodoroController(
  options: PomodoroControllerOptions = {}
): PomodoroController {
  const nowFn = options.nowFn ?? (() => Date.now());

  let phase: PomodoroPhase = "idle";
  let target: PomodoroTarget | null = null;
  let pendingSwitchTarget: PendingSwitchRequest | null = null;
  let focusDurationMin = 25;
  let breakDurationMin = 5;
  let totalMs = 25 * 60_000;
  let segmentRemainingMs = 0;
  let accumulatedFocusMs = 0;
  let segmentStartedAt = 0;
  let lastSavedMinutes = 0;
  let expanded = false;
  let muted = options.initialMuted ?? false;

  function isActiveSessionPhase(p: PomodoroPhase): boolean {
    return (
      p === "running" ||
      p === "paused" ||
      p === "break_running" ||
      p === "break_paused"
    );
  }

  function liveRemainingMs(now: number): number {
    if (phase === "running" || phase === "break_running") {
      const elapsed = Math.max(0, now - segmentStartedAt);
      return Math.max(0, segmentRemainingMs - elapsed);
    }
    if (phase === "paused" || phase === "break_paused") {
      return Math.max(0, segmentRemainingMs);
    }
    if (phase === "configuring") {
      return focusDurationMin * 60_000;
    }
    return 0;
  }

  function liveElapsedFocusMs(now: number): number {
    if (phase === "running") {
      const elapsed = Math.min(segmentRemainingMs, Math.max(0, now - segmentStartedAt));
      return accumulatedFocusMs + elapsed;
    }
    if (phase === "paused" || phase === "completed") {
      return accumulatedFocusMs;
    }
    return 0;
  }

  function getSnapshot(): PomodoroSnapshot {
    const now = nowFn();
    const remMs = liveRemainingMs(now);
    const elapsedMs = liveElapsedFocusMs(now);
    return {
      phase,
      target: target ? { ...target } : null,
      pendingSwitchTarget: pendingSwitchTarget
        ? {
            target: { ...pendingSwitchTarget.target },
            suggestedMinutes: pendingSwitchTarget.suggestedMinutes,
          }
        : null,
      focusDurationMin,
      breakDurationMin,
      remainingSeconds: Math.ceil(remMs / 1000),
      totalSeconds: Math.max(1, Math.round(totalMs / 1000)),
      elapsedFocusSeconds: Math.floor(elapsedMs / 1000),
      lastSavedMinutes,
      expanded,
      muted,
    };
  }

  function emitState(): void {
    options.onStateChange?.(getSnapshot());
  }

  function applyCompletedFocus(savedMins: number): void {
    lastSavedMinutes = savedMins;
    if (target && savedMins > 0) {
      if (target.kind === "habit") {
        target.loggedBefore = Math.round((target.loggedBefore + savedMins) * 100) / 100;
      } else if (target.kind === "task") {
        target.focusedBefore += savedMins;
      }
    }
    phase = "completed";
    const snap = getSnapshot();
    options.onFocusComplete?.(snap, savedMins);
    options.onStateChange?.(snap);
  }

  function resetToIdle(): void {
    phase = "idle";
    target = null;
    pendingSwitchTarget = null;
    totalMs = focusDurationMin * 60_000;
    segmentRemainingMs = 0;
    accumulatedFocusMs = 0;
    segmentStartedAt = 0;
    lastSavedMinutes = 0;
    expanded = false;
  }

  return {
    getSnapshot,

    openConfigure(nextTarget: PomodoroTarget, suggestedMinutes: number): void {
      const safeSuggested = clampInt(suggestedMinutes, 1, 180);
      if (
        isActiveSessionPhase(phase) &&
        target &&
        (target.id !== nextTarget.id || target.kind !== nextTarget.kind)
      ) {
        pendingSwitchTarget = {
          target: { ...nextTarget },
          suggestedMinutes: safeSuggested,
        };
        emitState();
        return;
      }

      target = { ...nextTarget };
      pendingSwitchTarget = null;
      focusDurationMin = safeSuggested;
      totalMs = focusDurationMin * 60_000;
      segmentRemainingMs = totalMs;
      accumulatedFocusMs = 0;
      lastSavedMinutes = 0;
      phase = "configuring";
      expanded = false;
      emitState();
    },

    confirmSwitch(saveCurrent: boolean): void {
      const pending = pendingSwitchTarget;
      if (!pending) return;
      pendingSwitchTarget = null;

      if (saveCurrent && (phase === "running" || phase === "paused")) {
        const now = nowFn();
        const mins = Math.floor(liveElapsedFocusMs(now) / 60_000);
        if (mins >= 1) {
          lastSavedMinutes = mins;
          if (target) {
            if (target.kind === "habit") {
              target.loggedBefore =
                Math.round((target.loggedBefore + mins) * 100) / 100;
            } else if (target.kind === "task") {
              target.focusedBefore += mins;
            }
          }
          options.onFocusComplete?.(getSnapshot(), mins);
        }
      }

      target = { ...pending.target };
      focusDurationMin = clampInt(pending.suggestedMinutes, 1, 180);
      totalMs = focusDurationMin * 60_000;
      segmentRemainingMs = totalMs;
      accumulatedFocusMs = 0;
      lastSavedMinutes = 0;
      phase = "configuring";
      expanded = false;
      emitState();
    },

    dismissSwitch(): void {
      if (!pendingSwitchTarget) return;
      pendingSwitchTarget = null;
      emitState();
    },

    setFocusDuration(minutes: number): void {
      focusDurationMin = clampInt(minutes, 1, 180);
      if (phase === "configuring") {
        totalMs = focusDurationMin * 60_000;
        segmentRemainingMs = totalMs;
      }
      emitState();
    },

    setBreakDuration(minutes: number): void {
      breakDurationMin = clampInt(minutes, 1, 60);
      emitState();
    },

    startFocus(): void {
      if (!target) return;
      totalMs = focusDurationMin * 60_000;
      segmentRemainingMs = totalMs;
      accumulatedFocusMs = 0;
      lastSavedMinutes = 0;
      segmentStartedAt = nowFn();
      phase = "running";
      emitState();
    },

    pause(): void {
      const now = nowFn();
      if (phase === "running") {
        const elapsed = Math.min(segmentRemainingMs, Math.max(0, now - segmentStartedAt));
        accumulatedFocusMs += elapsed;
        segmentRemainingMs = Math.max(0, segmentRemainingMs - elapsed);
        phase = "paused";
        emitState();
      } else if (phase === "break_running") {
        const elapsed = Math.min(segmentRemainingMs, Math.max(0, now - segmentStartedAt));
        segmentRemainingMs = Math.max(0, segmentRemainingMs - elapsed);
        phase = "break_paused";
        emitState();
      }
    },

    resume(): void {
      const now = nowFn();
      if (phase === "paused") {
        segmentStartedAt = now;
        phase = "running";
        emitState();
      } else if (phase === "break_paused") {
        segmentStartedAt = now;
        phase = "break_running";
        emitState();
      }
    },

    addFiveMinutes(): void {
      const now = nowFn();
      const extraMs = 5 * 60_000;
      if (phase === "running") {
        const elapsed = Math.min(segmentRemainingMs, Math.max(0, now - segmentStartedAt));
        accumulatedFocusMs += elapsed;
        segmentRemainingMs = Math.max(0, segmentRemainingMs - elapsed) + extraMs;
        totalMs += extraMs;
        segmentStartedAt = now;
        emitState();
      } else if (phase === "break_running") {
        const elapsed = Math.min(segmentRemainingMs, Math.max(0, now - segmentStartedAt));
        segmentRemainingMs = Math.max(0, segmentRemainingMs - elapsed) + extraMs;
        totalMs += extraMs;
        segmentStartedAt = now;
        emitState();
      } else if (phase === "paused" || phase === "break_paused") {
        segmentRemainingMs += extraMs;
        totalMs += extraMs;
        emitState();
      }
    },

    finishEarlyAndSave(): void {
      if (phase === "running" || phase === "paused") {
        const now = nowFn();
        const totalElapsedMs = liveElapsedFocusMs(now);
        const mins = Math.floor(totalElapsedMs / 60_000);
        if (mins >= 1) {
          accumulatedFocusMs = totalElapsedMs;
          segmentRemainingMs = 0;
          applyCompletedFocus(mins);
        } else {
          resetToIdle();
          emitState();
        }
        return;
      }
      if (phase === "break_running" || phase === "break_paused") {
        resetToIdle();
        emitState();
      }
    },

    startBreak(): void {
      if (!target) return;
      totalMs = breakDurationMin * 60_000;
      segmentRemainingMs = totalMs;
      accumulatedFocusMs = 0;
      segmentStartedAt = nowFn();
      phase = "break_running";
      emitState();
    },

    startNextBlock(nextSuggestedMin: number): void {
      if (!target) return;
      focusDurationMin = clampInt(nextSuggestedMin, 1, 180);
      totalMs = focusDurationMin * 60_000;
      segmentRemainingMs = totalMs;
      accumulatedFocusMs = 0;
      lastSavedMinutes = 0;
      segmentStartedAt = nowFn();
      phase = "running";
      emitState();
    },

    cancel(): void {
      resetToIdle();
      emitState();
    },

    setExpanded(nextExpanded: boolean): void {
      if (phase === "idle" || phase === "configuring") return;
      if (expanded === nextExpanded) return;
      expanded = nextExpanded;
      emitState();
    },

    toggleMute(): void {
      muted = !muted;
      emitState();
    },

    setMuted(nextMuted: boolean): void {
      if (muted === nextMuted) return;
      muted = nextMuted;
      emitState();
    },

    tick(): void {
      if (phase !== "running" && phase !== "break_running") return;
      const now = nowFn();
      const rem = liveRemainingMs(now);

      if (phase === "running") {
        if (rem <= 0) {
          const totalElapsedMs = accumulatedFocusMs + segmentRemainingMs;
          const savedMins = Math.max(1, Math.round(totalElapsedMs / 60_000));
          accumulatedFocusMs = totalElapsedMs;
          segmentRemainingMs = 0;
          applyCompletedFocus(savedMins);
        } else {
          options.onTick?.(getSnapshot());
        }
        return;
      }

      if (rem <= 0) {
        const snap = getSnapshot();
        resetToIdle();
        options.onBreakComplete?.(snap);
        emitState();
      } else {
        options.onTick?.(getSnapshot());
      }
    },
  };
}

export type WebAudioSoundKind =
  | "focus_complete"
  | "break_complete"
  | "task_done"
  | "pet"
  | "reminder";

/**
 * Fallback Web Audio API para execuções fora do Tauri (ex: Vite no navegador).
 */
export function playWebAudioFallback(kind: WebAudioSoundKind): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes: { freq: number; delay: number; dur: number; gain: number }[] =
      kind === "focus_complete"
        ? [
            { freq: 523.25, delay: 0.02, dur: 0.14, gain: 0.07 },
            { freq: 659.25, delay: 0.15, dur: 0.14, gain: 0.075 },
            { freq: 783.99, delay: 0.28, dur: 0.18, gain: 0.08 },
          ]
        : kind === "break_complete"
          ? [
              { freq: 783.99, delay: 0.02, dur: 0.14, gain: 0.065 },
              { freq: 659.25, delay: 0.16, dur: 0.18, gain: 0.06 },
            ]
          : kind === "task_done"
            ? [
                { freq: 659.25, delay: 0.01, dur: 0.09, gain: 0.065 },
                { freq: 880.0, delay: 0.1, dur: 0.12, gain: 0.07 },
              ]
            : kind === "pet"
              ? [
                  { freq: 587.33, delay: 0.01, dur: 0.09, gain: 0.045 },
                  { freq: 783.99, delay: 0.09, dur: 0.11, gain: 0.05 },
                ]
              : [
                  { freq: 659.25, delay: 0.02, dur: 0.11, gain: 0.06 },
                  { freq: 659.25, delay: 0.16, dur: 0.13, gain: 0.065 },
                ];

    const base = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = base + n.delay;
      const end = start + n.dur;
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n.freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(n.gain, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 850);
  } catch {
    // Silencioso caso Web Audio esteja indisponível
  }
}

/**
 * Sintetiza um aviso 8-bit curto e suave via Web Audio API (sem arquivos externos).
 */
export function playChime8Bit(kind: "focus" | "break"): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes = kind === "focus" ? [523.25, 659.25, 783.99] : [659.25, 523.25];
    const startBase = ctx.currentTime + 0.02;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const noteStart = startBase + idx * 0.13;
      const noteEnd = noteStart + 0.16;

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, noteStart);

      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.linearRampToValueAtTime(0.075, noteStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(noteStart);
      osc.stop(noteEnd + 0.02);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Silencioso caso Web Audio esteja indisponível
  }
}

/**
 * Som 8-bit bem sutil ao fazer carinho no Daijiro.
 */
export function playPurr8Bit(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes = [587.33, 783.99];
    const startBase = ctx.currentTime + 0.01;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const noteStart = startBase + idx * 0.09;
      const noteEnd = noteStart + 0.11;

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, noteStart);

      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.linearRampToValueAtTime(0.045, noteStart + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(noteStart);
      osc.stop(noteEnd + 0.02);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Silencioso caso Web Audio esteja indisponível
  }
}

export interface DaijiroStatusView {
  pose: DaijiroPose;
  text: string;
  dotKind: "idle" | "focus" | "paused" | "break" | "happy";
}

export function resolveDaijiroStatus(params: {
  snap: PomodoroSnapshot;
  todayAllDone: boolean;
  tempMood: { pose: DaijiroPose; text: string } | null;
}): DaijiroStatusView {
  const { snap, todayAllDone, tempMood } = params;
  const clock = formatClockMMSS(snap.remainingSeconds);
  const title = snap.target?.title ?? "Foco livre";

  if (
    tempMood &&
    snap.phase !== "running" &&
    snap.phase !== "break_running"
  ) {
    return {
      pose: tempMood.pose,
      text: tempMood.text,
      dotKind: "happy",
    };
  }

  switch (snap.phase) {
    case "running":
      return {
        pose: "focused",
        text: `Focando em ${title} · ${clock}`,
        dotKind: "focus",
      };
    case "paused":
      return {
        pose: "paused",
        text: `Pausado · ${title} · ${clock}`,
        dotKind: "paused",
      };
    case "break_running":
    case "break_paused":
      return {
        pose: "break",
        text: `Pausa merecida · ${clock}`,
        dotKind: "break",
      };
    case "completed":
      return {
        pose: "happy",
        text: "Ciclo concluído! Daijiro aprova.",
        dotKind: "happy",
      };
    case "idle":
    case "configuring":
    default:
      if (todayAllDone) {
        return {
          pose: "happy",
          text: "Tudo feito por hoje! Daijiro aprova.",
          dotKind: "happy",
        };
      }
      return {
        pose: "sleeping",
        text: "Daijiro cochilando... zzz",
        dotKind: "idle",
      };
  }
}
