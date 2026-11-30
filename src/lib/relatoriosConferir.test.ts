import test from "node:test";
import assert from "node:assert/strict";
import { divergencias, somarBanco } from "./relatoriosConferir.ts";

const linhas = [
  { campanha: "A", data: "2026-11-20", data_fim: "2026-11-20", m: { investimento: 10.01, cliques: 5 } },
  { campanha: "A", data: "2026-11-21", data_fim: "2026-11-21", m: { investimento: 5, cliques: 5 } },
  { campanha: "A", data: "2026-11-20", data_fim: "2026-11-26", m: { alcance: 900 } },
];

test("conferência da Meta: soma o dia a dia e pega o alcance da linha fechada", () => {
  assert.deepEqual(somarBanco(linhas, "2026-11-20", "2026-11-26"), { A: { investimento: 15.01, cliques: 10, alcance: 900 } });
});
test("conferência da Meta: ignora centavos e acusa diferença real", () => {
  const b = somarBanco(linhas, "2026-11-20", "2026-11-26");
  assert.deepEqual(divergencias(b, { A: { investimento: 15, cliques: 10, alcance: 900 } }, {}), []);
  assert.deepEqual(divergencias(b, { A: { investimento: 20, cliques: 10, alcance: 900 } }, {}), [{ campanha: "A", metrica: "investimento", banco: 15.01, api: 20 }]);
});
test("conferência da Meta: acusa campanha que só a Meta tem", () => {
  assert.deepEqual(divergencias({}, { B: { cliques: 7 } }, {}), [{ campanha: "B", metrica: "cliques", banco: 0, api: 7 }]);
});
