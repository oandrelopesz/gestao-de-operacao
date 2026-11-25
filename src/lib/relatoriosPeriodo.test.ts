import test from "node:test";
import assert from "node:assert/strict";
import { addMeses, comparativo, dd, intervaloAtalho, janelasDoSincronizar, segundaDe } from "./relatoriosPeriodo.ts";

const HOJE = "2026-11-24"; // terça

test("atalhos", () => {
  assert.deepEqual(intervaloAtalho("Hoje", HOJE), [HOJE, HOJE]);
  assert.deepEqual(intervaloAtalho("Ontem", HOJE), ["2026-11-23", "2026-11-23"]);
  assert.deepEqual(intervaloAtalho("Hoje e ontem", HOJE), ["2026-11-23", HOJE]);
  assert.deepEqual(intervaloAtalho("Últimos 7 dias", HOJE), ["2026-11-17", "2026-11-23"]);
  assert.deepEqual(intervaloAtalho("Últimos 30 dias", HOJE), ["2026-10-25", "2026-11-23"]);
  assert.deepEqual(intervaloAtalho("Este mês", HOJE), ["2026-11-01", HOJE]);
  assert.deepEqual(intervaloAtalho("Mês passado", HOJE), ["2026-10-01", "2026-10-31"]);
  assert.deepEqual(intervaloAtalho("Mês passado", "2026-01-15"), ["2025-12-01", "2025-12-31"]);
});

test("comparativos", () => {
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Período anterior equivalente"), ["2026-11-11", "2026-11-17"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Semana anterior"), ["2026-11-11", "2026-11-17"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Mês anterior"), ["2026-10-18", "2026-10-24"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Escolher datas", ["2026-11-01", "2026-11-07"]), ["2026-11-01", "2026-11-07"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Escolher datas"), ["2026-11-11", "2026-11-17"]); // sem datas cai no equivalente
});

test("mês anterior respeita o fim do mês", () => {
  assert.equal(addMeses("2026-03-31", -1), "2026-02-28");
  assert.equal(addMeses("2026-01-31", -2), "2025-11-30");
});

test("segunda-feira da semana", () => {
  assert.equal(segundaDe("2026-11-24"), "2026-11-23"); // terça
  assert.equal(segundaDe("2026-11-23"), "2026-11-23"); // segunda
  assert.equal(segundaDe("2026-11-29"), "2026-11-23"); // domingo
});

test("janelas do Sincronizar cobrem período + comparação, até hoje, em blocos de 31 dias", () => {
  assert.deepEqual(janelasDoSincronizar([["2026-10-01", "2026-10-31"], ["2026-08-31", "2026-09-30"]], "2026-11-25"),
    [["2026-08-31", "2026-09-30"], ["2026-10-01", "2026-10-31"]]);
  assert.deepEqual(janelasDoSincronizar([["2026-11-17", "2026-11-23"], ["2026-11-10", "2026-11-16"]], "2026-11-25"), [["2026-11-10", "2026-11-23"]]);
  assert.deepEqual(janelasDoSincronizar([["2026-11-01", "2026-11-25"], ["2026-10-07", "2026-10-31"]], "2026-11-25"),
    [["2026-10-07", "2026-11-06"], ["2026-11-07", "2026-11-25"]]); // inclui hoje, nunca passa dele
  assert.deepEqual(janelasDoSincronizar([["2026-11-25", "2026-11-25"]], "2026-11-25"), [["2026-11-25", "2026-11-25"]]);
  assert.deepEqual(janelasDoSincronizar([["2026-11-26", "2026-11-27"]], "2026-11-25"), []); // futuro: nada
});

test("dd",() => assert.equal(dd("2026-11-24"), "24/11"));
