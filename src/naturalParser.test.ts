import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseLocalBatchText, parseQuickTask } from "./naturalParser.ts";
import {
  ALL_HABIT_ICONS,
  computeHabitStreak,
  HABIT_COLORS,
  isHabitCompletedOn,
  isHabitScheduledOn,
  jsDateToHabitDow,
} from "./habitCatalog.ts";
import { computeShiftOffsets, computeTargetIndex } from "./dragMath.ts";
import { renderDaijiroSpriteSvg, type DaijiroPose } from "./daijiroSprite.ts";
import {
  computeHabitFocusMinutes,
  createPomodoroController,
  detectDurationMinutesFromTitle,
  formatClockMMSS,
  resolveDaijiroStatus,
} from "./pomodoroTimer.ts";
import {
  canMoveBlock,
  getBlockTime,
  getTaskStatus,
  isChronologicallyValid,
  makeHabitBlock,
  makeTaskBlock,
  normalizeDailyOrder,
} from "./timelineOrder.ts";
import {
  buildMonthGrid,
  clampSelectedDateToMonth,
  formatCalendarMonthTitle,
  getDateRelationBadge,
  shiftMonth,
} from "./calendarUtils.ts";
import {
  computeHabitPagesFromSync,
  formatBookProgressLabel,
  getBookProgressForPath,
  shouldAutoCompleteTaskFromBook,
} from "./bluePagesSync.ts";
import {
  computeReadingGoalStatus,
  formatReadingPercentPtBr,
  getReadingBookTitle,
} from "./readingGoals.ts";
import {
  filterPendingInkTasks,
  formatInkImportToast,
  formatInkOriginNote,
} from "./daijiroInkSync.ts";
import type {
  BluePagesSync,
  Habit,
  InkSyncTask,
  ReadingGoal,
  Task,
} from "./types.ts";

// Data de referência fixa: Domingo, 6 de dezembro de 2026 às 10:00
const REF_DATE = new Date(2026, 11, 6, 10, 0, 0);

describe("parseQuickTask (chrono-node + PT-BR)", () => {
  it('interpreta "Hoje almoçar as 10h" com spans exatos', () => {
    const input = "Hoje almoçar as 10h";
    const res = parseQuickTask(input, REF_DATE);

    assert.equal(res.title, "Almoçar");
    assert.equal(res.due_date, "2026-12-06");
    assert.equal(res.due_time, "10:00");
    assert.equal(res.project_name, null);
    assert.equal(res.priority, 4);
    assert.equal(res.recurrence, null);

    const highlightedTexts = res.highlights.map((h) =>
      input.slice(h.start, h.end)
    );
    assert.deepEqual(highlightedTexts, ["Hoje", "as 10h"]);
  });

  it('interpreta "Comprar pão e leite amanha 14h30 #casa p1" sem quebrar no "e"', () => {
    const input = "Comprar pão e leite amanha 14h30 #casa p1";
    const res = parseQuickTask(input, REF_DATE);

    assert.equal(res.title, "Comprar pão e leite");
    assert.equal(res.due_date, "2026-12-07");
    assert.equal(res.due_time, "14:30");
    assert.equal(res.project_name, "casa");
    assert.equal(res.priority, 1);
    assert.equal(res.recurrence, null);

    const kinds = res.highlights.map((h) => ({
      kind: h.kind,
      slice: input.slice(h.start, h.end),
    }));
    assert.deepEqual(kinds, [
      { kind: "date", slice: "amanha 14h30" },
      { kind: "project", slice: "#casa" },
      { kind: "priority", slice: "p1" },
    ]);
  });

  it('interpreta "Revisar física toda segunda às 19h #ifam" com recorrência e próxima segunda', () => {
    const input = "Revisar física toda segunda às 19h #ifam";
    const res = parseQuickTask(input, REF_DATE);

    assert.equal(res.title, "Revisar física");
    assert.equal(res.recurrence, "weekly:mon");
    assert.equal(res.due_date, "2026-12-07"); // próxima segunda após domingo 06/12
    assert.equal(res.due_time, "19:00");
    assert.equal(res.project_name, "ifam");
    assert.equal(res.priority, 4);
  });

  it('interpreta "Estudar 25min todo dia 8h" com recorrência diária', () => {
    const input = "Estudar 25min todo dia 8h";
    const res = parseQuickTask(input, REF_DATE);

    assert.equal(res.title, "Estudar 25min");
    assert.equal(res.recurrence, "daily");
    assert.equal(res.due_time, "08:00");
    assert.equal(res.due_date, "2026-12-06");
  });

  it("interpreta expressões extras PT-BR (depois de amanhã, daqui a N dias, dia DD, !2, meio-dia)", () => {
    const r1 = parseQuickTask("Reunião meio-dia depois de amanhã !2", REF_DATE);
    assert.equal(r1.title, "Reunião");
    assert.equal(r1.due_date, "2026-12-08");
    assert.equal(r1.due_time, "12:00");
    assert.equal(r1.priority, 2);

    const r2 = parseQuickTask("Ligar para João daqui a 3 dias", REF_DATE);
    assert.equal(r2.title, "Ligar para João");
    assert.equal(r2.due_date, "2026-12-09");

    const r3 = parseQuickTask("Pagar aluguel dia 15", REF_DATE);
    assert.equal(r3.title, "Pagar aluguel");
    assert.equal(r3.due_date, "2026-12-15");
  });

  it("reconhece turnos do dia e respeita horário explícito quando presente", () => {
    const morning = parseQuickTask("amanhã pela manhã meditar", REF_DATE);
    assert.equal(morning.title, "Meditar");
    assert.equal(morning.due_date, "2026-12-07");
    assert.equal(morning.due_time, "08:00");

    const afternoonExplicit = parseQuickTask(
      "amanhã à tarde às 16h reunião com equipe",
      REF_DATE
    );
    assert.equal(afternoonExplicit.title, "Reunião com equipe");
    assert.equal(afternoonExplicit.due_date, "2026-12-07");
    assert.equal(afternoonExplicit.due_time, "16:00");

    const dawn = parseQuickTask("de madrugada revisar deploy", REF_DATE);
    assert.equal(dawn.title, "Revisar deploy");
    assert.equal(dawn.due_time, "05:00");
  });
});

describe("parseLocalBatchText (Motor Local determinístico em lote)", () => {
  it('1. "amanhã pela manhã meditar, ler e me alongar" -> 3 tarefas amanhã às 08:00', () => {
    const batch = parseLocalBatchText(
      "amanhã pela manhã meditar, ler e me alongar",
      "2026-12-06",
      "auto",
      true,
      REF_DATE
    );

    assert.equal(batch.tarefas.length, 3);
    assert.deepEqual(
      batch.tarefas.map((t) => ({
        titulo: t.titulo,
        data: t.data,
        horario: t.horario,
      })),
      [
        { titulo: "Meditar", data: "2026-12-07", horario: "08:00" },
        { titulo: "Ler", data: "2026-12-07", horario: "08:00" },
        { titulo: "Me alongar", data: "2026-12-07", horario: "08:00" },
      ]
    );
  });

  it('2. "comprar pão e leite amanhã" -> 1 tarefa preservando substantivos', () => {
    const batch = parseLocalBatchText(
      "comprar pão e leite amanhã",
      "2026-12-06",
      "auto",
      true,
      REF_DATE
    );

    assert.equal(batch.tarefas.length, 1);
    assert.equal(batch.tarefas[0].titulo, "Comprar pão e leite");
    assert.equal(batch.tarefas[0].data, "2026-12-07");
  });

  it('3. "comprar pão e leite amanhã e ligar para o João sexta" -> 2 tarefas com datas individuais', () => {
    const batch = parseLocalBatchText(
      "comprar pão e leite amanhã e ligar para o João sexta",
      "2026-12-06",
      "auto",
      true,
      REF_DATE
    );

    assert.equal(batch.tarefas.length, 2);
    assert.equal(batch.tarefas[0].titulo, "Comprar pão e leite");
    assert.equal(batch.tarefas[0].data, "2026-12-07");
    assert.equal(batch.tarefas[1].titulo, "Ligar para o João");
    assert.equal(batch.tarefas[1].data, "2026-12-11"); // Sexta-feira seguinte a domingo 06/12
  });

  it('4. "hoje à noite estudar física, revisar notas e dormir cedo #ifam" -> 3 tarefas hoje 19:00 em #ifam', () => {
    const batch = parseLocalBatchText(
      "hoje à noite estudar física, revisar notas e dormir cedo #ifam",
      "2026-12-06",
      "auto",
      true,
      REF_DATE
    );

    assert.equal(batch.tarefas.length, 3);
    assert.deepEqual(
      batch.tarefas.map((t) => ({
        titulo: t.titulo,
        data: t.data,
        horario: t.horario,
        projeto: t.projeto,
      })),
      [
        {
          titulo: "Estudar física",
          data: "2026-12-06",
          horario: "19:00",
          projeto: "ifam",
        },
        {
          titulo: "Revisar notas",
          data: "2026-12-06",
          horario: "19:00",
          projeto: "ifam",
        },
        {
          titulo: "Dormir cedo",
          data: "2026-12-06",
          horario: "19:00",
          projeto: "ifam",
        },
      ]
    );
  });

  it("herda datas corretamente de cabeçalhos Dia 1: e Dia 2: a partir da data de início", () => {
    const text = [
      "Dia 1:",
      "- Revisar anotações às 9h",
      "- Comprar pão e leite; Separar cadernos",
      "Dia 2 — Prática:",
      "1. Resolver exercícios #ifam p2",
      "2. Ler resumo todo dia 8h",
    ].join("\n");

    const batch = parseLocalBatchText(text, "2026-12-10", "auto", true, REF_DATE);

    assert.equal(batch.tarefas.length, 5);

    assert.equal(batch.tarefas[0].titulo, "Revisar anotações");
    assert.equal(batch.tarefas[0].data, "2026-12-10");
    assert.equal(batch.tarefas[0].horario, "09:00");

    assert.equal(batch.tarefas[1].titulo, "Comprar pão e leite");
    assert.equal(batch.tarefas[1].data, "2026-12-10");

    assert.equal(batch.tarefas[2].titulo, "Separar cadernos");
    assert.equal(batch.tarefas[2].data, "2026-12-10");

    assert.equal(batch.tarefas[3].titulo, "Resolver exercícios");
    assert.equal(batch.tarefas[3].data, "2026-12-11");
    assert.equal(batch.tarefas[3].projeto, "ifam");
    assert.equal(batch.tarefas[3].prioridade, 2);

    assert.equal(batch.tarefas[4].titulo, "Ler resumo");
    assert.equal(batch.tarefas[4].recorrencia, "daily");
    assert.equal(batch.tarefas[4].horario, "08:00");
  });
});

describe("Habits (4 tipos de medição, agendamento semanal e sequência)", () => {
  it("valida catálogo de 32 ícones, 18 cores e mapeamento Seg=0..Dom=6", () => {
    assert.equal(ALL_HABIT_ICONS.length, 32);
    assert.equal(HABIT_COLORS.length, 18);
    // REF_DATE = Domingo 2026-12-06 -> 6; Segunda 2026-12-07 -> 0
    assert.equal(jsDateToHabitDow(new Date(2026, 11, 6)), 6);
    assert.equal(jsDateToHabitDow(new Date(2026, 11, 7)), 0);
  });

  it("avalia conclusão nos 4 tipos (boolean, counter, duration, value) e sequência com dias úteis", () => {
    const baseHabit: Habit = {
      id: "h1",
      name: "Estudar Rust",
      description: null,
      icon: "code",
      color: "#62b882",
      frequency_mode: "weekdays",
      days_of_week: [0, 1, 2, 3, 4], // Seg..Sex
      measure_type: "duration",
      target: 30,
      unit: "min",
      reminder_time: "08:00",
      logs: {
        "2026-12-03": 30, // Qui (feito)
        "2026-12-04": 45, // Sex (feito)
        // Sáb 05/12 e Dom 06/12 fora de days_of_week -> não quebram sequência!
        "2026-12-07": 15, // Seg (parcial: 15/30)
      },
      created_at: "2026-12-01T00:00:00Z",
    };

    assert.equal(isHabitScheduledOn(baseHabit, new Date(2026, 11, 6)), false);
    assert.equal(isHabitScheduledOn(baseHabit, new Date(2026, 11, 7)), true);
    assert.equal(isHabitCompletedOn(baseHabit, "2026-12-04"), true);
    assert.equal(isHabitCompletedOn(baseHabit, "2026-12-07"), false);
    // Na segunda 07/12 (ainda parcial), sequência acumulada de Qui+Sex = 2 dias
    assert.equal(computeHabitStreak(baseHabit, new Date(2026, 11, 7)), 2);

    // Ao completar segunda 07/12 (30/30), sequência sobe para 3 dias
    baseHabit.logs["2026-12-07"] = 30;
    assert.equal(computeHabitStreak(baseHabit, new Date(2026, 11, 7)), 3);
  });
});

describe("timelineOrder (Trava cronológica entre tarefas e hábitos)", () => {
  const mkTask = (id: string, title: string, dueTime: string | null): Task => ({
    id,
    title,
    notes: null,
    due_date: "2026-12-11",
    due_time: dueTime,
    project_id: null,
    priority: 4,
    recurrence: null,
    completed: false,
    completed_at: null,
    subtasks: [],
    created_at: "2026-12-11T00:00:00Z",
  });

  const mkHabit = (
    id: string,
    name: string,
    reminderTime: string | null
  ): Habit => ({
    id,
    name,
    description: null,
    icon: "check",
    color: "#62b882",
    frequency_mode: "daily",
    days_of_week: [0, 1, 2, 3, 4, 5, 6],
    measure_type: "boolean",
    target: 1,
    unit: null,
    reminder_time: reminderTime,
    logs: {},
    created_at: "2026-12-11T00:00:00Z",
  });

  it("extrai horários de tarefas e hábitos e valida ordem não-decrescente", () => {
    const h08 = makeHabitBlock(mkHabit("h1", "Meditar", "08:00"));
    const tNull = makeTaskBlock(mkTask("t1", "Sem hora", null));
    const t10 = makeTaskBlock(mkTask("t2", "Reunião", "10:00"));
    const h10 = makeHabitBlock(mkHabit("h2", "Água", "10:00"));
    const t14 = makeTaskBlock(mkTask("t3", "Revisar", "14:00"));

    assert.equal(getBlockTime(h08), "08:00");
    assert.equal(getBlockTime(tNull), null);
    assert.equal(isChronologicallyValid([h08, tNull, t10, h10, t14]), true);
    assert.equal(isChronologicallyValid([h08, t14, t10]), false);
  });

  it("aplica trava cronológica em canMoveBlock permitindo sem-hora e horários iguais", () => {
    const t08 = makeTaskBlock(mkTask("t1", "Café", "08:00"));
    const u1 = makeHabitBlock(mkHabit("h1", "Ler", null));
    const h10 = makeHabitBlock(mkHabit("h2", "Treinar", "10:00"));
    const t10 = makeTaskBlock(mkTask("t2", "Call", "10:00"));
    const t14 = makeTaskBlock(mkTask("t3", "Estudar", "14:00"));

    const items = [t08, u1, h10, t10, t14];

    // Sem horário pode ir para qualquer lugar (inclusive índice 0 e fim)
    assert.equal(canMoveBlock(items, 1, 0).allowed, true);
    assert.equal(canMoveBlock(items, 1, 4).allowed, true);

    // Horário pode atravessar bloco sem horário (h10 de 2 -> 1)
    assert.equal(canMoveBlock(items, 2, 1).allowed, true);

    // Mesmo horário pode trocar entre si (t10 de 3 -> 2)
    assert.equal(canMoveBlock(items, 3, 2).allowed, true);

    // Bloqueia mover horário posterior (14:00) para cima de anterior (10:00)
    const upBlocked = canMoveBlock(items, 4, 2);
    assert.equal(upBlocked.allowed, false);
    assert.equal(upBlocked.blockedBy?.key, "habit:h2");

    // Bloqueia mover horário anterior (08:00) para baixo de posterior (10:00)
    const downBlocked = canMoveBlock(items, 0, 3);
    assert.equal(downBlocked.allowed, false);
    assert.equal(downBlocked.blockedBy?.key, "task:t2");
  });

  it("normaliza ordem salva, posiciona novos itens com horário e corrige edições inválidas", () => {
    const h08 = makeHabitBlock(mkHabit("h1", "Meditar", "08:00"));
    const u1 = makeTaskBlock(mkTask("t1", "Comprar pão", null));
    const t10 = makeTaskBlock(mkTask("t2", "Reunião", "10:00"));
    const t14 = makeTaskBlock(mkTask("t3", "Estudar", "14:00"));

    // Ordem salva com t10 novo chegando: encaixa após o bloco de 08:00 mantendo ordem cronológica válida
    const normalized = normalizeDailyOrder(
      [t14, t10, u1, h08],
      ["habit:h1", "task:t1", "task:t3"]
    );
    assert.equal(isChronologicallyValid(normalized), true);
    assert.deepEqual(
      normalized.map((b) => b.key),
      ["habit:h1", "task:t2", "task:t1", "task:t3"]
    );

    // Se usuário editou t3 de 14:00 para 07:00 depois de salvar, normalizeDailyOrder repara
    const editedEarly = makeTaskBlock(mkTask("t3", "Estudar", "07:00"));
    const repaired = normalizeDailyOrder(
      [h08, u1, editedEarly],
      ["habit:h1", "task:t1", "task:t3"]
    );
    assert.equal(isChronologicallyValid(repaired), true);
    assert.deepEqual(
      repaired.map((b) => b.key),
      ["task:t3", "task:t1", "habit:h1"]
    );
  });
});

describe("dragMath (Cálculo de índice alvo e deslocamento dos vizinhos)", () => {
  it("calcula offsets de deslocamento para cima, para baixo e neutro", () => {
    assert.deepEqual(computeShiftOffsets(0, 2, [40, 60, 50], 7), [124, -47, -47]);
    assert.deepEqual(computeShiftOffsets(2, 0, [40, 60, 50], 7), [57, 57, -114]);
    assert.deepEqual(computeShiftOffsets(1, 1, [40, 60, 50], 7), [0, 0, 0]);
  });

  it("calcula índice alvo a partir do ponto médio dos blocos", () => {
    const mids = [20, 70, 125];
    assert.equal(computeTargetIndex(10, mids, 0), 0);
    assert.equal(computeTargetIndex(200, mids, 0), 2);
    assert.equal(computeTargetIndex(80, mids, 2), 2);
    assert.equal(computeTargetIndex(50, mids, 1), 1);
  });
});

describe("pomodoroTimer (Timestamps reais, detecção de duração e cálculo de hábito)", () => {
  it("detecta duração em títulos de tarefas sem confundir horário de relógio", () => {
    assert.equal(detectDurationMinutesFromTitle("Revisar capítulo 15min"), 15);
    assert.equal(detectDurationMinutesFromTitle("Estudar 1h30"), 90);
    assert.equal(detectDurationMinutesFromTitle("Ler 2 horas"), 120);
    assert.equal(detectDurationMinutesFromTitle("Comprar pão"), null);
    assert.equal(detectDurationMinutesFromTitle("Reunião às 14h30"), null);
  });

  it("calcula sugestão inteligente para hábito de duração", () => {
    assert.equal(computeHabitFocusMinutes(10, 0), 10);
    assert.equal(computeHabitFocusMinutes(60, 0), 25);
    assert.equal(computeHabitFocusMinutes(60, 45), 15);
  });

  it("rastreia elapsedSeconds reais descontando pausas e dispara conclusão", () => {
    let fakeNow = 1_000_000;
    const completedCalls: number[] = [];
    const ctrl = createPomodoroController({
      nowFn: () => fakeNow,
      onFocusComplete: (_snap, savedMinutes) => {
        completedCalls.push(savedMinutes);
      },
    });

    ctrl.openConfigure(
      {
        kind: "habit",
        id: "h-read",
        title: "Leitura",
        color: "#62b882",
        dateISO: "2026-12-11",
        targetMinutes: 10,
        loggedBefore: 0,
      },
      10
    );
    ctrl.startFocus();

    // Avança 60s -> pausa -> avança 120s pausado (não pode contar!)
    fakeNow += 60_000;
    ctrl.pause();
    fakeNow += 120_000;
    assert.equal(ctrl.getSnapshot().elapsedFocusSeconds, 60);
    assert.equal(formatClockMMSS(ctrl.getSnapshot().remainingSeconds), "09:00");

    // Retoma e encerra antecipadamente salvando 1 min
    ctrl.resume();
    ctrl.finishEarlyAndSave();
    assert.deepEqual(completedCalls, [1]);
    assert.equal(ctrl.getSnapshot().phase, "completed");

    // Novo bloco de 1 min e conclusão natural
    ctrl.startNextBlock(1);
    fakeNow += 60_000;
    ctrl.tick();
    assert.deepEqual(completedCalls, [1, 1]);
    assert.equal(ctrl.getSnapshot().phase, "completed");
    assert.equal(ctrl.getSnapshot().lastSavedMinutes, 1);
  });
});

describe("Daijiro Companion & Foco livre (Sprites 32x32 e status vivo)", () => {
  it("renderiza todas as 5 poses pixel-art com viewBox 32x32", () => {
    const poses: DaijiroPose[] = ["sleeping", "focused", "paused", "break", "happy"];
    for (const pose of poses) {
      const svg = renderDaijiroSpriteSvg(pose);
      assert.ok(svg.includes('viewBox="0 0 32 32"'));
      assert.ok(svg.includes('shape-rendering="crispEdges"'));
      assert.ok(svg.includes(`daijiro-pose-${pose}`));
    }
  });

  it("resolve status vivo e ciclo de Foco livre corretamente", () => {
    let fakeNow = 5_000_000;
    const ctrl = createPomodoroController({ nowFn: () => fakeNow });

    // 1. Ocioso padrão
    let st = resolveDaijiroStatus({
      snap: ctrl.getSnapshot(),
      todayAllDone: false,
      tempMood: null,
    });
    assert.equal(st.pose, "sleeping");
    assert.equal(st.text, "Daijiro cochilando... zzz");

    // 2. Tudo feito hoje
    st = resolveDaijiroStatus({
      snap: ctrl.getSnapshot(),
      todayAllDone: true,
      tempMood: null,
    });
    assert.equal(st.pose, "happy");
    assert.equal(st.text, "Tudo feito por hoje! Daijiro aprova.");

    // 3. Carinho temporário
    st = resolveDaijiroStatus({
      snap: ctrl.getSnapshot(),
      todayAllDone: false,
      tempMood: { pose: "happy", text: "Daijiro ronronou! (=^･ω･^=)" },
    });
    assert.equal(st.pose, "happy");
    assert.equal(st.text, "Daijiro ronronou! (=^･ω･^=)");

    // 4. Foco livre ativo, pausado, concluído e pausa
    ctrl.openConfigure({ kind: "free", id: "free", title: "Foco livre", color: "#e2dfd5" }, 1);
    ctrl.startFocus();
    st = resolveDaijiroStatus({ snap: ctrl.getSnapshot(), todayAllDone: false, tempMood: null });
    assert.equal(st.pose, "focused");
    assert.equal(st.text, "Focando em Foco livre · 01:00");

    ctrl.pause();
    st = resolveDaijiroStatus({ snap: ctrl.getSnapshot(), todayAllDone: false, tempMood: null });
    assert.equal(st.pose, "paused");
    assert.equal(st.text, "Pausado · Foco livre · 01:00");

    ctrl.resume();
    fakeNow += 60_000;
    ctrl.tick();
    assert.equal(ctrl.getSnapshot().phase, "completed");
    st = resolveDaijiroStatus({ snap: ctrl.getSnapshot(), todayAllDone: false, tempMood: null });
    assert.equal(st.pose, "happy");
    assert.equal(st.text, "Ciclo concluído! Daijiro aprova.");

    ctrl.startBreak();
    st = resolveDaijiroStatus({ snap: ctrl.getSnapshot(), todayAllDone: false, tempMood: null });
    assert.equal(st.pose, "break");
    assert.equal(st.text, "Pausa merecida · 05:00");
  });
});

describe("Kanban status normalization (Etapa 2)", () => {
  it("normaliza status de tarefas antigas e em andamento", () => {
    assert.equal(getTaskStatus({ completed: false }), "todo");
    assert.equal(getTaskStatus({ completed: false, status: "todo" }), "todo");
    assert.equal(getTaskStatus({ completed: false, status: "doing" }), "doing");
    assert.equal(getTaskStatus({ completed: true }), "done");
    assert.equal(getTaskStatus({ completed: true, status: "doing" }), "done");
    assert.equal(getTaskStatus({ completed: true, status: "done" }), "done");
  });
});

describe("calendarUtils (Etapa 3 - Grade Mensal)", () => {
  it("constrói grade começando na segunda-feira com vizinhos e marcação de hoje", () => {
    // Dezembro de 2026 começa na terça-feira (dia 1 = Terça -> 1 dia vizinho Seg 30/11)
    const cells = buildMonthGrid(2026, 11, "2026-12-06");
    assert.equal(cells.length, 35);
    assert.equal(cells[0].dateISO, "2026-11-30");
    assert.equal(cells[0].inCurrentMonth, false);
    assert.equal(cells[1].dateISO, "2026-12-01");
    assert.equal(cells[1].inCurrentMonth, true);
    const todayCell = cells.find((c) => c.dateISO === "2026-12-06");
    assert.equal(todayCell?.isToday, true);
  });

  it("navega meses e ajusta dia selecionado ao último dia do mês alvo", () => {
    const jan = shiftMonth(2026, 0, 1); // Fev 2026
    assert.deepEqual(jan, { year: 2026, month: 1 });
    assert.equal(clampSelectedDateToMonth("2026-01-31", jan.year, jan.month), "2026-02-28");
    assert.equal(formatCalendarMonthTitle(2026, 11), "dezembro 2026");
    assert.deepEqual(getDateRelationBadge("2026-12-05", "2026-12-06"), {
      label: "Atrasado",
      kind: "past",
    });
    assert.deepEqual(getDateRelationBadge("2026-12-06", "2026-12-06"), {
      label: "Hoje",
      kind: "today",
    });
    assert.deepEqual(getDateRelationBadge("2026-12-08", "2026-12-06"), {
      label: "Em breve",
      kind: "future",
    });
  });
});

describe("bluePagesSync (Integração Blue Pages)", () => {
  const sampleSync: BluePagesSync = {
    version: 1,
    updated_at: "2026-12-12T15:00:00Z",
    books: {
      "/livros/duna.epub": {
        title: "Duna",
        current_page: 42,
        total_pages: 250,
        percent: 16.8,
        pages_read_today: 12,
        last_read_date: "2026-12-12",
      },
      "/livros/fundacao.epub": {
        title: "Fundação",
        current_page: 200,
        total_pages: 200,
        percent: 100,
        pages_read_today: 8,
        last_read_date: "2026-12-12",
      },
      "/livros/antigo.pdf": {
        title: "Antigo",
        current_page: 10,
        total_pages: 100,
        percent: 10,
        pages_read_today: 10,
        last_read_date: "2026-12-11",
      },
    },
  };

  it("formata progresso e detecta conclusão automática em 100%", () => {
    const duna = getBookProgressForPath(sampleSync, "/livros/duna.epub");
    assert.ok(duna);
    assert.equal(formatBookProgressLabel(duna), "pág. 42 / 250 — 16.8%");

    assert.equal(
      shouldAutoCompleteTaskFromBook(
        { completed: false, book_path: "/livros/duna.epub", book_auto_complete: true },
        sampleSync
      ),
      false
    );
    assert.equal(
      shouldAutoCompleteTaskFromBook(
        { completed: false, book_path: "/livros/fundacao.epub", book_auto_complete: true },
        sampleSync
      ),
      true
    );
  });

  it("soma páginas lidas hoje no modo 'any' e lê livro específico no modo 'book'", () => {
    assert.equal(
      computeHabitPagesFromSync(
        { book_sync_mode: "any", book_path: null },
        sampleSync,
        "2026-12-12"
      ),
      20
    );
    assert.equal(
      computeHabitPagesFromSync(
        { book_sync_mode: "book", book_path: "/livros/duna.epub" },
        sampleSync,
        "2026-12-12"
      ),
      12
    );
    assert.equal(
      computeHabitPagesFromSync(
        { book_sync_mode: "book", book_path: "/livros/antigo.pdf" },
        sampleSync,
        "2026-12-12"
      ),
      0
    );
  });
});

describe("readingGoals (Seção Leituras)", () => {
  const sync: BluePagesSync = {
    version: 1,
    updated_at: "2026-12-12T15:00:00Z",
    books: {
      "/livros/duna.epub": {
        title: "Duna",
        current_page: 42,
        total_pages: 250,
        percent: 16.8,
        pages_read_today: 12,
        last_read_date: "2026-12-12",
      },
      "/livros/ontem.epub": {
        title: "Ontem",
        current_page: 50,
        total_pages: 100,
        percent: 50,
        pages_read_today: 20,
        last_read_date: "2026-12-11",
      },
      "/livros/sem-total.epub": {
        title: "Sem Total",
        current_page: 10,
        total_pages: 0,
        percent: 0,
        pages_read_today: 5,
        last_read_date: "2026-12-12",
      },
      "/livros/concluido-pags.epub": {
        title: "Finalizado por página",
        current_page: 180,
        total_pages: 180,
        percent: 99.5,
        pages_read_today: 10,
        last_read_date: "2026-12-12",
      },
    },
  };

  const todayISO = "2026-12-12"; // Sábado -> Mon=0..Sat=5

  it("formata porcentagem PT-BR e resolve título de fallback", () => {
    assert.equal(formatReadingPercentPtBr(16.8), "16,8%");
    assert.equal(
      getReadingBookTitle(
        {
          book_path: "/livros/meu-livro.epub",
          title: null,
        },
        null
      ),
      "meu-livro.epub"
    );
  });

  it("calcula meta diária recorrente, dias personalizados e virada de dia", () => {
    const dailyGoal: ReadingGoal = {
      id: "g-daily",
      book_path: "/livros/duna.epub",
      title: null,
      goal_type: "daily",
      daily_pages: 12,
      days_of_week: [5, 6], // Sáb e Dom
      deadline: null,
      archived: false,
      created_at: "2026-12-01T00:00:00Z",
    };
    const st = computeReadingGoalStatus(dailyGoal, sync, todayISO);
    assert.equal(st.scheduledToday, true);
    assert.equal(st.pagesReadToday, 12);
    assert.equal(st.todayTarget, 12);
    assert.equal(st.todayGoalMet, true);
    assert.equal(st.totalProgressLabel, "pág. 42 / 250 — 16,8%");

    // Dia não agendado (apenas Seg..Sex)
    const weekdayGoal: ReadingGoal = {
      ...dailyGoal,
      days_of_week: [0, 1, 2, 3, 4],
    };
    const offDay = computeReadingGoalStatus(weekdayGoal, sync, todayISO);
    assert.equal(offDay.scheduledToday, false);
    assert.equal(offDay.todayGoalMet, false);

    // last_read_date diferente de hoje zera pages_read_today
    const yesterdayGoal: ReadingGoal = {
      ...dailyGoal,
      book_path: "/livros/ontem.epub",
      days_of_week: [0, 1, 2, 3, 4, 5, 6],
    };
    const yst = computeReadingGoalStatus(yesterdayGoal, sync, todayISO);
    assert.equal(yst.pagesReadToday, 0);
    assert.equal(yst.todayGoalMet, false);
  });

  it("calcula meta por prazo, trata prazo vencido, total_pages zero e conclusão 100%", () => {
    // Duna: 250 - 42 = 208; 2026-12-12 até 2026-12-21 = 10 dias -> ceil(208/10) = 21
    const deadlineGoal: ReadingGoal = {
      id: "g-dl",
      book_path: "/livros/duna.epub",
      title: null,
      goal_type: "deadline",
      daily_pages: null,
      days_of_week: [],
      deadline: "2026-12-21",
      archived: false,
      created_at: "2026-12-01T00:00:00Z",
    };
    const dl = computeReadingGoalStatus(deadlineGoal, sync, todayISO);
    assert.equal(dl.remainingPages, 208);
    assert.equal(dl.daysRemaining, 10);
    assert.equal(dl.todayTarget, 21);
    assert.equal(dl.isOverdue, false);

    // Prazo vencido
    const overdue = computeReadingGoalStatus(
      { ...deadlineGoal, deadline: "2026-12-10" },
      sync,
      todayISO
    );
    assert.equal(overdue.isOverdue, true);
    assert.equal(overdue.overdueDays, 2);
    assert.equal(overdue.daysRemaining, 1);
    assert.equal(overdue.todayTarget, 208);

    // total_pages = 0 -> sem divisão por zero
    const noTotal = computeReadingGoalStatus(
      { ...deadlineGoal, book_path: "/livros/sem-total.epub" },
      sync,
      todayISO
    );
    assert.equal(noTotal.missingTotalForDeadline, true);
    assert.equal(noTotal.todayTarget, null);
    assert.equal(noTotal.remainingPages, null);

    // current_page >= total_pages -> concluído
    const done = computeReadingGoalStatus(
      { ...deadlineGoal, book_path: "/livros/concluido-pags.epub" },
      sync,
      todayISO
    );
    assert.equal(done.completed, true);
  });
});

describe("daijiroInkSync (Integração Daijiro Ink)", () => {
  it("filtra apenas tarefas pending não processadas e evita duplicatas", () => {
    const processed = new Set<string>(["ink-done"]);
    const raw: InkSyncTask[] = [
      { id: "ink-1", text: "Revisar física amanhã 19h #ifam p1", source_note: "Física.md", status: "pending" },
      { id: "ink-1", text: "Duplicata no lote", status: "pending" },
      { id: "ink-2", text: "Já importada", status: "imported" },
      { id: "ink-done", text: "Processada antes", status: "pending" },
      { id: "ink-empty", text: "   ", status: "pending" },
    ];
    const filtered = filterPendingInkTasks(raw, processed);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, "ink-1");
    assert.equal(formatInkOriginNote(filtered[0].source_note), "origem: Física.md");
    assert.equal(formatInkOriginNote(null), "origem: Daijiro Ink");
    assert.equal(
      formatInkImportToast(["Revisar física"]),
      'Nova tarefa do Daijiro Ink: "Revisar física"'
    );
    assert.equal(
      formatInkImportToast(["A", "B"]),
      "2 novas tarefas importadas do Daijiro Ink."
    );
  });

  it("extrai data, hora, #projeto e prioridade do texto vindo do Daijiro Ink via Motor Local PT-BR", () => {
    const parsed = parseQuickTask("Revisar capítulo 3 amanhã 19h #estudos p1", REF_DATE);
    assert.equal(parsed.title, "Revisar capítulo 3");
    assert.equal(parsed.due_date, "2026-12-07");
    assert.equal(parsed.due_time, "19:00");
    assert.equal(parsed.project_name, "estudos");
    assert.equal(parsed.priority, 1);
  });
});
