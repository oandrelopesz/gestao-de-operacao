import { test } from "node:test";
import assert from "node:assert/strict";
import { FINANCEIRO_PADRAO, NPS_FAIXAS_PADRAO, validarFinanceiro, validarNpsFaixas } from "./regras.ts";
import { aplicarFaixasNps, categoriaDoScore } from "./nps.ts";
import { definirTolerancia, diasDeTolerancia, statusDaParcela } from "./financeiro.ts";

test("padrões são os valores atuais", () => {
  assert.deepEqual(NPS_FAIXAS_PADRAO, { ancora: 40, saudavel: 30, em_risco: 20 });
  assert.deepEqual(FINANCEIRO_PADRAO, { diasTolerancia: 5 });
});

test("validarNpsFaixas", () => {
  assert.equal(validarNpsFaixas(NPS_FAIXAS_PADRAO), null);
  assert.ok(validarNpsFaixas({ ancora: 30, saudavel: 30, em_risco: 20 }));
  assert.ok(validarNpsFaixas({ ancora: 40, saudavel: 20, em_risco: 25 }));
  assert.ok(validarNpsFaixas({ ancora: 51, saudavel: 30, em_risco: 20 }));
  assert.ok(validarNpsFaixas({ ancora: 40, saudavel: 30, em_risco: 0 }));
  assert.ok(validarNpsFaixas({ ancora: 40.5, saudavel: 30, em_risco: 20 }));
});

test("validarFinanceiro", () => {
  assert.equal(validarFinanceiro({ diasTolerancia: 0 }), null);
  assert.equal(validarFinanceiro({ diasTolerancia: 30 }), null);
  assert.ok(validarFinanceiro({ diasTolerancia: -1 }));
  assert.ok(validarFinanceiro({ diasTolerancia: 31 }));
  assert.ok(validarFinanceiro({ diasTolerancia: 2.5 }));
});

test("aplicarFaixasNps muda categoriaDoScore e volta ao padrão", () => {
  aplicarFaixasNps({ ancora: 45, saudavel: 35, em_risco: 25 });
  assert.equal(categoriaDoScore(43), "saudavel");
  assert.equal(categoriaDoScore(24), "critico");
  aplicarFaixasNps(NPS_FAIXAS_PADRAO);
  assert.equal(categoriaDoScore(43), "ancora");
  assert.equal(categoriaDoScore(19), "critico");
});

test("tolerância do financeiro é configurável", () => {
  assert.equal(diasDeTolerancia(), 5);
  assert.equal(statusDaParcela("2026-12-01", false, "2026-12-08"), "atrasado");
  definirTolerancia(10);
  assert.equal(statusDaParcela("2026-12-01", false, "2026-12-08"), "pendente");
  definirTolerancia(5);
});
