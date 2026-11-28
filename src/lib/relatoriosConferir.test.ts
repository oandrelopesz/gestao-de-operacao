import { describe, expect, it } from "vitest";
import { divergencias, somarBanco } from "./relatoriosConferir";

describe("conferência da Meta", () => {
  const linhas = [
    { campanha: "A", data: "2026-11-20", data_fim: "2026-11-20", m: { investimento: 10.01, cliques: 5 } },
    { campanha: "A", data: "2026-11-21", data_fim: "2026-11-21", m: { investimento: 5, cliques: 5 } },
    { campanha: "A", data: "2026-11-20", data_fim: "2026-11-26", m: { alcance: 900 } },
  ];
  it("soma o dia a dia e pega o alcance da linha fechada", () => {
    expect(somarBanco(linhas, "2026-11-20", "2026-11-26")).toEqual({ A: { investimento: 15.01, cliques: 10, alcance: 900 } });
  });
  it("ignora centavos e acusa diferença real", () => {
    const b = somarBanco(linhas, "2026-11-20", "2026-11-26");
    expect(divergencias(b, { A: { investimento: 15, cliques: 10, alcance: 900 } }, {})).toEqual([]);
    expect(divergencias(b, { A: { investimento: 20, cliques: 10, alcance: 900 } }, {})).toEqual([{ campanha: "A", metrica: "investimento", banco: 15.01, api: 20 }]);
  });
  it("acusa campanha que só a Meta tem", () => {
    expect(divergencias({}, { B: { cliques: 7 } }, {})).toEqual([{ campanha: "B", metrica: "cliques", banco: 0, api: 7 }]);
  });
});
