import test from "node:test";
import assert from "node:assert/strict";
import { montarMensagens, normalizarBlocos } from "./relatoriosEnvioBlocos.ts";

test("normalizarBlocos mantém um só relatório", () => {
  assert.deepEqual(normalizarBlocos(null), [{ tipo: "relatorio" }]);
  assert.deepEqual(normalizarBlocos([{ tipo: "texto", texto: "oi" }]), [{ tipo: "texto", texto: "oi" }, { tipo: "relatorio" }]);
  const r = normalizarBlocos([{ tipo: "texto", texto: "a" }, { tipo: "relatorio" }, { tipo: "relatorio" }, { tipo: "texto", texto: "b" }]);
  assert.deepEqual(r.map((x) => x.tipo), ["texto", "relatorio", "texto"]);
});

test("montarMensagens: abertura uma vez, depois cada relatório, depois o fecho uma vez", () => {
  const seq = [{ tipo: "imagem" as const, imagem_caminho: "a.png", legenda: "oi" }, { tipo: "relatorio" as const }, { tipo: "texto" as const, texto: "fim" }];
  const m = montarMensagens(seq, ["r1", "r2"]);
  assert.deepEqual(m.map((x) => (x.tipo === "texto" ? x.texto : x.tipo)), ["imagem", "r1", "r2", "fim"]);
  assert.deepEqual(montarMensagens(null, ["r"]), [{ tipo: "texto", texto: "r" }]);
  assert.deepEqual(montarMensagens(seq, []), []);
});
