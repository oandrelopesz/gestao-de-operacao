// node --test tools/relatorios-conferencia/comparar.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { comparar, somarBanco } from "./comparar.mjs";

const L = (campanha, data, m, data_fim = data) => ({ campanha, data, data_fim, m });
test("soma só as linhas diárias do período e pega o alcance da linha fechada", () => {
  const b = somarBanco([L("A", "2026-11-01", { investimento: 10, cliques: 2 }), L("A", "2026-11-02", { investimento: 5.5 }), L("A", "2026-10-31", { investimento: 99 }),
    L("A", "2026-11-01", { alcance: 700, frequencia: 1.5 }, "2026-11-25"), L("A", "2026-11-01", { alcance: 1 }, "2026-11-02")], "2026-11-01", "2026-11-25");
  assert.deepEqual(b.A, { investimento: 15.5, cliques: 2, alcance: 700, frequencia: 1.5 });
});
test("comparar acha diferença, campanha que falta e separa centavos", () => {
  const banco = { A: { investimento: 15.5, cliques: 2, alcance: 700 }, B: { investimento: 3 } };
  const api = { A: { investimento: 15.52, cliques: 3, alcance: 700 }, C: { investimento: 1 } };
  const d = comparar(banco, api);
  assert.deepEqual(d.map((x) => `${x.campanha}.${x.metrica}${x.centavos ? "~" : ""}`).sort(), ["A.cliques", "A.investimento~", "B.investimento", "C.investimento"]);
  assert.equal(d.find((x) => x.campanha === "C").faltaNoBanco, true);
});
