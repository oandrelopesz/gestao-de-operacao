// supabase/functions/relatorios-ingest/validar.test.ts  (rodar com: node --test supabase/functions/relatorios-ingest/validar.test.ts)
import test from "node:test";
import assert from "node:assert/strict";
import { validarEnvio } from "./validar.ts";

const ok = { conta_id: "798-200-8709", conta_nome: "Dr Rogerio Morale", login: "contato@andrelopes.digital",
  linhas: [{ campanha: "C01", data: "2026-11-20", m: { investimento: 10.5, cliques: 3 } }] };

test("envio válido passa", () => {
  const r = validarEnvio(ok);
  assert.equal(r.ok, true);
});
test("conta_id fora do padrão", () => assert.equal(validarEnvio({ ...ok, conta_id: "abc" }).ok, false));
test("data inválida", () => assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "20/11/2026", m: {} }] }).ok, false));
test("métrica desconhecida ou negativa", () => {
  assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "2026-11-20", m: { x: 1 } }] }).ok, false);
  assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "2026-11-20", m: { cliques: -1 } }] }).ok, false);
  assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "2026-11-20", m: { cliques: "3" } }] }).ok, false);
});
test("limite de linhas e corpo que não é objeto", () => {
  assert.equal(validarEnvio({ ...ok, linhas: Array(5001).fill(ok.linhas[0]) }).ok, false);
  assert.equal(validarEnvio(null).ok, false);
});
test("aceita a marca de campanha desativada", () => {
  assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "2026-11-20", m: { investimento: 1, desativada: 1 } }] }).ok, true);
});
