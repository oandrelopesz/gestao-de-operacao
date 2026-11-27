import test from "node:test";
import assert from "node:assert/strict";
import { gerarRelatorio, marcaNumeros } from "./relatoriosFormato.ts";

const base = {
  cliente: "Cliente Teste", ini: "2026-11-18", fim: "2026-11-24", compIni: "2026-11-11", compFim: "2026-11-17",
  semana: "Saldo reposto na terça", acoes: ["Repor saldo do Google"],
};

test("resultados de tipos diferentes não se somam: compra, clique no link e alcance viram linhas separadas", () => {
  const meta = (nome: string, tipo: number, resultados: number, investimento: number) => ({
    nome, atual: { investimento, resultados, resultado_tipo: tipo }, anterior: null,
  });
  const texto = gerarRelatorio({
    ...base, acoes: [], semana: "",
    plataformas: [{
      rede: "meta", metricas: ["Resultado", "Custo por resultado", "Investimento"],
      campanhas: [meta("Venda", 3, 64, 2500), meta("iFood", 2, 1541, 618), meta("Marca", 1, 18396, 31.13)],
    }],
  });
  assert.match(texto, /Resultado \(compras\): 64/);
  assert.match(texto, /Custo por 1\.000 contas alcançadas: R\$ 1,69/); // 31,13 / 18.396 * 1000, como o Gerenciador
  assert.match(texto, /- Compras: 64 no período, custo por resultado de R\$ 39,06/);
  assert.match(texto, /- Cliques no link: 1\.541 no período, custo por resultado de R\$ 0,40/);
  assert.match(texto, /- Contas alcançadas: 18\.396 no período, custo por 1\.000 contas alcançadas de R\$ 1,69/);
  assert.doesNotMatch(texto, /20\.001|custo médio/); // nunca a soma de tipos diferentes
});

test("relatório do Google com uma campanha, análise, resumo, contexto e ações", () => {
  const texto = gerarRelatorio({
    ...base,
    plataformas: [{
      rede: "google",
      metricas: ["Investimento", "Cliques", "Conversões", "Custo por conversão"],
      campanhas: [{ nome: "C01", atual: { investimento: 300, cliques: 60, conversoes: 6 }, anterior: { investimento: 200, cliques: 50, conversoes: 3 } }],
    }],
  });
  assert.equal(texto, `📊 Cliente Teste – Relatório Semanal
📆 18/11 a 24/11
📍 Google Ads
🔁 Comparativo com 11/11 a 17/11

——————————

🟢 GOOGLE ADS

🔹 C01
Investimento: R$ 300,00 (+50%)
Cliques: 60 (+20%)
Conversões: 6 (+100%)
Custo por conversão: R$ 50,00 (-25%)

📌 Análise
- 6 resultados no período (+100%), com custo por resultado de R$ 50,00 (-25%)

——————————

🎯 Resumo Estratégico
- Investimento total de R$ 300,00 em Google (+50%)
- 6 resultados no total (+100%), custo médio de R$ 50,00 por resultado (-25%)

🗒️ Contexto da semana
- Saldo reposto na terça

🧭 Recomendações e Próximos Passos
- Repor saldo do Google`);
});

test("duas plataformas: um bloco por campanha, nada soma entre campanhas, resumo soma tudo", () => {
  const texto = gerarRelatorio({
    ...base, semana: "", acoes: [],
    plataformas: [
      { rede: "google", metricas: ["Investimento"], campanhas: [
        { nome: "G1", atual: { investimento: 100, conversoes: 2 }, anterior: null },
        { nome: "G2", atual: { investimento: 50, conversoes: 1 }, anterior: null },
      ] },
      { rede: "meta", metricas: ["Investimento", "Alcance", "Resultado"], campanhas: [
        { nome: "M1", atual: { investimento: 150, resultados: 3 }, anterior: null },
      ] },
    ],
  });
  assert.match(texto, /📍 Google Ads e Meta Ads/);
  assert.match(texto, /🔹 G1\nInvestimento: R\$ 100,00\n/);
  assert.match(texto, /🔹 G2\nInvestimento: R\$ 50,00\n/);
  assert.match(texto, /Alcance: sem dado\nResultado: 3\n/);
  assert.match(texto, /- Investimento total de R\$ 300,00 entre Google e Meta\n/);
  assert.match(texto, /- 6 resultados no total, custo médio de R\$ 50,00 por resultado/);
  assert.doesNotMatch(texto, /Contexto da semana|Recomendações/); // vazios não aparecem
});

test("plural e métrica desconhecida do template", () => {
  const texto = gerarRelatorio({
    ...base, semana: "", acoes: [],
    plataformas: [{ rede: "google", metricas: ["Métrica que não existe"], campanhas: [{ nome: "C", atual: { investimento: 10, conversoes: 1 }, anterior: null }] }],
  });
  assert.match(texto, /Métrica que não existe: sem dado/);
  assert.match(texto, /- 1 resultado no período, com custo por resultado de R\$ 10,00/);
});

test("campanha desativada leva o emoji e o aviso ao lado do nome; as ativas não", () => {
  const texto = gerarRelatorio({
    ...base, semana: "", acoes: [],
    plataformas: [{ rede: "meta", metricas: ["Investimento"], campanhas: [
      { nome: "Ativa", atual: { investimento: 10 }, anterior: null },
      { nome: "Antiga", atual: { investimento: 5 }, anterior: null, desativada: true },
    ] }],
  });
  assert.match(texto, /🔹 Ativa\nInvestimento/);
  assert.match(texto, /🔹 Antiga ⏸️ \(desativada\)\nInvestimento/);
});

test("recomendações da IA substituem as ações digitadas e a frase final fecha o relatório", () => {
  const plataformas = [{ rede: "google" as const, metricas: ["Investimento"], campanhas: [{ nome: "C", atual: { investimento: 10 }, anterior: null }] }];
  const com = gerarRelatorio({ ...base, plataformas, recomendacoes: ["Acompanhar as conversas"], fechamento: "Semana firme!" });
  assert.match(com, /🧭 Recomendações e Próximos Passos\n- Acompanhar as conversas\n\nSemana firme!$/);
  assert.doesNotMatch(com, /Repor saldo do Google/);
  assert.doesNotMatch(gerarRelatorio({ ...base, plataformas, acoes: [], fechamento: "Sozinha" }), /Sozinha/); // sem tópicos, sem frase
});

test("os números do relatório não mudam com recomendações da IA: só a seção de próximos passos troca", () => {
  const plataformas = [{ rede: "google" as const, metricas: ["Investimento", "Cliques", "Conversões"], campanhas: [{ nome: "C", atual: { investimento: 300, cliques: 60, conversoes: 6 }, anterior: { investimento: 200, cliques: 50, conversoes: 3 } }] }];
  const sem = gerarRelatorio({ ...base, plataformas });
  const com = gerarRelatorio({ ...base, plataformas, recomendacoes: ["Acompanhar as conversas"], fechamento: "Semana firme!" });
  const antes = (t: string) => t.split("🧭 Recomendações e Próximos Passos")[0];
  assert.equal(antes(com), antes(sem)); // tudo acima da seção é idêntico: métricas, variações, resumo
  assert.notEqual(com, sem);
});

test("marca dos números: muda com os números, não com contexto, ações ou recomendações", () => {
  const plataformas = [{ rede: "meta" as const, metricas: ["Resultado", "Investimento"], campanhas: [{ nome: "C", atual: { investimento: 243.4, resultados: 30, resultado_tipo: 1 }, anterior: { investimento: 200, resultados: 35, resultado_tipo: 1 } }] }];
  const m = marcaNumeros({ ...base, plataformas });
  assert.equal(marcaNumeros({ ...base, plataformas, semana: "Outro texto", acoes: ["Outra ação"], recomendacoes: ["Rec"], fechamento: "Fim" }), m);
  const outro = [{ ...plataformas[0], campanhas: [{ ...plataformas[0].campanhas[0], atual: { investimento: 243.4, resultados: 35, resultado_tipo: 1 } }] }];
  assert.notEqual(marcaNumeros({ ...base, plataformas: outro }), m); // sync trouxe outro número
  assert.notEqual(marcaNumeros({ ...base, plataformas, fim: "2026-11-25" }), m); // outro período
});
