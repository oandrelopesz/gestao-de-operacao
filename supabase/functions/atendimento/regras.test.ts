// rodar com: node --test supabase/functions/atendimento/regras.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  norm, jidDeTelefone, casarCliente, validarSugestoes, validarAlerta, validarResolvido, casarMencoes,
  duplicado, avisoRodada, avisoAlerta, resumoLote, pausaAleatoria, esperaAte, LINK, chatsDoDia, chatCoberto,
} from "./regras.ts";

test("norm: minúsculo, espaços colapsados e pontas limpas", () => {
  assert.equal(norm("  Effect   | Dra. ANA "), "effect | dra. ana");
});

test("jidDeTelefone: com e sem 55, com máscara, inválido", () => {
  assert.equal(jidDeTelefone("(61) 99117-2965"), "5561991172965@s.whatsapp.net");
  assert.equal(jidDeTelefone("+55 61 99117-2965"), "5561991172965@s.whatsapp.net");
  assert.equal(jidDeTelefone("556133334444"), "556133334444@s.whatsapp.net");
  assert.equal(jidDeTelefone("123"), null);
  assert.equal(jidDeTelefone(undefined), null);
});

test("casarCliente: nome igual sem diferença de caixa; senão null", () => {
  const cl = [{ nome: "Neuza Silva", id: 1 }, { nome: "VDS", id: 2 }];
  assert.equal(casarCliente(" vds ", cl)?.id, 2);
  assert.equal(casarCliente("Neuza", cl), null);
});

const item = { cliente: "Neuza", etiqueta: "effect", chat: "Neuza | Effect", tipo: "grupo", texto: "Oi!", motivo: "semana" };

test("validarSugestoes: aceita corpo bom e normaliza", () => {
  const r = validarSugestoes({ rodada: "effect", itens: [{ ...item, telefone: " " }] });
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.valor.itens[0].telefone, null); assert.equal(r.valor.itens.length, 1); }
});

test("validarSugestoes: erros apontam o campo", () => {
  const e = (c: unknown) => { const r = validarSugestoes(c); return r.ok ? "" : r.erro; };
  assert.match(e({ rodada: "x", itens: [item] }), /rodada/);
  assert.match(e({ rodada: "effect", itens: [] }), /itens/);
  assert.match(e({ rodada: "effect", itens: [{ ...item, etiqueta: "zzz" }] }), /itens\[0\]\.etiqueta/);
  assert.match(e({ rodada: "effect", itens: [item, { ...item, texto: " " }] }), /itens\[1\]\.texto/);
  assert.match(e({ rodada: "effect", itens: [{ ...item, tipo: "canal" }] }), /itens\[0\]\.tipo/);
});

test("validarAlerta e validarResolvido", () => {
  const a = validarAlerta({ tipo: "sem_resposta", cliente: "Neuza", etiqueta: "effect", chat: "G", tipo_chat: "grupo", ultima_msg_em: "2026-12-01T14:10:00-03:00", trecho: "oi", sugestao: "Oi! Já te respondo." });
  assert.ok(a.ok);
  assert.ok(!validarAlerta({ tipo: "privado", cliente: "N", etiqueta: "effect", chat: "G", tipo_chat: "grupo" }).ok); // sem sugestao
  assert.ok(!validarAlerta({ tipo: "x", cliente: "N", etiqueta: "effect", chat: "G", tipo_chat: "grupo" }).ok);
  assert.ok(!validarAlerta({ tipo: "privado", cliente: "N", etiqueta: "effect", chat: "G", tipo_chat: "grupo", ultima_msg_em: "ontem" }).ok);
  const r = validarResolvido({ chat: "G", por: "Marcos" });
  assert.ok(r.ok && r.valor.tipo === null);
  assert.ok(!validarResolvido({ por: "Marcos" }).ok);
});

test("casarMencoes: casa, troca por @número e lista o que não casou", () => {
  const parts = [{ jid: "5561999990001@s.whatsapp.net", nome: "Marcos" }, { jid: "5561999990002@s.whatsapp.net", nome: "Ana Paula" }];
  const r = casarMencoes("Oi @marcos e @Ana Paula, falei com @Fulano", parts);
  assert.deepEqual(r.mentioned, ["5561999990001@s.whatsapp.net", "5561999990002@s.whatsapp.net"]);
  assert.equal(r.texto, "Oi @5561999990001 e @5561999990002, falei com @Fulano");
  assert.deepEqual(r.sem, ["@Fulano"]);
  assert.deepEqual(casarMencoes("sem menção", parts), { texto: "sem menção", mentioned: [], sem: [] });
});

test("casarMencoes: primeiro nome só quando é único no grupo", () => {
  const parts = [{ jid: "5561900000001@s.whatsapp.net", nome: "André Lopes - API" }, { jid: "5561900000002@s.whatsapp.net", nome: "Ana Paula" }, { jid: "5561900000003@s.whatsapp.net", nome: "Ana Clara" }];
  const r = casarMencoes("@Ana Clara e @André, cadê a @Ana?", parts);
  assert.equal(r.texto, "@5561900000003 e @5561900000001, cadê a @Ana?");
  assert.deepEqual(r.mentioned, ["5561900000003@s.whatsapp.net", "5561900000001@s.whatsapp.net"]);
  assert.deepEqual(r.sem, ["@Ana"]);
});

test("duplicado: mesmo jid e texto em 24 h", () => {
  const agora = Date.parse("2026-12-01T12:00:00Z");
  const env = [{ jid: "g@g.us", texto: "Oi  tudo bem", enviada_em: "2026-12-01T01:00:00Z" }];
  assert.equal(duplicado(env, "g@g.us", "oi tudo bem", agora), true);
  assert.equal(duplicado(env, "outro@g.us", "oi tudo bem", agora), false);
  assert.equal(duplicado(env, "g@g.us", "outro texto", agora), false);
  assert.equal(duplicado(env, "g@g.us", "oi tudo bem", agora + 24 * 3600e3), false);
});

test("textos de aviso", () => {
  assert.equal(avisoRodada("effect", 19), `📥 19 sugestões Effect esperando aprovação\n${LINK}`);
  assert.equal(avisoRodada("pessoais", 1), `📥 1 sugestão Pessoais esperando aprovação\n${LINK}`);
  const agora = Date.parse("2026-12-01T15:15:00Z");
  assert.equal(avisoAlerta({ tipo: "sem_resposta", cliente: "Neuza", ultima_msg_em: "2026-12-01T14:10:00Z" }, agora), `⏰ Neuza há 1h05 sem resposta\n${LINK}`);
  assert.equal(avisoAlerta({ tipo: "sem_resposta", cliente: "Neuza", ultima_msg_em: "2026-12-01T14:45:00Z" }, agora), `⏰ Neuza há 30 min sem resposta\n${LINK}`);
  assert.match(avisoAlerta({ tipo: "privado", cliente: "Neuza", ultima_msg_em: null }, agora), /^📩 Neuza/);
  assert.match(avisoAlerta({ tipo: "pedido_spike", cliente: "X", ultima_msg_em: null }, agora), /^🔷 X/);
  assert.match(avisoAlerta({ tipo: "pedido_alt", cliente: "X", ultima_msg_em: null }, agora), /^🟣 X/);
  assert.equal(resumoLote(18, 1), `✅ 18 enviadas · ⚠ 1 falhou\n${LINK}`);
  assert.equal(resumoLote(1, 0), `✅ 1 enviada\n${LINK}`);
});

test("pausaAleatoria fica entre 20 e 60 s; esperaAte nunca é negativa", () => {
  assert.equal(pausaAleatoria(() => 0), 20_000);
  assert.equal(pausaAleatoria(() => 0.999999), 60_000);
  for (let i = 0; i < 200; i++) { const p = pausaAleatoria(); assert.ok(p >= 20_000 && p <= 60_000); }
  assert.equal(esperaAte(null, 1000), 0);
  assert.equal(esperaAte("2026-12-01T12:00:10Z", Date.parse("2026-12-01T12:00:00Z")), 10_000);
  assert.equal(esperaAte("2026-12-01T11:00:00Z", Date.parse("2026-12-01T12:00:00Z")), 0);
});

import { numerosInventados } from "./regras.ts";
test("numerosInventados: reformatar não é inventar; criar é", () => {
  assert.deepEqual(numerosInventados("Saldo R$ 1500 e 5 dias, dia 05/12", "R$ 1.500 em 5 dias, dia 5/12"), []);
  assert.deepEqual(numerosInventados("Pagou R$ 1.500,00", "Pagou R$ 1500"), []);
  assert.deepEqual(numerosInventados("12,50 por clique", "R$ 12,5 por clique"), []);
  assert.deepEqual(numerosInventados("Faltam 3 dias", "Faltam 3 dias, 10% de desconto"), ["10"]);
});

test("chatsDoDia: agendada para hoje, enviando e enviada hoje entram; amanhã, ontem e descartada não", () => {
  const agora = Date.parse("2026-12-02T08:10:00Z"); // 05:10 em Brasília
  const l = (cliente: string, estado: string, agendada_para: string | null, enviada_em: string | null = null, jid: string | null = cliente + "@g.us") =>
    ({ cliente, chat_nome: "Grupo " + cliente, chat_tipo: "grupo", jid, estado, agendada_para, enviada_em });
  const r = chatsDoDia([
    l("A", "agendada", "2026-12-02T12:00:00Z"),          // hoje 09:00
    l("A", "agendada", "2026-12-02T20:00:00Z"),          // mesmo chat: aparece uma vez só
    l("B", "agendada", "2026-12-03T02:30:00Z"),          // 23:30 de hoje em Brasília
    l("C", "agendada", "2026-12-03T03:30:00Z"),          // 00:30 de amanhã: fica de fora
    l("D", "enviando", null),
    l("E", "enviada", null, "2026-12-02T03:30:00Z"),     // 00:30 de hoje
    l("F", "enviada", null, "2026-12-02T02:30:00Z"),     // 23:30 de ontem: fica de fora
    l("G", "descartada", "2026-12-02T12:00:00Z"),
    l("H", "agendada", "2026-12-02T12:00:00Z", null, null), // sem jid: casa pelo nome do chat
  ], agora);
  assert.deepEqual(r.map((x) => x.cliente), ["A", "B", "D", "E", "H"]);
  assert.deepEqual(r[0], { cliente: "A", chat: "Grupo A", tipo: "grupo", jid: "A@g.us" });
});

test("chatCoberto: casa pelo jid ou pelo nome do chat (ignora caixa e espaços)", () => {
  const c = [{ cliente: "A", chat: "Marketing • Ravello", tipo: "grupo", jid: "1@g.us" }];
  assert.equal(chatCoberto(c, "1@g.us", "outro nome"), true);
  assert.equal(chatCoberto(c, null, "  marketing  •  RAVELLO "), true);
  assert.equal(chatCoberto(c, "2@g.us", "Outro"), false);
});
