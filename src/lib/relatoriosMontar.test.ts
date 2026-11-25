// src/lib/relatoriosMontar.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { montarEntrada } from "./relatoriosMontar.ts";

const dia = (campanha: string, data: string, m: Record<string, number>) => ({ campanha, data, data_fim: data, m });
const periodo = { ini: "2026-11-18", fim: "2026-11-19", compIni: "2026-11-16", compFim: "2026-11-17" };
const semana = { descricao: "x", acoes: [], ajustes: [] as { rede: "google" | "meta" | "tiktok"; valor: number }[] };

test("agrupa por campanha, separa período e comparativo, ordena por investimento", () => {
  const r = montarEntrada({
    cliente: { nome: "C" }, ...periodo, semana,
    plataformas: [{ rede: "google", metricas: ["Investimento"], linhas: [
      dia("Pequena", "2026-11-18", { investimento: 10 }),
      dia("Grande", "2026-11-18", { investimento: 90 }), dia("Grande", "2026-11-19", { investimento: 10 }),
      dia("Grande", "2026-11-17", { investimento: 50 }),
    ] }],
  });
  assert.ok(!("erro" in r));
  if ("erro" in r) return;
  const camps = r.plataformas[0].campanhas;
  assert.deepEqual(camps.map((c) => c.nome), ["Grande", "Pequena"]);
  assert.equal(camps[0].atual.investimento, 100);
  assert.equal(camps[0].anterior?.investimento, 50);
  assert.equal(camps[1].anterior, null);
});

test("ajuste substitui o resultado da plataforma e rateia entre campanhas", () => {
  const r = montarEntrada({
    cliente: { nome: "C" }, ...periodo, semana: { ...semana, ajustes: [{ rede: "google", valor: 8 }] },
    plataformas: [{ rede: "google", metricas: ["Conversões"], linhas: [
      dia("A", "2026-11-18", { investimento: 200, conversoes: 3 }), dia("B", "2026-11-18", { investimento: 100, conversoes: 1 }),
    ] }],
  });
  if ("erro" in r) throw new Error(r.erro);
  assert.equal(r.plataformas[0].campanhas.reduce((s, c) => s + c.atual.conversoes, 0), 8);
});

test("sem template ou sem dados no período volta erro legível", () => {
  const sem = montarEntrada({ cliente: { nome: "Fulano" }, ...periodo, semana, plataformas: [{ rede: "google", metricas: null, linhas: [dia("A", "2026-11-18", { investimento: 1 })] }] });
  assert.deepEqual(sem, { erro: "Fulano: Google Ads sem template de métricas." });
  const vazio = montarEntrada({ cliente: { nome: "Fulano" }, ...periodo, semana, plataformas: [{ rede: "meta", metricas: ["Investimento"], linhas: [dia("A", "2026-10-01", { investimento: 1 })] }] });
  assert.deepEqual(vazio, { erro: "Fulano: Meta Ads sem dados entre 18/11 e 19/11." });
});

test("plataforma sem dados no período não é citada quando outra tem dados", () => {
  const r = montarEntrada({ cliente: { nome: "Fulano" }, ...periodo, semana, plataformas: [
    { rede: "google", metricas: ["Investimento"], linhas: [] },
    { rede: "meta", metricas: ["Investimento"], linhas: [dia("A", "2026-11-18", { investimento: 5 })] },
  ] });
  if ("erro" in r) throw new Error(r.erro);
  assert.deepEqual(r.plataformas.map((p) => p.rede), ["meta"]);
});

test("campanha desativada com dados entra marcada; desativada sem gasto no período fica de fora", () => {
  const r = montarEntrada({
    cliente: { nome: "C" }, ...periodo, semana,
    plataformas: [{ rede: "google", metricas: ["Investimento"], linhas: [
      dia("Ativa", "2026-11-18", { investimento: 50, desativada: 0 }),
      dia("Pausada", "2026-11-18", { investimento: 30, desativada: 1 }),
      dia("Pausada sem gasto", "2026-11-18", { investimento: 0, impressoes: 0, desativada: 1 }),
    ] }],
  });
  if ("erro" in r) throw new Error(r.erro);
  assert.deepEqual(r.plataformas[0].campanhas.map((c) => [c.nome, c.desativada]), [["Ativa", false], ["Pausada", true]]);
});

test("campanha só do período anterior fica sem bloco mas conta no total anterior do resumo", async () => {
  const { gerarRelatorio } = await import("./relatoriosFormato.ts");
  const r = montarEntrada({
    cliente: { nome: "C" }, ...periodo, semana,
    plataformas: [{ rede: "meta", metricas: ["Investimento", "Resultados"], linhas: [
      dia("Atual", "2026-11-18", { investimento: 200, resultados: 10 }), dia("Atual", "2026-11-17", { investimento: 100, resultados: 5 }),
      dia("Velha", "2026-11-16", { investimento: 100, resultados: 5, desativada: 1 }),
    ] }],
  });
  if ("erro" in r) throw new Error(r.erro);
  assert.deepEqual(r.plataformas[0].campanhas.map((c) => c.nome), ["Atual"]);
  const t = gerarRelatorio(r);
  assert.match(t, /Investimento total de R\$ 200,00 em Meta \(\+0%\)/); // anterior = 100 + 100
  assert.match(t, /10 resultados no total \(\+0%\)/);
});
