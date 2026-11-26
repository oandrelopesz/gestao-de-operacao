// rodar com: node --test supabase/functions/relatorios-ia/travar.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { lerSemana, numerosNovos } from "./travar.ts";

const material = "RELATÓRIO:\nInvestimento: R$ 1.250,50\nCliques: 80\nCusto por resultado: R$ 12,5\n\nSEMANA:\nSaldo reposto na terça (2 dias parados)";

test("número que já estava no material pode se repetir; vírgula e ponto contam igual", () => {
  assert.deepEqual(numerosNovos(material, ["Foram 80 cliques com R$ 12,5 por resultado", "12.5 de novo, 80 de novo"]), []);
});

test("número criado pela IA é apontado, em qualquer das saídas", () => {
  assert.deepEqual(numerosNovos(material, ["Meta de 100 cliques"]), ["100"]);
  assert.deepEqual(numerosNovos(material, ["80 cliques", "crescer 15%"]), ["15"]);
});

test("lerSemana: aceita resumo, próximos passos e frase final sem número novo, e devolve tudo limpo", () => {
  const bruto = 'Aqui está:\n{"texto":"Saldo reposto na terça, 2 dias parados.","proximos":["- Acompanhar os 80 cliques","• Manter o saldo"],"fechamento":"Semana firme! 🚀"}';
  const r = lerSemana(bruto, material);
  assert.deepEqual(r, { ok: true, texto: "Saldo reposto na terça, 2 dias parados.", proximos: ["Acompanhar os 80 cliques", "Manter o saldo"], fechamento: "Semana firme! 🚀" });
});

test("lerSemana: número inventado em qualquer campo derruba a resposta inteira (422)", () => {
  for (const campo of ["texto", "proximos", "fechamento"] as const) {
    const j = { texto: "Saldo reposto.", proximos: ["Manter o saldo"], fechamento: "Boa semana!" } as Record<string, unknown>;
    j[campo] = campo === "proximos" ? ["Chegar a 300 cliques"] : "Chegamos a 300";
    const r = lerSemana(JSON.stringify(j), material);
    assert.equal(r.ok, false);
    assert.equal((r as { status: number }).status, 422);
    assert.match((r as { erro: string }).erro, /300/);
  }
});

test("lerSemana: resposta sem JSON ou com campo faltando dá 502", () => {
  for (const bruto of ["sem json", '{"texto":"x","proximos":[],"fechamento":"y"}', '{"texto":"","proximos":["a"],"fechamento":"y"}', '{"texto":"x","proximos":["a"]}']) {
    const r = lerSemana(bruto, material);
    assert.equal(r.ok, false);
    assert.equal((r as { status: number }).status, 502);
  }
});
