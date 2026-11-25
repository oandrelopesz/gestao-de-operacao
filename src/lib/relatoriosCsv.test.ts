import test from "node:test";
import assert from "node:assert/strict";
import { lerCsvRelatorio, numero } from "./relatoriosCsv.ts";

test("numero: formatos brasileiro e americano", () => {
  assert.equal(numero("R$ 1.234,56"), 1234.56);
  assert.equal(numero("313.15"), 313.15);
  assert.equal(numero("1.234"), 1234); // milhar sem decimais
  assert.equal(numero("10,10%"), 10.1);
  assert.equal(numero(""), null);
  assert.equal(numero("-"), null);
});

const META_DIARIO = [
  "Dia,Nome da campanha,Valor usado (BRL),Impressões,Alcance,Cliques no link,Resultados,Coluna estranha",
  "2026-11-18,Leads A,100.50,1000,800,20,3,x",
  "2026-11-19,Leads A,50,500,400,10,1,x",
  "2026-11-19,,9,9,9,9,9,x",
  "2026-11-19,Total,9,9,9,9,9,x",
].join("\n");

test("Meta com coluna de dia: linhas diárias, sem alcance (não soma), lê só o que tem alias", () => {
  const r = lerCsvRelatorio(META_DIARIO, "meta");
  assert.equal(r.linhas.length, 2);
  assert.deepEqual(r.linhas[0], { campanha: "Leads A", data: "2026-11-18", data_fim: null, m: { investimento: 100.5, impressoes: 1000, cliques_link: 20, resultados: 3 } });
  assert.deepEqual(r.ignoradas, ["Coluna estranha"]);
  assert.ok(r.lidas.includes("alcance")); // alcance foi lido do arquivo, mas descartado das linhas diárias
});

test("CSV sem coluna de dia pede o período e guarda linha de período fechado (com alcance)", () => {
  const csv = "Nome da campanha;Valor usado (BRL);Alcance;Frequência\nLeads A;\"1.000,50\";5000;1,4\n";
  assert.throws(() => lerCsvRelatorio(csv, "meta"), /período/);
  const r = lerCsvRelatorio(csv, "meta", ["2026-11-18", "2026-11-24"]);
  assert.deepEqual(r.linhas, [{ campanha: "Leads A", data: "2026-11-18", data_fim: "2026-11-24", m: { investimento: 1000.5, alcance: 5000, frequencia: 1.4 } }]);
});

test("linhas repetidas da mesma campanha e dia (conjuntos) são somadas", () => {
  const csv = "Dia,Nome da campanha,Valor usado (BRL),Resultados\n2026-11-18,A,10,1\n2026-11-18,A,5,2\n";
  assert.deepEqual(lerCsvRelatorio(csv, "meta").linhas[0].m, { investimento: 15, resultados: 3 });
});

test("TikTok em inglês e data brasileira", () => {
  const csv = "By Day,Campaign name,Cost,Impressions,Clicks,Results\n18/11/2026,T1,20,2000,40,2\n";
  const r = lerCsvRelatorio(csv, "tiktok");
  assert.deepEqual(r.linhas[0], { campanha: "T1", data: "2026-11-18", data_fim: null, m: { investimento: 20, impressoes: 2000, cliques: 40, resultados: 2 } });
});

test("sem coluna de campanha dá erro claro", () => {
  assert.throws(() => lerCsvRelatorio("Dia,Valor usado\n2026-11-18,1", "meta"), /campanha/);
});

test("coluna de status marca a campanha desativada; texto ambíguo é ignorado", () => {
  const csv = "Dia,Nome da campanha,Veiculação da campanha,Valor usado (BRL)\n2026-11-18,A,Active,10\n2026-11-18,B,Inactive,5\n2026-11-18,C,not_delivering,3\n";
  const r = lerCsvRelatorio(csv, "meta");
  assert.equal(r.linhas[0].m.desativada, 0);
  assert.equal(r.linhas[1].m.desativada, 1);
  assert.equal("desativada" in r.linhas[2].m, false);
  assert.ok(r.lidas.includes("status"));
  assert.ok(!r.ignoradas.includes("Veiculação da campanha"));
});
