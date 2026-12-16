// rodar com: node --test src/lib/entregasRegras.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { amanhaAs9, caminhoDoPasso, diasRestantes, estadoDaEntrega, estadoDoPasso, nomeChave, podeCancelar, podeEditar, type PassoDb } from "./entregasRegras.ts";

const p = (o: Partial<PassoDb> = {}): PassoDb => ({ id: "p", entrega_id: "e", ordem: 0, tipo: "texto", texto: "oi", anexo: null, sugestao_id: null, sugestao: null, ...o });

test("estadoDoPasso: sem sugestão é rascunho; senão segue a sugestão; descartada volta a rascunho", () => {
  assert.equal(estadoDoPasso(p()), "rascunho");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "agendada", agendada_para: null, erro: null } })), "agendado");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "enviando", agendada_para: null, erro: null } })), "enviando");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "falhou", agendada_para: null, erro: "x" } })), "falhou");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "descartada", agendada_para: null, erro: null } })), "rascunho");
});

test("estadoDaEntrega: pessoal, rascunho, agendada, com_falha", () => {
  const ag = p({ sugestao_id: "s", sugestao: { estado: "agendada", agendada_para: null, erro: null } });
  const fa = p({ sugestao_id: "s", sugestao: { estado: "falhou", agendada_para: null, erro: "x" } });
  assert.equal(estadoDaEntrega(null, [ag]), "pessoal");
  assert.equal(estadoDaEntrega("c", [p()]), "rascunho");
  assert.equal(estadoDaEntrega("c", [p(), ag]), "agendada");
  assert.equal(estadoDaEntrega("c", [ag, fa]), "com_falha");
});

test("podeCancelar só agendado; podeEditar rascunho ou falhou", () => {
  const ag = p({ sugestao_id: "s", sugestao: { estado: "agendada", agendada_para: null, erro: null } });
  const en = p({ sugestao_id: "s", sugestao: { estado: "enviando", agendada_para: null, erro: null } });
  assert.equal(podeCancelar(ag), true);
  assert.equal(podeCancelar(en), false);
  assert.equal(podeEditar(p()), true);
  assert.equal(podeEditar(ag), false);
});

test("diasRestantes arredonda para cima e nunca é negativo", () => {
  const agora = Date.parse("2026-12-16T12:00:00Z");
  assert.equal(diasRestantes("2026-12-18T11:00:00Z", agora), 2);
  assert.equal(diasRestantes("2026-12-16T13:00:00Z", agora), 1);
  assert.equal(diasRestantes("2026-12-15T13:00:00Z", agora), 0);
});

test("nomeChave tira caminho, acento e símbolo; caminhoDoPasso monta <entrega>/<passo>-<nome>", () => {
  assert.equal(nomeChave("Relatório final (v2).pdf"), "Relatorio_final__v2_.pdf");
  assert.equal(nomeChave("pasta/sub/foto 1.png"), "foto_1.png");
  assert.equal(nomeChave(""), "arquivo");
  assert.equal(caminhoDoPasso("E", "P", "a b.pdf"), "E/P-a_b.pdf");
});

test("amanhaAs9 devolve amanhã 09:00 no formato do datetime-local", () => {
  assert.equal(amanhaAs9(new Date(2026, 11, 16, 22, 30)), "2026-12-17T09:00");
});
