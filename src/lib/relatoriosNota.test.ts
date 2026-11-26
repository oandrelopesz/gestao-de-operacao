import test from "node:test";
import assert from "node:assert/strict";
import { montarNotas } from "./relatoriosNota.ts";

const entrada = {
  cliente: "Cliente Teste", ini: "2026-11-18", fim: "2026-11-24", compIni: "2026-11-11", compFim: "2026-11-17",
  semana: "Saldo reposto na terça\n- Criativo novo", acoes: [],
  plataformas: [
    {
      rede: "meta" as const,
      metricas: ["Investimento", "Impressões", "Cliques", "Resultado", "Custo por resultado"],
      campanhas: [
        { nome: 'Venda "A"', atual: { investimento: 100, impressoes: 5000, cliques: 80, resultados: 10, resultado_tipo: 3 }, anterior: { investimento: 80, impressoes: 4000, cliques: 60, resultados: 8, resultado_tipo: 3 } },
        { nome: "Conversa", atual: { investimento: 50, impressoes: 2000, cliques: 30, resultados: 5, resultado_tipo: 4 }, anterior: null },
      ],
    },
    {
      rede: "google" as const,
      metricas: ["Investimento", "Cliques", "Conversões"],
      campanhas: [{ nome: "C01", atual: { investimento: 300, cliques: 60, conversoes: 6 }, anterior: { investimento: 200, cliques: 50, conversoes: 3 }, desativada: true }],
    },
  ],
};

test("uma nota por plataforma, nome com data de início e marcadores para o agente", () => {
  const notas = montarNotas(entrada, "texto enviado", "2026-11-25");
  assert.deepEqual(notas.map((n) => n.nome), ["2026-11-18 Relatório Meta Ads ({{CLIENTE}})", "2026-11-18 Relatório Google Ads ({{CLIENTE}})"]);
  const m = notas[0].conteudo;
  assert.match(m, /^---\ntipo: relatorio\ncliente: "\[\[\{\{CLIENTE\}\}\]\]"\nplataforma: "Meta Ads"\nperiodo_inicio: 2026-11-18\nperiodo_fim: 2026-11-24\nenviado_em: 2026-11-25\nrelatorio_anterior: "\{\{ANTERIOR\}\}"/);
  assert.match(m, /\n\{\{ANTERIOR_LINHA\}\}\n/);
  assert.match(m, /investimento: 150\n/);
  assert.match(m, /compras: 10\n/);
  assert.match(m, /conversas: 5\n/);
  assert.match(m, /### Venda 'A'\n/); // aspas viram apóstrofo
  assert.match(m, /## Contexto da semana\n- Saldo reposto na terça\n- Criativo novo\n/);
  assert.match(m, /## Relatório enviado\n```text\ntexto enviado\n```\n/);
});

test("Google: campanha desativada marcada e conversões no frontmatter", () => {
  const g = montarNotas(entrada, "x", "2026-11-25")[1].conteudo;
  assert.match(g, /### C01 \(desativada\)/);
  assert.match(g, /conversoes: 6\n/);
  assert.match(g, /compras: \n/); // não se aplica: em branco
});

test("texto com ``` usa cerca maior e semana vazia vira linha padrão", () => {
  const n = montarNotas({ ...entrada, semana: "" }, "a ``` b", "2026-11-25")[0].conteudo;
  assert.match(n, /````text\na ``` b\n````/);
  assert.match(n, /- Sem contexto registrado/);
});

test("com mais de um tipo de resultado, o custo também leva o tipo", () => {
  const m = montarNotas(entrada, "x", "2026-11-25")[0].conteudo;
  assert.match(m, /\| Resultado \(compras\) \|/);
  assert.match(m, /\| Custo por resultado \(compras\) \|/);
  assert.match(m, /\| Custo por resultado \(conversas iniciadas\) \|/);
});

test("próximos passos: seção própria com as recomendações e a frase final; sem elas, usa as ações digitadas; vazio não cria seção", () => {
  const com = montarNotas({ ...entrada, acoes: ["Repor saldo"], recomendacoes: ["Acompanhar as conversas", "Manter o saldo"], fechamento: "Semana firme!" }, "t", "2026-11-25")[0].conteudo;
  assert.match(com, /## Contexto da semana\n[\s\S]*?\n\n## Próximos passos\n- Acompanhar as conversas\n- Manter o saldo\n\nSemana firme!\n\n## Relatório enviado/);
  assert.doesNotMatch(com, /Repor saldo/);
  const acoes = montarNotas({ ...entrada, acoes: ["Repor saldo"] }, "t", "2026-11-25")[0].conteudo;
  assert.match(acoes, /## Próximos passos\n- Repor saldo\n\n## Relatório enviado/);
  assert.doesNotMatch(montarNotas(entrada, "t", "2026-11-25")[0].conteudo, /Próximos passos/);
});

test("os números da nota não mudam com os próximos passos: só a seção nova aparece", () => {
  const semana = montarNotas(entrada, "t", "2026-11-25");
  const ia = montarNotas({ ...entrada, recomendacoes: ["Acompanhar as conversas"], fechamento: "Semana firme!" }, "t", "2026-11-25");
  semana.forEach((n, i) => {
    assert.deepEqual(ia[i].totais, n.totais); // frontmatter e totais idênticos
    assert.equal(ia[i].conteudo.replace(/## Próximos passos\n[\s\S]*?\n\n(?=## Relatório enviado)/, ""), n.conteudo); // tabelas e todo o resto idênticos
  });
});
