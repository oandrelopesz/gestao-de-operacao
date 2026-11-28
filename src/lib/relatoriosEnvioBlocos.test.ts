import test from "node:test";
import assert from "node:assert/strict";
import { normalizarBlocos } from "./relatoriosEnvioBlocos.ts";

test("normalizarBlocos mantém um só relatório", () => {
  assert.deepEqual(normalizarBlocos(null), [{ tipo: "relatorio" }]);
  assert.deepEqual(normalizarBlocos([{ tipo: "texto", texto: "oi" }]), [{ tipo: "texto", texto: "oi" }, { tipo: "relatorio" }]);
  const r = normalizarBlocos([{ tipo: "texto", texto: "a" }, { tipo: "relatorio" }, { tipo: "relatorio" }, { tipo: "texto", texto: "b" }]);
  assert.deepEqual(r.map((x) => x.tipo), ["texto", "relatorio", "texto"]);
});
