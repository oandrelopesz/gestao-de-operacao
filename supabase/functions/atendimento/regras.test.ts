// rodar com: node --test supabase/functions/atendimento/regras.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  norm, chaveGrupo, jidDeTelefone, casarCliente, validarSugestoes, validarAlerta, validarResolvido, casarMencoes,
  duplicado, avisoRodada, avisoAlerta, resumoLote, pausaAleatoria, esperaAte, LINK, chatsDoDia, chatCoberto, deslocarHorarios,
} from "./regras.ts";

test("deslocarHorarios: a mais cedo vai para o novo horário e as outras mantêm a distância", () => {
  const r = deslocarHorarios([
    { id: "b", agendada_para: "2026-12-24T11:00:30.000Z" },
    { id: "a", agendada_para: "2026-12-24T11:00:00.000Z" },
    { id: "c", agendada_para: "2026-12-25T11:00:00.000Z" },
  ], Date.parse("2026-12-30T12:00:00.000Z"));
  assert.deepEqual(r, [
    { id: "b", agendada_para: "2026-12-30T12:00:30.000Z" },
    { id: "a", agendada_para: "2026-12-30T12:00:00.000Z" },
    { id: "c", agendada_para: "2026-12-31T12:00:00.000Z" },
  ]);
  assert.deepEqual(deslocarHorarios([{ id: "x", agendada_para: "2026-12-24T11:00:00.000Z" }], Date.parse("2026-12-23T20:00:00.000Z")), [{ id: "x", agendada_para: "2026-12-23T20:00:00.000Z" }]);
  assert.deepEqual(deslocarHorarios([], 0), []);
});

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

import { assinaturaEnvio, planoDeEnvio, tipoDoAnexo, validarAnexos } from "./regras.ts";
const anx = (nome: string, mime: string, documento = false) => ({ chave: `atendimento/${nome}`, nome, mime, tamanho: 10, documento });

test("validarAnexos: aceita lista boa, recusa chave fora do módulo, tamanho enorme e excesso", () => {
  assert.deepEqual(validarAnexos(undefined), { ok: true, valor: [] });
  const bom = validarAnexos([{ chave: "atendimento/abc-123.jpg", nome: "a/b/c.jpg", mime: "IMAGE/JPEG", tamanho: 5, documento: true }]);
  assert.deepEqual(bom, { ok: true, valor: [{ chave: "atendimento/abc-123.jpg", nome: "a_b_c.jpg", mime: "image/jpeg", tamanho: 5, documento: true }] });
  assert.equal(validarAnexos([{ chave: "arquivos/x.pdf", nome: "x", mime: "a/b", tamanho: 1 }]).ok, false);
  assert.equal(validarAnexos([{ chave: "atendimento/../x", nome: "x", mime: "a/b", tamanho: 1 }]).ok, false);
  assert.equal(validarAnexos([{ chave: "atendimento/x.mp4", nome: "x", mime: "video/mp4", tamanho: 101 * 1024 * 1024 }]).ok, false);
  assert.equal(validarAnexos(Array(11).fill({ chave: "atendimento/x.jpg", nome: "x", mime: "image/jpeg", tamanho: 1 })).ok, false);
  assert.equal(validarAnexos("x").ok, false);
  // mime estranho vira genérico (sai como documento)
  assert.equal((validarAnexos([{ chave: "atendimento/x.bin", nome: "x", mime: "???", tamanho: 1 }]) as any).valor[0].mime, "application/octet-stream");
});

test("tipoDoAnexo: foto, vídeo e áudio normais; documento forçado; formatos que o WhatsApp não desenha viram documento", () => {
  assert.equal(tipoDoAnexo(anx("a.jpg", "image/jpeg")), "image");
  assert.equal(tipoDoAnexo(anx("a.png", "image/png")), "image");
  assert.equal(tipoDoAnexo(anx("a.jpg", "image/jpeg", true)), "document");
  assert.equal(tipoDoAnexo(anx("a.gif", "image/gif")), "document");
  assert.equal(tipoDoAnexo(anx("a.heic", "image/heic")), "document");
  assert.equal(tipoDoAnexo(anx("a.mp4", "video/mp4")), "video");
  assert.equal(tipoDoAnexo(anx("a.mp4", "video/mp4", true)), "document");
  assert.equal(tipoDoAnexo(anx("a.mp3", "audio/mpeg")), "audio");
  assert.equal(tipoDoAnexo(anx("a.mp3", "audio/mpeg", true)), "document");
  assert.equal(tipoDoAnexo(anx("a.pdf", "application/pdf")), "document");
});

test("planoDeEnvio: o texto vira legenda do primeiro anexo que aceita; áudio não aceita; texto longo ou sem anexo vai antes", () => {
  assert.deepEqual(planoDeEnvio(" oi ", []), [{ tipo: "texto", texto: "oi" }]);
  assert.deepEqual(planoDeEnvio("", []), []);
  const foto = anx("a.jpg", "image/jpeg"), voz = anx("v.mp3", "audio/mpeg"), pdf = anx("d.pdf", "application/pdf");
  assert.deepEqual(planoDeEnvio("veja", [foto, pdf]), [{ tipo: "midia", anexo: foto, mediatype: "image", legenda: "veja" }, { tipo: "midia", anexo: pdf, mediatype: "document", legenda: "" }]);
  assert.deepEqual(planoDeEnvio("veja", [voz]), [{ tipo: "texto", texto: "veja" }, { tipo: "audio", anexo: voz }]);
  assert.deepEqual(planoDeEnvio("veja", [voz, foto]).map((p) => p.tipo), ["audio", "midia"]);
  assert.equal((planoDeEnvio("veja", [voz, foto])[1] as any).legenda, "veja");
  assert.deepEqual(planoDeEnvio("", [voz, foto]).map((p) => p.tipo), ["audio", "midia"]);
  assert.deepEqual(planoDeEnvio("x".repeat(1001), [foto]).map((p) => p.tipo), ["texto", "midia"]);
  assert.equal((planoDeEnvio("a", [foto])[0] as any).legenda, "a");
});

test("assinaturaEnvio: mesmo texto com arquivos diferentes não é duplicado", () => {
  const a = assinaturaEnvio("oi", [{ nome: "a.jpg", tamanho: 1, documento: false }]);
  assert.notEqual(a, assinaturaEnvio("oi", [{ nome: "b.jpg", tamanho: 1, documento: false }]));
  assert.notEqual(a, assinaturaEnvio("oi", [{ nome: "a.jpg", tamanho: 1, documento: true }]));
  assert.equal(assinaturaEnvio("oi", null), "oi");
});

test("planoDeEnvio: legenda própria por arquivo; áudio manda a mensagem logo depois; texto principal vai antes", () => {
  const foto = { ...anx("a.jpg", "image/jpeg"), legenda: "  frente " }, video = { ...anx("v.mp4", "video/mp4"), legenda: "lado" }, voz = { ...anx("v.mp3", "audio/mpeg"), legenda: "ouça" };
  assert.deepEqual(planoDeEnvio("", [foto, video]).map((p: any) => p.legenda), ["frente", "lado"]);
  assert.deepEqual(planoDeEnvio("", [voz, foto]).map((p: any) => p.tipo + ":" + (p.texto ?? p.legenda ?? "")), ["audio:", "texto:ouça", "midia:frente"]);
  assert.deepEqual(planoDeEnvio("geral", [foto, anx("b.jpg", "image/jpeg")]).map((p: any) => p.tipo + ":" + (p.texto ?? p.legenda)), ["texto:geral", "midia:frente", "midia:"]);
  assert.equal((planoDeEnvio("geral", [anx("a.jpg", "image/jpeg"), anx("b.jpg", "image/jpeg")])[0] as any).legenda, "geral"); // sem legenda própria: regra antiga
});

test("validarAnexos guarda a legenda aparada e recusa legenda gigante; assinatura muda com a legenda", () => {
  const base = { chave: "atendimento/x.jpg", nome: "x", mime: "image/jpeg", tamanho: 1 };
  assert.equal((validarAnexos([{ ...base, legenda: "  oi " }]) as any).valor[0].legenda, "oi");
  assert.equal("legenda" in (validarAnexos([{ ...base, legenda: "  " }]) as any).valor[0], false);
  assert.equal(validarAnexos([{ ...base, legenda: "x".repeat(1001) }]).ok, false);
  const a = { nome: "a.jpg", tamanho: 1, documento: false };
  assert.notEqual(assinaturaEnvio("", [{ ...a, legenda: "um" }]), assinaturaEnvio("", [{ ...a, legenda: "dois" }]));
});

test("chaveGrupo: emoji, pontuação e espaços não separam o mesmo grupo", () => {
  assert.equal(chaveGrupo("Effect + Dr. Felipe Pinheiro 🦅"), chaveGrupo("Effect + Dr. Felipe  Pinheiro"));
  assert.notEqual(chaveGrupo("Effect + Dr. Ariel"), chaveGrupo("Effect + Dra. Ariel"));
});

test("validarAnexos: aceita chave de entregas e recusa caminho fora do formato", () => {
  const base = { nome: "a.pdf", mime: "application/pdf", tamanho: 10, documento: true };
  const id = "11111111-1111-1111-1111-111111111111";
  assert.equal(validarAnexos([{ ...base, chave: `entregas/${id}/${id}-a.pdf` }]).ok, true);
  assert.equal(validarAnexos([{ ...base, chave: `entregas/${id}/../x` }]).ok, false);
  assert.equal(validarAnexos([{ ...base, chave: "entregas/solta.pdf" }]).ok, false);
  assert.equal(validarAnexos([{ ...base, chave: "atendimento/ok.pdf" }]).ok, true);
});
