import { test } from "node:test";
import assert from "node:assert/strict";
import { GRUPOS_ADMIN, SECOES, ehSecao, rotuloDaSecao } from "./adminSecoes.ts";

test("toda seção está em exatamente um grupo e todo id de grupo existe", () => {
  const nos = GRUPOS_ADMIN.flatMap((g) => g.ids);
  assert.equal(new Set(nos).size, nos.length, "id repetido em grupos");
  assert.deepEqual([...nos].sort(), SECOES.map((s) => s.id).sort());
});

test("ehSecao e rotuloDaSecao", () => {
  assert.equal(ehSecao("taxas"), true);
  assert.equal(ehSecao("nada"), false);
  assert.equal(rotuloDaSecao("pdfs"), "Arquivos");
});

test("seções novas existem", () => {
  for (const id of ["checklist", "taxas", "fluxogramas", "relatorios", "atendimento", "nps", "financeiro"]) assert.equal(ehSecao(id), true, id);
});
