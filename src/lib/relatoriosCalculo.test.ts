import test from "node:test";
import assert from "node:assert/strict";
import {
  agregar, aplicarAjuste, calcular, consolidar, formatar, METRICAS, ratear, textoVariacao, variacao, type Linha,
} from "./relatoriosCalculo.ts";

const dia = (data: string, m: Record<string, number>): Linha => ({ data, data_fim: data, m });

test("agregar soma as linhas diárias dentro do período e ignora as de fora", () => {
  const linhas = [
    dia("2026-11-17", { investimento: 999, cliques: 99 }),
    dia("2026-11-18", { investimento: 100, cliques: 10, impressoes: 1000 }),
    dia("2026-11-24", { investimento: 50.5, cliques: 5, impressoes: 500 }),
    dia("2026-11-25", { investimento: 999 }),
  ];
  assert.deepEqual(agregar(linhas, "2026-11-18", "2026-11-24"), { investimento: 150.5, cliques: 15, impressoes: 1500 });
});

test("parcela de impressões é média ponderada pelas impressões", () => {
  const linhas = [
    dia("2026-11-18", { impressoes: 100, parcela_impressoes: 80 }),
    dia("2026-11-19", { impressoes: 300, parcela_impressoes: 40 }),
  ];
  const b = agregar(linhas, "2026-11-18", "2026-11-19");
  assert.equal(b.parcela_impressoes, 50); // (80*100 + 40*300) / 400
});

test("orçamento (chave única) fica com o valor do último dia do período", () => {
  const linhas = [dia("2026-11-18", { orcamento: 30 }), dia("2026-11-20", { orcamento: 50 }), dia("2026-11-19", { orcamento: 40 })];
  assert.equal(agregar(linhas, "2026-11-18", "2026-11-24").orcamento, 50);
});

test("linha agregada (CSV sem dia) só vale se cobre exatamente o período", () => {
  const csv: Linha = { data: "2026-11-18", data_fim: "2026-11-24", m: { investimento: 700, alcance: 5000 } };
  assert.deepEqual(agregar([csv], "2026-11-18", "2026-11-24"), { investimento: 700, alcance: 5000 });
  assert.deepEqual(agregar([csv], "2026-11-19", "2026-11-24"), {});
});

test("alcance diário não soma: só vem de linha agregada", () => {
  const linhas = [dia("2026-11-18", { investimento: 10, alcance: 100 }), dia("2026-11-19", { investimento: 10, alcance: 100 })];
  const b = agregar(linhas, "2026-11-18", "2026-11-19");
  assert.equal(b.investimento, 20);
  assert.equal(b.alcance, undefined); // alcance de um dia não representa o período: sem linha fechada fica "sem dado"
});

test("consolidar soma o somável, pondera a parcela e descarta chaves únicas", () => {
  const c = consolidar([
    { investimento: 100, impressoes: 100, parcela_impressoes: 80, alcance: 10 },
    { investimento: 50, impressoes: 300, parcela_impressoes: 40, alcance: 20 },
  ]);
  assert.deepEqual(c, { investimento: 150, impressoes: 400, parcela_impressoes: 50 });
});

test("calcular: razões usam as somas; zero no denominador dá traço; chave ausente é 'faltando'", () => {
  const base = { investimento: 300, cliques: 60, conversoes: 6, impressoes: 3000 };
  assert.deepEqual(calcular(METRICAS.google["CTR"], base), { v: 2, faltando: false });
  assert.deepEqual(calcular(METRICAS.google["Custo por conversão"], base), { v: 50, faltando: false });
  assert.deepEqual(calcular(METRICAS.google["CPM"], base), { v: 100, faltando: false });
  assert.deepEqual(calcular(METRICAS.google["Custo por conversão"], { investimento: 10, conversoes: 0 }), { v: null, faltando: false });
  assert.deepEqual(calcular(METRICAS.meta["Alcance"], base), { v: null, faltando: true });
});

test("seguidores soma os dias do período e as campanhas", () => {
  const l = [{ data: "2026-11-01", m: { seguidores: 3 } }, { data: "2026-11-02", m: { seguidores: 5 } }, { data: "2026-11-03", m: { seguidores: 9 } }];
  assert.equal(agregar(l, "2026-11-01", "2026-11-02").seguidores, 8);
  assert.equal(consolidar([{ seguidores: 8 }, { seguidores: 5 }]).seguidores, 13);
});
test("custo por seguidor é calculado: investimento / seguidores", () => {
  assert.deepEqual(calcular(METRICAS.meta["Custo por seguidor"], { investimento: 200, seguidores: 40 }), { v: 5, faltando: false });
});

test("formatar usa vírgula, R$ e %", () => {
  assert.equal(formatar(313.15, "brl"), "R$ 313,15");
  assert.equal(formatar(1234567, "int"), "1.234.567");
  assert.equal(formatar(10.1, "pct"), "10,10%");
  assert.equal(formatar(2.5, "dec"), "2,50");
  assert.equal(formatar(null, "int"), "—");
});

test("variação em % inteiro, com sinal; sem base de comparação não aparece", () => {
  assert.equal(variacao(150, 100), 50);
  assert.equal(variacao(50, 100), -50);
  assert.equal(variacao(5, 0), null);
  assert.equal(variacao(5, null), null);
  assert.equal(textoVariacao(13.4), " (+13%)");
  assert.equal(textoVariacao(-0.6), " (-1%)");
  assert.equal(textoVariacao(0.2), " (+0%)");
  assert.equal(textoVariacao(null), "");
});

test("ratear distribui o novo total proporcionalmente e fecha a soma", () => {
  assert.deepEqual(ratear({ a: 3, b: 1 }, 6), { a: 5, b: 1 });
  assert.deepEqual(ratear({ a: 2, b: 2 }, 5), { a: 3, b: 2 });
  assert.deepEqual(ratear({ a: 0, b: 0 }, 6), { a: 6, b: 0 });
  assert.deepEqual(ratear({ a: 5 }, 0), { a: 0 });
  assert.deepEqual(ratear({}, 3), {});
});

test("ajuste substitui o total e tudo que depende dele recalcula", () => {
  const camps = { C1: { investimento: 200, conversoes: 3 }, C2: { investimento: 100, conversoes: 1 } };
  const aj = aplicarAjuste(camps, "conversoes", 8);
  assert.equal(aj.C1.conversoes + aj.C2.conversoes, 8);
  const total = consolidar(Object.values(aj));
  assert.equal(total.conversoes, 8);
  assert.equal(calcular(METRICAS.google["Custo por conversão"], total).v, 300 / 8);
  assert.equal(camps.C1.conversoes, 3); // não muda o original
});

test("resultado = alcance: semana usa o da linha fechada, dia único usa o do dia, nunca a soma dos dias", () => {
  const d = (data: string, v: number) => ({ data, m: { investimento: 1, resultados: 0, resultados_periodo: v } });
  const dias = [d("2026-11-01", 100), d("2026-11-02", 90)];
  assert.equal(agregar(dias, "2026-11-01", "2026-11-02").resultados, 0); // sem linha fechada: não inventa soma
  assert.equal(agregar(dias, "2026-11-02", "2026-11-02").resultados, 90);
  const fechada = { data: "2026-11-01", data_fim: "2026-11-02", m: { resultados_periodo: 150 } };
  assert.equal(agregar([...dias, fechada], "2026-11-01", "2026-11-02").resultados, 150);
  assert.equal("resultados_periodo" in agregar([...dias, fechada], "2026-11-01", "2026-11-02"), false);
});
test("alcance do dia não vale para a semana; linha fechada do período vale; dia único usa o do dia", () => {
  const dias = [{ data: "2026-11-01", m: { investimento: 1, alcance: 100, frequencia: 2 } }, { data: "2026-11-02", m: { investimento: 1, alcance: 90, frequencia: 2 } }];
  assert.equal(agregar(dias, "2026-11-01", "2026-11-02").alcance, undefined);
  assert.equal(agregar(dias, "2026-11-02", "2026-11-02").alcance, 90);
  const fechada = { data: "2026-11-01", data_fim: "2026-11-02", m: { alcance: 150, frequencia: 1.3 } };
  const b = agregar([...dias, fechada], "2026-11-01", "2026-11-02");
  assert.deepEqual([b.alcance, b.frequencia, b.investimento], [150, 1.3, 2]);
});
