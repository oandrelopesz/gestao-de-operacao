import test from "node:test";
import assert from "node:assert/strict";
import {
  disparosEntre,
  avisosVisiveis,
  agruparPorHorario,
  validarLembrete,
  descreverRecorrencia,
  type Lembrete,
  type Aviso,
} from "./lembretes.ts";

const base = (over: Partial<Lembrete>): Lembrete => ({
  id: "L1",
  titulo: "Remédio",
  descricao: null,
  tipo: "diario",
  horarios: ["08:00"],
  dias_semana: [],
  dia_mes: null,
  data_inicio: "2026-11-20",
  ativo: true,
  criado_em: "2026-11-01T00:00:00-03:00",
  ...over,
});

// Horário de Brasília (-03:00) como instante
const br = (data: string, hora: string) => `${data}T${hora}:00-03:00`;

test("diário: um disparo por horário, em todos os dias", () => {
  const l = base({ horarios: ["08:00", "20:00"] });
  const r = disparosEntre(l, br("2026-11-22", "00:00"), br("2026-11-23", "23:59"));
  assert.deepEqual(r, [
    new Date(br("2026-11-22", "08:00")).toISOString(),
    new Date(br("2026-11-22", "20:00")).toISOString(),
    new Date(br("2026-11-23", "08:00")).toISOString(),
    new Date(br("2026-11-23", "20:00")).toISOString(),
  ]);
});

test("nada antes da data inicial", () => {
  const l = base({ data_inicio: "2026-11-22" });
  assert.deepEqual(disparosEntre(l, br("2026-11-20", "00:00"), br("2026-11-21", "23:59")), []);
});

test("semanal: só nos dias escolhidos (0 = domingo, 1 = segunda)", () => {
  // 2026-11-23 é segunda, 2026-11-26 é quinta
  const l = base({ tipo: "semanal", dias_semana: [1, 4], horarios: ["10:00"] });
  const r = disparosEntre(l, br("2026-11-22", "00:00"), br("2026-11-27", "23:59"));
  assert.deepEqual(r, [
    new Date(br("2026-11-23", "10:00")).toISOString(),
    new Date(br("2026-11-26", "10:00")).toISOString(),
  ]);
});

test("dia sim, dia não: conta a partir da data inicial", () => {
  const l = base({ tipo: "dia_sim_dia_nao", data_inicio: "2026-11-20", horarios: ["09:00"] });
  const r = disparosEntre(l, br("2026-11-20", "00:00"), br("2026-11-24", "23:59"));
  // dias 20, 22, 24 (dia sim). 09:00 BRT = 12:00 UTC, mesmo dia
  assert.deepEqual(r, [
    new Date(br("2026-11-20", "09:00")).toISOString(),
    new Date(br("2026-11-22", "09:00")).toISOString(),
    new Date(br("2026-11-24", "09:00")).toISOString(),
  ]);
});

test("mensal: mesmo dia do mês, pulando meses sem esse dia", () => {
  const l = base({ tipo: "mensal", dia_mes: 31, data_inicio: "2026-01-01", horarios: ["09:00"] });
  // fevereiro não tem 31: não dispara; janeiro e março sim
  const r = disparosEntre(l, br("2026-01-01", "00:00"), br("2026-03-31", "23:59"));
  assert.deepEqual(r, [
    new Date(br("2026-01-31", "09:00")).toISOString(),
    new Date(br("2026-03-31", "09:00")).toISOString(),
  ]);
});

test("pontual: uma vez só, no dia e horário", () => {
  const l = base({ tipo: "pontual", data_inicio: "2026-11-25", horarios: ["15:30"] });
  const r = disparosEntre(l, br("2026-11-20", "00:00"), br("2026-11-30", "23:59"));
  assert.deepEqual(r, [new Date(br("2026-11-25", "15:30")).toISOString()]);
});

test("inativo não dispara", () => {
  assert.deepEqual(disparosEntre(base({ ativo: false }), br("2026-11-22", "00:00"), br("2026-11-22", "23:59")), []);
});

test("janela respeita os limites exatos (início e fim inclusos)", () => {
  const l = base({ horarios: ["08:00"] });
  const r = disparosEntre(l, br("2026-11-22", "08:00"), br("2026-11-22", "08:00"));
  assert.deepEqual(r, [new Date(br("2026-11-22", "08:00")).toISOString()]);
});

test("avisosVisiveis: pendente e vencido; some se confirmado; adiado só volta depois do prazo", () => {
  const agora = br("2026-11-22", "09:00");
  const av = (id: string, disparo: string, extra: Partial<Aviso> = {}): Aviso => ({
    id,
    lembrete_id: "L1",
    disparo_em: new Date(br("2026-11-22", disparo)).toISOString(),
    confirmado_em: null,
    adiado_ate: null,
    ...extra,
  });
  const avisos = [
    av("a", "08:00"), // vencido, pendente: entra
    av("b", "08:30", { confirmado_em: "2026-11-22T11:31:00Z" }), // confirmado: sai
    av("c", "09:30"), // ainda não venceu: sai
    av("d", "08:10", { adiado_ate: new Date(br("2026-11-22", "09:15")).toISOString() }), // adiado: sai
    av("e", "08:20", { adiado_ate: new Date(br("2026-11-22", "08:50")).toISOString() }), // adiado, prazo já passou: entra
  ];
  assert.deepEqual(avisosVisiveis(avisos, agora).map((a) => a.id), ["a", "e"]);
});

test("agruparPorHorario junta avisos do mesmo horário e ordena por horário", () => {
  const h1 = new Date(br("2026-11-22", "08:00")).toISOString();
  const h2 = new Date(br("2026-11-22", "20:00")).toISOString();
  const avisos: Aviso[] = [
    { id: "x", lembrete_id: "L2", disparo_em: h2, confirmado_em: null, adiado_ate: null },
    { id: "y", lembrete_id: "L1", disparo_em: h1, confirmado_em: null, adiado_ate: null },
    { id: "z", lembrete_id: "L3", disparo_em: h1, confirmado_em: null, adiado_ate: null },
  ];
  const g = agruparPorHorario(avisos);
  assert.deepEqual(g.map((x) => x.horario), [h1, h2]);
  assert.deepEqual(g[0].avisos.map((a) => a.id), ["y", "z"]);
});

test("validarLembrete: exige título, horário válido e os campos do tipo", () => {
  const ok = { titulo: "Remédio", descricao: "", tipo: "diario", horarios: ["08:00"], dias_semana: [], dia_mes: null, data_inicio: "2026-11-22" };
  assert.equal(validarLembrete(ok as any), null);
  assert.ok(validarLembrete({ ...ok, titulo: "  " } as any));
  assert.ok(validarLembrete({ ...ok, horarios: [] } as any));
  assert.ok(validarLembrete({ ...ok, horarios: ["25:00"] } as any));
  assert.ok(validarLembrete({ ...ok, horarios: ["08:00", "08:00"] } as any));
  assert.ok(validarLembrete({ ...ok, tipo: "semanal", dias_semana: [] } as any));
  assert.ok(validarLembrete({ ...ok, tipo: "mensal", dia_mes: 0 } as any));
  assert.ok(validarLembrete({ ...ok, tipo: "pontual", horarios: ["08:00", "09:00"] } as any));
  assert.ok(validarLembrete({ ...ok, data_inicio: "" } as any));
});

test("descreverRecorrencia", () => {
  assert.equal(descreverRecorrencia(base({ horarios: ["08:00", "20:00"] })), "Todo dia às 08:00 e 20:00");
  assert.equal(descreverRecorrencia(base({ tipo: "semanal", dias_semana: [1, 4], horarios: ["10:00"] })), "Seg e Qui às 10:00");
  assert.equal(descreverRecorrencia(base({ tipo: "dia_sim_dia_nao", data_inicio: "2026-11-22", horarios: ["09:00"] })), "Dia sim, dia não às 09:00 (desde 22/11/2026)");
  assert.equal(descreverRecorrencia(base({ tipo: "mensal", dia_mes: 5, horarios: ["09:00"] })), "Todo dia 5 às 09:00");
  assert.equal(descreverRecorrencia(base({ tipo: "pontual", data_inicio: "2026-11-25", horarios: ["15:30"] })), "Uma vez em 25/11/2026 às 15:30");
});
