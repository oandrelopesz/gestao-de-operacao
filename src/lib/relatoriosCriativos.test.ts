import { test } from "node:test";
import assert from "node:assert/strict";
import { topCriativos } from "./relatoriosMontar.ts";
import { gerarRelatorio } from "./relatoriosFormato.ts";

const a = (anuncio_id: string, data: string, investimento: number, leads: number, campanha = "C1") => ({ campanha, anuncio_id, anuncio: `Ad ${anuncio_id}`, data, investimento, leads });

test("top 3 por leads, soma dias, ignora sem lead, fora do período e outra campanha", () => {
  const r = topCriativos([a("1", "2026-11-21", 10, 2), a("1", "2026-11-22", 10, 3), a("2", "2026-11-21", 50, 4), a("3", "2026-11-21", 5, 4), a("4", "2026-11-21", 9, 1), a("5", "2026-11-21", 99, 0), { ...a("9", "2026-11-22", 10, 2), anuncio: "Ad 4" },
    a("6", "2026-11-10", 1, 50), a("7", "2026-11-21", 1, 50, "C2")], "C1", "2026-11-21", "2026-11-27");
  assert.deepEqual(r.map((k) => k.nome), ["Ad 1", "Ad 3", "Ad 2"]); // 5 leads; 4 leads com menor gasto; 4 leads (Ad 4 tem 3 somando o duplicado)
  assert.equal(r.find((k) => k.nome === "Ad 4"), undefined);
  assert.equal(r[0].investimento, 20);
});

test("texto: investimento, CPL e leads embaixo da campanha", () => {
  const base = { investimento: 100, impressoes: 1000, cliques: 10, resultados: 5, leads: 5, resultado_tipo: 5 };
  const t = gerarRelatorio({ cliente: "X", ini: "2026-11-21", fim: "2026-11-27", compIni: "2026-11-14", compFim: "2026-11-20", semana: "", acoes: [],
    plataformas: [{ rede: "meta", metricas: ["Investimento"], campanhas: [{ nome: "C1", atual: base, anterior: null, criativos: [{ nome: "Ad 1", investimento: 20, leads: 5 }] }] }] } as never);
  assert.match(t, /Melhores criativos\n1\. Ad 1 – R\$\s?20,00 investidos, CPL R\$\s?4,00, 5 leads/);
});
