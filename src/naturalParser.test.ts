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
import type { Habit } from "./types.ts";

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
