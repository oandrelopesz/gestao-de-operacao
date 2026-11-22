import { test } from "node:test";
import assert from "node:assert/strict";
import { moverNaOrdem, ordemPersonalizadaDe, ordenarCursos, type CursoOrdenavel } from "./cursosOrdem.ts";

const c = (id: string, nome: string, created_at: string | null, ordem_materiais: number | null = null): CursoOrdenavel =>
  ({ id, nome, created_at, ordem_materiais, em_andamento: false });

test("alfabetica ignora acento e maiuscula", () => {
  const r = ordenarCursos([c("1", "zeta", null), c("2", "Ágata", null), c("3", "beta", null)], "alfabetica");
  assert.deepEqual(r.map((x) => x.id), ["2", "3", "1"]);
});

test("adicao: created_at crescente, nulo por ultimo", () => {
  const r = ordenarCursos([c("1", "a", null), c("2", "b", "2026-02-01"), c("3", "c", "2026-01-01")], "adicao");
  assert.deepEqual(r.map((x) => x.id), ["3", "2", "1"]);
});

test("personalizada respeita ordem e poe sem valor no fim por nome", () => {
  const r = ordenarCursos([c("1", "z", null), c("2", "b", null, 1), c("3", "a", null, 0), c("4", "m", null)], "personalizada");
  assert.deepEqual(r.map((x) => x.id), ["3", "2", "4", "1"]);
});

test("nao muta a entrada", () => {
  const e = [c("1", "b", null), c("2", "a", null)];
  ordenarCursos(e, "alfabetica");
  assert.deepEqual(e.map((x) => x.id), ["1", "2"]);
});

test("moverNaOrdem para frente e para tras", () => {
  assert.deepEqual(moverNaOrdem(["a", "b", "c", "d"], "a", "c"), ["b", "c", "a", "d"]);
  assert.deepEqual(moverNaOrdem(["a", "b", "c", "d"], "d", "b"), ["a", "d", "b", "c"]);
});

test("moverNaOrdem ignora ids desconhecidos e nao muta", () => {
  const e = ["a", "b"];
  assert.deepEqual(moverNaOrdem(e, "x", "a"), ["a", "b"]);
  assert.deepEqual(moverNaOrdem(e, "a", "x"), ["a", "b"]);
  assert.deepEqual(e, ["a", "b"]);
});

test("ordemPersonalizadaDe", () => {
  assert.deepEqual(ordemPersonalizadaDe([c("1", "b", null, 1), c("2", "a", null, 0)]), ["2", "1"]);
});
