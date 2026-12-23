// supabase/functions/atendimento/index.ts
// Atendimento: sugestões e alertas do Grok Bot no sistema. Três portas na mesma função:
//  Grok  (x-atendimento-key = ATENDIMENTO_KEY): sugestoes | alerta | resolvido
//  Aba   (login Google):                         agendar | cancelar | melhorar | entrega_agendar | entrega_cancelar | entrega_reordenar
//  Cron  (x-cron-key):                           tick | limpar_entregas
// deno-lint-ignore-file no-explicit-any
import Anthropic from "npm:@anthropic-ai/sdk@0.133.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado, iguais } from "../_comum/acesso.ts";
import { evo, instAviso, instBusiness } from "../_comum/evolution.ts";
import {
  agenciaDaEtiqueta, assinaturaEnvio, chaveGrupo, avisoAlerta, avisoRodada, casarCliente, chatCoberto, chatsDoDia, casarMencoes, deslocarHorarios, duplicado, esperaAte, jidDeTelefone, norm, pausaAleatoria, planoDeEnvio, resumoLote,
  numerosInventados, validarAlerta, validarAnexos, validarResolvido, validarSugestoes, type Anexo, type Passo,
} from "./regras.ts";
import { horariosDosPassos, reordenarHorarios, validadeAposAgendar } from "./entregas.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key, x-atendimento-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
export const banco = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
export const lista = (k: string) => (Deno.env.get(k) || "").split(",").map((x) => x.trim()).filter(Boolean);

/** Aviso curto no grupo "Mensagens semanais", pela instância API. Falha não desfaz nada: devolve o texto da falha. */
export async function avisar(texto: string): Promise<string> {
  const jid = Deno.env.get("ATENDIMENTO_AVISO_JID"), inst = instAviso();
  if (!jid || !inst) return "sem destino do aviso";
  const r = await evo(inst, "/message/sendText/{i}", { method: "POST", body: JSON.stringify({ number: jid, text: texto }) }).catch((e) => e);
  if (r instanceof Response && r.ok) return "ok";
  return `falhou: ${r instanceof Response ? `${r.status} ${(await r.text().catch(() => "")).slice(0, 150)}` : r?.message}`;
}

const chaveGrokOk = (req: Request) => {
  const k = Deno.env.get("ATENDIMENTO_KEY") || "", e = req.headers.get("x-atendimento-key") || "";
  return k.length >= 32 && !!e && iguais(e, k);
};

/** Chats que o André já cobriu hoje (agendada para hoje, saindo ou enviada hoje). */
async function cobertosHoje(sb: any) {
  const desde = new Date(Date.now() - 36 * 3600e3).toISOString();
  const { data, error } = await sb.from("atendimento_sugestoes").select("cliente, chat_nome, chat_tipo, jid, estado, agendada_para, enviada_em")
    .or(`estado.in.(agendada,enviando),and(estado.eq.enviada,enviada_em.gte.${desde})`).order("agendada_para", { ascending: true });
  if (error) throw new Error(error.message);
  return chatsDoDia(data ?? [], Date.now());
}

/** Grok: antes de cada rodada, pega os chats para nem olhar. */
async function porPular(): Promise<Response> {
  try {
    const chats = await cobertosHoje(banco());
    return json(200, { ok: true, dia: new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }), chats: chats.map(({ jid: _j, ...x }) => x) });
  } catch (e) { return json(500, { ok: false, erro: (e as Error).message }); }
}

async function porSugestoes(c: any): Promise<Response> {
  const v = validarSugestoes(c);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const { rodada, itens } = v.valor;
  const sb = banco();
  const [gr, cl, ct] = await Promise.all([
    sb.from("relatorios_envio_grupos").select("jid, nome"),
    sb.from("clientes").select("id, nome, agencia").eq("arquivado", false),
    sb.from("atendimento_contatos").select("chat_nome, jid"),
  ]);
  const grupos = new Map<string, string[]>();
  for (const g of gr.data ?? []) grupos.set(chaveGrupo(g.nome), [...(grupos.get(chaveGrupo(g.nome)) ?? []), g.jid]);
  const contatos = new Map<string, string>((ct.data ?? []).map((x: any) => [x.chat_nome, x.jid]));
  const cobertos = await cobertosHoje(sb).catch(() => []); // trava caso o Grok não consulte o "pular"
  const semDestino: string[] = [], faltaTelefone: string[] = [], puladas: string[] = [];
  const linhas: any[] = [];
  for (const it of itens) {
    const achados = it.tipo === "grupo" ? grupos.get(chaveGrupo(it.chat)) ?? [] : [];
    const jid = it.tipo === "grupo" ? (achados.length === 1 ? achados[0] : null) : jidDeTelefone(it.telefone) ?? contatos.get(norm(it.chat)) ?? null;
    if (chatCoberto(cobertos, jid, it.chat)) { puladas.push(it.chat); continue; }
    if (!jid) (it.tipo === "grupo" ? semDestino : faltaTelefone).push(it.chat);
    else if (it.tipo !== "grupo" && it.telefone) await sb.from("atendimento_contatos").upsert({ chat_nome: norm(it.chat), jid, atualizado_em: new Date().toISOString() });
    const cli = casarCliente(it.cliente, cl.data ?? []);
    linhas.push({
      rodada: `${rodada}-${new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}`,
      cliente: it.cliente, cliente_id: cli?.id ?? null, agencia: cli?.agencia ?? agenciaDaEtiqueta[it.etiqueta], etiqueta: it.etiqueta,
      chat_nome: it.chat, chat_tipo: it.tipo, telefone: it.telefone, jid,
      texto: it.texto, texto_original: it.texto, motivo: it.motivo, estado: "pendente",
    });
  }
  // Sugestão nova do mesmo cliente e chat substitui a pendente antiga.
  let substituidas = 0;
  for (const l of linhas) {
    const { data } = await sb.from("atendimento_sugestoes").update({ estado: "substituida", atualizado_em: new Date().toISOString() })
      .eq("estado", "pendente").ilike("cliente", l.cliente.replace(/[%_]/g, "\\$&")).ilike("chat_nome", l.chat_nome.replace(/[%_]/g, "\\$&")).select("id");
    substituidas += data?.length ?? 0;
  }
  if (!linhas.length) return json(200, { ok: true, gravadas: 0, substituidas, puladas, sem_destino: semDestino, falta_telefone: faltaTelefone, aviso: "sem aviso (nada novo)" });
  const { error } = await sb.from("atendimento_sugestoes").insert(linhas);
  if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  const aviso = await avisar(avisoRodada(rodada, linhas.length));
  return json(200, { ok: true, gravadas: linhas.length, substituidas, puladas, sem_destino: semDestino, falta_telefone: faltaTelefone, aviso });
}

async function porAlerta(c: any): Promise<Response> {
  const v = validarAlerta(c);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const a = v.valor, sb = banco();
  const { data: aberto } = await sb.from("atendimento_alertas").select("id").eq("estado", "aberto").eq("tipo", a.tipo).ilike("chat_nome", a.chat.replace(/[%_]/g, "\\$&")).limit(1);
  if (aberto?.length) {
    // O Grok reenvia o alerta a cada rodada: atualiza trecho e resposta sugerida, sem avisar de novo.
    await sb.from("atendimento_alertas").update({ ultima_msg_em: a.ultima_msg_em, trecho: a.trecho, sugestao: a.sugestao }).eq("id", aberto[0].id);
    return json(200, { ok: true, novo: false, aviso: "sem aviso (alerta já aberto)" });
  }
  // destino da resposta: telefone, contato já visto, grupo de nome único ou destino ligado ao cliente
  const [gr, cl, ct] = await Promise.all([
    sb.from("relatorios_envio_grupos").select("jid, nome"),
    sb.from("clientes").select("id, nome, agencia").eq("arquivado", false),
    sb.from("atendimento_contatos").select("chat_nome, jid").eq("chat_nome", norm(a.chat)),
  ]);
  let jid: string | null = jidDeTelefone(a.telefone) ?? ct.data?.[0]?.jid ?? null;
  if (!jid && a.chat_tipo === "grupo") {
    const achados = (gr.data ?? []).filter((g: any) => chaveGrupo(g.nome) === chaveGrupo(a.chat));
    jid = achados.length === 1 ? achados[0].jid : null;
  }
  if (!jid) {
    const cli = casarCliente(a.cliente, cl.data ?? []);
    if (cli) { const { data: d } = await sb.from("relatorios_envio_destinos").select("jid").eq("cliente_id", cli.id).limit(1); jid = d?.[0]?.jid ?? null; }
  }
  const { error } = await sb.from("atendimento_alertas").insert({
    tipo: a.tipo, cliente: a.cliente, etiqueta: a.etiqueta, chat_nome: a.chat, chat_tipo: a.chat_tipo, telefone: a.telefone, jid,
    ultima_msg_em: a.ultima_msg_em, trecho: a.trecho, sugestao: a.sugestao,
  });
  if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  return json(200, { ok: true, novo: true, sem_destino: !jid, aviso: await avisar(avisoAlerta(a, Date.now())) });
}

// André aprova (ou ajusta) a resposta sugerida do alerta: vai para a mesma fila das sugestões e o alerta fecha.
async function responderAlerta(c: any): Promise<Response> {
  const id = typeof c.id === "string" ? c.id : "", texto = typeof c.texto === "string" ? c.texto.trim().slice(0, 4000) : "";
  if (!id || !texto) return json(400, { ok: false, erro: "Informe o alerta e o texto." });
  const quando = c.quando == null ? new Date() : new Date(c.quando);
  if (Number.isNaN(quando.getTime())) return json(400, { ok: false, erro: "Data inválida." });
  const sb = banco();
  const { data: al } = await sb.from("atendimento_alertas").select("*").eq("id", id).eq("estado", "aberto").maybeSingle();
  if (!al) return json(404, { ok: false, erro: "Alerta não encontrado ou já resolvido." });
  if (!al.jid) return json(409, { ok: false, erro: "Sem destino: ligue o grupo ou o contato deste cliente na subaba Clientes e tente de novo." });
  const { data: cls } = await sb.from("clientes").select("id, nome, agencia").eq("arquivado", false);
  const cli = casarCliente(al.cliente, cls ?? []);
  const dia = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const { error } = await sb.from("atendimento_sugestoes").insert({
    rodada: `alerta-${dia}`, cliente: al.cliente, cliente_id: cli?.id ?? null, agencia: cli?.agencia ?? (agenciaDaEtiqueta as any)[al.etiqueta] ?? "pessoais",
    etiqueta: al.etiqueta, chat_nome: al.chat_nome, chat_tipo: al.chat_tipo, telefone: al.telefone, jid: al.jid,
    texto, texto_original: al.sugestao || texto, motivo: "Resposta a alerta", estado: "agendada", agendada_para: quando.toISOString(), lote: crypto.randomUUID(),
  });
  if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  await sb.from("atendimento_alertas").update({ estado: "resolvido", resolvido_por: "André (resposta enviada)", resolvido_em: new Date().toISOString() }).eq("id", id);
  return json(200, { ok: true });
}

async function porResolvido(c: any): Promise<Response> {
  const v = validarResolvido(c);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const { chat, tipo, por, em } = v.valor;
  let q = banco().from("atendimento_alertas")
    .update({ estado: "resolvido", resolvido_por: por, resolvido_em: em ?? new Date().toISOString() })
    .eq("estado", "aberto").ilike("chat_nome", chat.replace(/[%_]/g, "\\$&"));
  if (tipo) q = q.eq("tipo", tipo);
  const { data, error } = await q.select("id");
  if (error) return json(500, { ok: false, erro: error.message });
  return json(200, { ok: true, fechados: data?.length ?? 0 });
}

async function agendar(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.ids) ? c.ids.filter((x: unknown) => typeof x === "string").slice(0, 100) : [];
  if (!ids.length) return json(400, { ok: false, erro: "Informe as sugestões." });
  const quando = c.quando == null ? new Date() : new Date(c.quando);
  if (Number.isNaN(quando.getTime())) return json(400, { ok: false, erro: "Data inválida." });
  const lote = crypto.randomUUID();
  const { data, error } = await banco().from("atendimento_sugestoes")
    .update({ estado: "agendada", agendada_para: quando.toISOString(), lote, erro: null, atualizado_em: new Date().toISOString() })
    .in("id", ids).in("estado", ["pendente", "falhou"]).not("jid", "is", null).select("id");
  if (error) return json(500, { ok: false, erro: error.message });
  return json(200, { ok: true, lote, agendadas: data?.length ?? 0 });
}

async function cancelar(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.ids) ? c.ids.filter((x: unknown) => typeof x === "string").slice(0, 100) : [];
  const sb = banco(), agora = new Date().toISOString();
  // Avulsa cancelada não vira sugestão pendente: é descartada (também evita o índice único de pendente).
  const { data: av, error: e1 } = await sb.from("atendimento_sugestoes")
    .update({ estado: "descartada", atualizado_em: agora }).in("id", ids).eq("estado", "agendada").in("motivo", ["Mensagem avulsa", "Resposta a alerta"]).select("id, anexos");
  const { data, error } = await sb.from("atendimento_sugestoes")
    .update({ estado: "pendente", agendada_para: null, lote: null, atualizado_em: agora }).in("id", ids).eq("estado", "agendada").select("id");
  if (error || e1) return json(500, { ok: false, erro: (error ?? e1)!.message });
  await liberarAnexos(sb, (av ?? []).flatMap((x: any) => x.anexos ?? []), "entregas/"); // passo de entrega cancelado volta a rascunho e precisa do arquivo
  return json(200, { ok: true, canceladas: (data?.length ?? 0) + (av?.length ?? 0) });
}

// Muda o horário de mensagens ainda agendadas (a mais cedo vai para `quando`, as outras mantêm a distância). Passos de entrega ficam de fora: têm escada própria.
async function reagendar(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.ids) ? c.ids.filter((x: unknown) => typeof x === "string").slice(0, 200) : [];
  if (!ids.length) return json(400, { ok: false, erro: "Informe as mensagens." });
  const quando = c.quando == null ? null : new Date(c.quando);
  if (!quando || Number.isNaN(quando.getTime())) return json(400, { ok: false, erro: "Informe a nova data e hora." });
  if (quando.getTime() < Date.now() - 60_000) return json(400, { ok: false, erro: "Esse horário já passou. Escolha uma data no futuro." });
  const sb = banco();
  const { data, error } = await sb.from("atendimento_sugestoes").select("id, agendada_para, rodada").in("id", ids).eq("estado", "agendada").not("agendada_para", "is", null);
  if (error) return json(500, { ok: false, erro: error.message });
  const alvos = (data ?? []).filter((x: any) => !String(x.rodada).startsWith("entrega-"));
  const novos = deslocarHorarios(alvos, quando.getTime());
  // Condicional em estado='agendada': se o envio já começou entre a leitura e a gravação, a linha não muda.
  const feitos = await Promise.all(novos.map((n) => sb.from("atendimento_sugestoes").update({ agendada_para: n.agendada_para, atualizado_em: new Date().toISOString() }).eq("id", n.id).eq("estado", "agendada").select("id")));
  const falha = feitos.find((r: any) => r.error);
  if (falha) return json(500, { ok: false, erro: (falha as any).error.message });
  const reagendadas = feitos.filter((r: any) => r.data?.length).length;
  return json(200, { ok: true, reagendadas, ignoradas: ids.length - reagendadas });
}

// Mensagem avulsa (sem sugestão do Grok): mesma fila, pausa, trava de teste e checagem de duplicado.
async function avulsa(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.clientes) ? [...new Set<string>(c.clientes.filter((x: unknown) => typeof x === "string"))].slice(0, 100) : [];
  const texto = typeof c.texto === "string" ? c.texto.trim().slice(0, 4000) : "";
  const va = validarAnexos(c.anexos);
  if (!va.ok) return json(400, { ok: false, erro: va.erro });
  const anexos = va.valor;
  if (!ids.length || (!texto && !anexos.length)) return json(400, { ok: false, erro: "Informe os clientes e o texto ou um arquivo." });
  const quando = c.quando == null ? new Date() : new Date(c.quando);
  if (Number.isNaN(quando.getTime())) return json(400, { ok: false, erro: "Data inválida." });
  const sb = banco();
  const [cl, ds] = await Promise.all([
    sb.from("clientes").select("id, nome, agencia").in("id", ids).eq("arquivado", false),
    sb.from("relatorios_envio_destinos").select("cliente_id, jid, nome, tipo").in("cliente_id", ids),
  ]);
  const destino = new Map<string, any>((ds.data ?? []).map((d: any) => [d.cliente_id, d]));
  const etiquetaDe = (ag: string) => (["effect", "spike", "alt"].includes(norm(ag)) ? norm(ag) : "pessoal");
  const lote = crypto.randomUUID(), dia = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const linhas: any[] = [], semDestino: string[] = [];
  for (const k of cl.data ?? []) {
    const d = destino.get(k.id);
    if (!d) { semDestino.push(k.nome); continue; }
    linhas.push({
      rodada: `avulsa-${dia}`, cliente: k.nome, cliente_id: k.id, agencia: k.agencia ?? "pessoais", etiqueta: etiquetaDe(k.agencia ?? ""),
      chat_nome: d.nome, chat_tipo: d.tipo === "grupo" ? "grupo" : "privado", jid: d.jid, texto, texto_original: texto, anexos, motivo: "Mensagem avulsa",
      estado: "agendada", agendada_para: quando.toISOString(), lote,
    });
  }
  if (linhas.length) {
    const { error } = await sb.from("atendimento_sugestoes").insert(linhas);
    if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  } else await liberarAnexos(sb, anexos); // ninguém vai receber: o arquivo subido não serve mais
  return json(200, { ok: true, lote, agendadas: linhas.length, sem_destino: semDestino });
}

// ---- Entregas pendentes: cada passo vira uma sugestão agendada; o tick envia. Spec 2026-12-16-entregas-pendentes-design.md
const estadosLivres = ["falhou", "descartada", "pendente"];

async function entregaAgendar(c: any): Promise<Response> {
  const entregaId = typeof c.entrega_id === "string" ? c.entrega_id : "";
  const quando = c.quando == null ? new Date() : new Date(c.quando);
  if (!entregaId || Number.isNaN(quando.getTime())) return json(400, { ok: false, erro: "Informe a entrega e uma data válida." });
  const sb = banco();
  const { data: e } = await sb.from("entregas").select("id, titulo, cliente_id, expira_em").eq("id", entregaId).maybeSingle();
  if (!e?.cliente_id) return json(400, { ok: false, erro: "Escolha o cliente da entrega." });
  const [k, d, ps] = await Promise.all([
    sb.from("clientes").select("id, nome, agencia").eq("id", e.cliente_id).eq("arquivado", false).maybeSingle(),
    sb.from("relatorios_envio_destinos").select("jid, nome, tipo").eq("cliente_id", e.cliente_id).maybeSingle(),
    sb.from("entrega_passos").select("*, sugestao:atendimento_sugestoes(estado)").eq("entrega_id", entregaId).order("ordem"),
  ]);
  if (!k.data) return json(404, { ok: false, erro: "Cliente não encontrado." });
  if (!d.data) return json(200, { ok: true, agendadas: 0, sem_destino: true });
  const livres = (ps.data ?? []).filter((p: any) => !p.sugestao_id || estadosLivres.includes(p.sugestao?.estado));
  if (!livres.length) return json(400, { ok: false, erro: "Não há passo para agendar." });
  // Passos já agendados desta entrega saem antes: os livres entram depois deles, para a ordem da escada não quebrar.
  const ultimo = Math.max(0, ...(ps.data ?? []).filter((p: any) => p.sugestao?.estado === "agendada" && p.sugestao.agendada_para).map((p: any) => new Date(p.sugestao.agendada_para).getTime()));
  const horas = horariosDosPassos(new Date(Math.max(quando.getTime(), ultimo ? ultimo + 3000 : 0)), livres.length);
  const lote = crypto.randomUUID(), agencia = k.data.agencia ?? "pessoais";
  const etiqueta = ["effect", "spike", "alt"].includes(norm(agencia)) ? norm(agencia) : "pessoal";
  const linhas: any[] = [];
  for (let i = 0; i < livres.length; i++) {
    const p = livres[i];
    let texto = "", anexos: Anexo[] = [];
    if (p.tipo === "texto") {
      texto = String(p.texto ?? "").trim();
      if (texto.length > 4000) return json(400, { ok: false, erro: `Passo ${i + 1}: texto passa de 4000 caracteres.` });
    }
    else {
      const v = validarAnexos([{ ...p.anexo, ...(p.texto?.trim() ? { legenda: p.texto.trim() } : {}) }]);
      if (!v.ok) return json(400, { ok: false, erro: `Passo ${i + 1}: ${v.erro}` });
      anexos = v.valor;
    }
    if (!texto && !anexos.length) return json(400, { ok: false, erro: `Passo ${i + 1} está vazio.` });
    linhas.push({
      id: crypto.randomUUID(), rodada: `entrega-${entregaId}`, cliente: k.data.nome, cliente_id: k.data.id, agencia, etiqueta,
      chat_nome: d.data.nome, chat_tipo: d.data.tipo === "grupo" ? "grupo" : "privado", jid: d.data.jid, texto, texto_original: texto, anexos,
      motivo: "Mensagem avulsa", estado: "agendada", agendada_para: horas[i], lote,
    });
  }
  const antigas = livres.map((p: any) => p.sugestao_id).filter(Boolean);
  if (antigas.length) await sb.from("atendimento_sugestoes").update({ estado: "descartada", atualizado_em: new Date().toISOString() }).in("id", antigas).in("estado", estadosLivres);
  const { error } = await sb.from("atendimento_sugestoes").insert(linhas);
  if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  // Reserva com update condicional: se outra aba agendou o mesmo passo antes, a linha desta fica descartada (sem envio duplicado).
  const reservas = await Promise.all(livres.map((p: any, i: number) => {
    const q = sb.from("entrega_passos").update({ sugestao_id: linhas[i].id }).eq("id", p.id);
    return (p.sugestao_id ? q.eq("sugestao_id", p.sugestao_id) : q.is("sugestao_id", null)).select("id");
  }));
  const perdidas = linhas.filter((_, i) => !reservas[i].data?.length).map((l) => l.id);
  if (perdidas.length) await sb.from("atendimento_sugestoes").update({ estado: "descartada", atualizado_em: new Date().toISOString() }).in("id", perdidas);
  const nova = validadeAposAgendar(new Date(e.expira_em), quando);
  if (nova.toISOString() !== new Date(e.expira_em).toISOString()) await sb.from("entregas").update({ expira_em: nova.toISOString(), atualizado_em: new Date().toISOString() }).eq("id", entregaId);
  return json(200, { ok: true, lote, agendadas: linhas.length - perdidas.length, sem_destino: false });
}

async function entregaCancelar(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.passo_ids) ? c.passo_ids.filter((x: unknown) => typeof x === "string").slice(0, 100) : [];
  if (!ids.length) return json(400, { ok: false, erro: "Informe os passos." });
  const sb = banco();
  const { data: ps } = await sb.from("entrega_passos").select("id, sugestao_id").in("id", ids).not("sugestao_id", "is", null);
  const sugIds = (ps ?? []).map((p: any) => p.sugestao_id);
  if (!sugIds.length) return json(200, { ok: true, canceladas: 0 });
  // Só o que ainda está 'agendada' cancela (enviando já saiu). Arquivo fica: o passo volta a rascunho.
  const { data: desc, error } = await sb.from("atendimento_sugestoes").update({ estado: "descartada", atualizado_em: new Date().toISOString() }).in("id", sugIds).eq("estado", "agendada").select("id");
  if (error) return json(500, { ok: false, erro: error.message });
  const idsDesc = (desc ?? []).map((x: any) => x.id);
  if (idsDesc.length) await sb.from("entrega_passos").update({ sugestao_id: null }).in("sugestao_id", idsDesc);
  return json(200, { ok: true, canceladas: idsDesc.length });
}

async function entregaReordenar(c: any): Promise<Response> {
  const entregaId = typeof c.entrega_id === "string" ? c.entrega_id : "";
  const ordem: string[] = Array.isArray(c.ordem) ? c.ordem.filter((x: unknown) => typeof x === "string") : [];
  const sb = banco();
  const { data: ps } = await sb.from("entrega_passos").select("id, sugestao_id, sugestao:atendimento_sugestoes(estado, agendada_para)").eq("entrega_id", entregaId);
  const atuais = new Set((ps ?? []).map((p: any) => p.id));
  if (!entregaId || ordem.length !== atuais.size || !ordem.every((id) => atuais.has(id))) return json(400, { ok: false, erro: "A lista mudou, atualize a página." });
  await Promise.all(ordem.map((id, i) => sb.from("entrega_passos").update({ ordem: i }).eq("id", id)));
  const porId = new Map<string, any>((ps ?? []).map((p: any) => [p.id, p]));
  const horas = reordenarHorarios(ordem.map((id) => { const p = porId.get(id); return { id, agendadaPara: p.sugestao?.estado === "agendada" ? p.sugestao.agendada_para : null }; }));
  await Promise.all([...horas].map(([id, h]) => sb.from("atendimento_sugestoes").update({ agendada_para: h }).eq("id", porId.get(id).sugestao_id).eq("estado", "agendada")));
  return json(200, { ok: true });
}

/** Faxina de hora em hora: apaga entregas vencidas (e os arquivos), menos as que ainda têm passo por sair. */
async function limparEntregas(): Promise<Response> {
  const sb = banco();
  const { data: vencidas } = await sb.from("entregas").select("id").lt("expira_em", new Date().toISOString()).limit(100);
  let apagadas = 0;
  for (const e of vencidas ?? []) {
    const { data: ps } = await sb.from("entrega_passos").select("sugestao_id").eq("entrega_id", e.id).not("sugestao_id", "is", null);
    const sugIds = (ps ?? []).map((p: any) => p.sugestao_id);
    if (sugIds.length) {
      const { count } = await sb.from("atendimento_sugestoes").select("id", { count: "exact", head: true }).in("id", sugIds).in("estado", ["agendada", "enviando"]);
      if (count) continue;
    }
    try {
      const { chaves } = await r2({ acao: "listar", prefixo: `entregas/${e.id}/` });
      if (chaves?.length) await r2({ acao: "apagar", chaves });
    } catch (err) { console.error("limpar entregas:", (err as Error).message); continue; } // sem apagar o arquivo, não apaga a linha: tenta de novo na próxima hora
    await sb.from("entregas").delete().eq("id", e.id);
    apagadas++;
  }
  return json(200, { ok: true, apagadas });
}

const SISTEMA_MELHORAR = `Você reescreve uma mensagem de WhatsApp que o André, gestor de tráfego pago, vai mandar a um cliente.
Regras:
- Português do Brasil, tom humano, próximo e profissional, como mensagem de WhatsApp: frases curtas, sem texto de e-mail.
- MELHORE a mensagem de verdade: corrija ortografia e pontuação, troque frases truncadas, repetidas ou confusas por frases claras e naturais, e tire rodeios. Sempre devolva uma versão com redação melhor que a original, mesmo que seja pequena. Não invente fatos, promessas, prazos, valores ou números.
- Mantenha todos os números e valores exatamente como estão. Nunca acrescente número que não esteja no texto ou no pedido.
- Mantenha menções (@Nome), emojis e quebras de linha que já existam. Não acrescente saudação ou despedida que não esteja no texto.
- Se vier um PEDIDO do André, aplique-o ao texto.
- Devolva só a mensagem pronta, sem comentários, sem aspas e sem título.`;

async function melhorar(c: any): Promise<Response> {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json(500, { ok: false, erro: "Falta o secret ANTHROPIC_API_KEY." });
  const id = typeof c.id === "string" ? c.id : "", pedido = typeof c.pedido === "string" ? c.pedido.trim().slice(0, 500) : "";
  const sb = banco();
  // Sem id: melhora um texto solto (aba Mensagens) e não grava nada.
  const solto = !id && typeof c.texto === "string" && c.texto.trim() ? c.texto.trim().slice(0, 4000) : null;
  const { data: achada } = solto ? { data: null } : await sb.from("atendimento_sugestoes").select("id, texto, texto_antes_ia, estado").eq("id", id).maybeSingle();
  const s: any = solto ? { texto: solto, texto_antes_ia: null, estado: "pendente" } : achada;
  if (!s) return json(404, { ok: false, erro: "Sugestão não encontrada." });
  if (!["pendente", "falhou"].includes(s.estado)) return json(409, { ok: false, erro: "Só dá para melhorar sugestão pendente ou que falhou." });
  const material = pedido ? `MENSAGEM:\n${s.texto}\n\nPEDIDO DO ANDRÉ:\n${pedido}` : s.texto;
  try {
    const r: any = await new Anthropic({ maxRetries: 1, timeout: 60_000 }).messages.create({
      model: Deno.env.get("CLAUDE_MODELO") || "claude-sonnet-5-5", max_tokens: 2500, system: SISTEMA_MELHORAR, messages: [{ role: "user", content: material }],
    });
    if (r.stop_reason === "max_tokens") return json(502, { ok: false, erro: "A mensagem é longa demais para a IA reescrever de uma vez. Divida em partes." });
    const novo = (r.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
    if (!novo) return json(502, { ok: false, erro: "A IA devolveu um texto vazio." });
    const sobra = numerosInventados(material, novo);
    if (sobra.length) return json(422, { ok: false, erro: `A IA acrescentou número que não estava no texto (${sobra.join(", ")}). Descartado.` });
    if (solto) return json(200, { ok: true, texto: novo });
    // texto_antes_ia guarda a versão anterior só na primeira melhora, para o Desfazer voltar ao texto do André.
    await sb.from("atendimento_sugestoes").update({ texto: novo, texto_antes_ia: s.texto_antes_ia ?? s.texto, atualizado_em: new Date().toISOString() }).eq("id", id);
    return json(200, { ok: true, texto: novo });
  } catch (e) {
    console.error("atendimento melhorar:", (e as any)?.status, (e as any)?.message);
    return json(502, { ok: false, erro: "Não foi possível falar com o Claude agora." });
  }
}

/** Chama a função r2 (arquivos no R2) com a chave interna. */
async function r2(corpo: Record<string, unknown>): Promise<any> {
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/r2`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-key": Deno.env.get("CRON_KEY") || "" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `r2 respondeu ${r.status}`);
  return j;
}

/** Apaga do R2 os arquivos que nenhuma mensagem ainda por sair (pendente, agendada, enviando, falhou) usa. Falha aqui só vai para o log. */
async function liberarAnexos(sb: any, anexos: Anexo[], manterPrefixo?: string) {
  try {
    const livres: string[] = [];
    for (const a of new Set(anexos.map((x) => x.chave).filter((k) => !manterPrefixo || !k.startsWith(manterPrefixo)))) {
      const { count } = await sb.from("atendimento_sugestoes").select("id", { count: "exact", head: true })
        .in("estado", ["pendente", "agendada", "enviando", "falhou"]).contains("anexos", [{ chave: a }]);
      if (!count) livres.push(a);
    }
    if (livres.length) await r2({ acao: "apagar", chaves: livres });
  } catch (e) { console.error("liberar anexos:", (e as Error).message); }
}

/** Baixa o arquivo e devolve em base64 (áudio é até 16 MB: acima disso o front manda como documento). */
async function baixarBase64(url: string): Promise<string> {
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`R2 respondeu ${r.status} ao baixar o áudio`);
  const b = new Uint8Array(await r.arrayBuffer());
  let bin = "";
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(bin);
}

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PRAZO_ENVIO_MS = 110_000;

/** Um passo do plano de envio. Devolve null se saiu, ou o motivo da falha. */
async function enviarPasso(p: Passo, jid: string, mentioned: string[]): Promise<string | null> {
  const inst = instBusiness();
  const mencoes = mentioned.length ? { mentioned: mentioned.map((j) => j.split("@")[0]) } : {};
  try {
    if (p.tipo === "texto") {
      const r = await evo(inst, "/message/sendText/{i}", { method: "POST", body: JSON.stringify({ number: jid, text: p.texto, ...mencoes }), signal: AbortSignal.timeout(PRAZO_ENVIO_MS) });
      return r.ok ? null : `Evolution ${r.status}: ${(await r.text()).slice(0, 200)}`;
    }
    const { url } = await r2({ acao: "ler", chave: p.anexo.chave });
    const corpo = p.tipo === "audio"
      // Voz gravada: a Evolution converte para ogg/opus. Vai em base64 porque ela confere o link com HEAD e o link assinado do R2 só aceita GET (403).
      ? { caminho: "/message/sendWhatsAppAudio/{i}", dados: { number: jid, audio: await baixarBase64(url), encoding: true } }
      : { caminho: "/message/sendMedia/{i}", dados: { number: jid, mediatype: p.mediatype, mimetype: p.anexo.mime, fileName: p.anexo.nome, media: url, ...(p.legenda ? { caption: p.legenda } : {}), ...mencoes } };
    const r = await evo(inst, corpo.caminho, { method: "POST", body: JSON.stringify(corpo.dados), signal: AbortSignal.timeout(PRAZO_ENVIO_MS) });
    return r.ok ? null : `Evolution ${r.status} em ${p.anexo.nome}: ${(await r.text()).slice(0, 200)}`;
  } catch (e: any) {
    const prazo = e?.name === "TimeoutError" || e?.name === "AbortError";
    return prazo ? "a Evolution demorou demais: confira no WhatsApp antes de reenviar" : String(e?.message || e).slice(0, 300);
  }
}

async function participantes(jid: string): Promise<{ jid: string; nome: string }[]> {
  const inst = instBusiness();
  const r = await evo(inst, `/group/participants/{i}?groupJid=${encodeURIComponent(jid)}`);
  if (!r.ok) throw new Error(`participantes ${r.status}`);
  const j = await r.json();
  const brutos: any[] = j?.participants ?? (Array.isArray(j) ? j : []);
  return await Promise.all(brutos.map(async (p) => {
    // Evolution 2.3+: p.id costuma vir como "...@lid"; o telefone (que a menção usa) vem em phoneNumber.
    const id: string = p.phoneNumber ?? p.jid ?? p.id ?? "";
    let nome: string = p.name ?? p.pushName ?? "";
    if (!nome && id) {
      // ponytail: uma chamada por participante sem nome; se o grupo for grande, trocar por um findContacts em lote.
      const f = await evo(inst, "/chat/findContacts/{i}", { method: "POST", body: JSON.stringify({ where: { remoteJid: id } }) }).then((x) => x.json()).catch(() => null);
      nome = (Array.isArray(f) ? f[0]?.pushName : f?.pushName) ?? "";
    }
    return { jid: id, nome };
  }));
}

/** Envia uma sugestão. Devolve o que gravar na linha. Nunca lança. */
async function enviarUma(sb: any, s: any): Promise<{ estado: "enviada" | "falhou"; erro?: string; aviso_mencao?: string | null }> {
  if (!s.jid) return { estado: "falhou", erro: "sem destino: escolha o grupo no cartão" };
  if (Deno.env.get("ATENDIMENTO_LIBERADO") !== "sim" && !lista("ENVIO_TESTE_JIDS").includes(s.jid)) return { estado: "falhou", erro: "trava de teste: destino não liberado" };
  const anexos: Anexo[] = Array.isArray(s.anexos) ? s.anexos : [];
  const { data: enviadas } = await sb.from("atendimento_sugestoes").select("jid, texto, anexos, enviada_em").eq("estado", "enviada").eq("jid", s.jid)
    .gte("enviada_em", new Date(Date.now() - 24 * 3600e3).toISOString());
  if (duplicado((enviadas ?? []).map((e: any) => ({ ...e, texto: assinaturaEnvio(e.texto, e.anexos) })), s.jid, assinaturaEnvio(s.texto, anexos), Date.now())) return { estado: "falhou", erro: "duplicado: o mesmo texto já foi enviado a este chat nas últimas 24 h" };
  let texto: string = s.texto, mentioned: string[] = [], aviso: string | null = null;
  const temArroba = s.chat_tipo === "grupo" && [texto, ...anexos.map((a) => a.legenda ?? "")].some((x) => x.includes("@"));
  if (temArroba) {
    try {
      const gente = await participantes(s.jid), sem: string[] = [];
      const casa = (x: string) => { if (!x.includes("@")) return x; const m = casarMencoes(x, gente); mentioned.push(...m.mentioned); sem.push(...m.sem); return m.texto; };
      texto = casa(texto);
      for (const a of anexos) if (a.legenda) a.legenda = casa(a.legenda);
      mentioned = [...new Set(mentioned)];
      if (sem.length) aviso = `menção sem correspondência: ${[...new Set(sem)].join(", ")}`;
    } catch (e: any) { aviso = `menções não verificadas (${String(e?.message || e).slice(0, 80)})`; }
  }
  const passos = planoDeEnvio(texto, anexos);
  if (!passos.length) return { estado: "falhou", erro: "mensagem vazia", aviso_mencao: aviso };
  for (let i = 0; i < passos.length; i++) {
    if (i) await dorme(2000); // mantém a ordem no WhatsApp
    const falha = await enviarPasso(passos[i], s.jid, mentioned);
    if (falha) return { estado: "falhou", erro: i ? `saiu ${i} de ${passos.length}, depois falhou (confira no WhatsApp antes de reenviar): ${falha}` : falha, aviso_mencao: aviso };
  }
  return { estado: "enviada", aviso_mencao: aviso };
}

const JANELA_MS = 100_000; // cada execução trabalha até ~100 s; a próxima (1 min depois) continua de onde parou
async function tick(): Promise<Response> {
  const sb = banco();
  const agora = () => new Date().toISOString();
  // lease: só um runner por vez
  const { data: lease } = await sb.from("atendimento_fila").update({ ate: new Date(Date.now() + 130_000).toISOString() }).eq("id", 1).lt("ate", agora()).select("proximo_em");
  if (!lease?.length) return json(200, { ok: true, enviadas: 0, falhas: 0, obs: "outro runner ativo" });
  const fim = Date.now() + JANELA_MS;
  let enviadas = 0, falhas = 0, proximoEm: string | null = lease[0].proximo_em;
  try {
    // 'enviando' com lease vencido: não reenvia sozinho (pode já ter saído)
    await sb.from("atendimento_sugestoes").update({ estado: "falhou", erro: "interrompida: confira no WhatsApp antes de reenviar", atualizado_em: agora() }).eq("estado", "enviando").lt("enviando_ate", agora());
    while (Date.now() < fim) {
      const espera = esperaAte(proximoEm, Date.now());
      if (Date.now() + espera > fim) break;
      if (espera) await dorme(espera);
      const { data: prox } = await sb.from("atendimento_sugestoes").select("*").eq("estado", "agendada").lte("agendada_para", agora()).order("agendada_para").order("criado_em").limit(1);
      if (!prox?.length) break;
      const { data: pego } = await sb.from("atendimento_sugestoes").update({ estado: "enviando", enviando_ate: new Date(Date.now() + 180_000).toISOString() }).eq("id", prox[0].id).eq("estado", "agendada").select("*");
      if (!pego?.length) continue;
      const s = pego[0];
      const r = await enviarUma(sb, s);
      await sb.from("atendimento_sugestoes").update({ estado: r.estado, erro: r.erro ?? null, aviso_mencao: r.aviso_mencao ?? null, enviada_em: r.estado === "enviada" ? agora() : null, enviando_ate: null, atualizado_em: agora() }).eq("id", s.id);
      r.estado === "enviada" ? enviadas++ : falhas++;
      if (r.estado === "enviada" && s.anexos?.length) await liberarAnexos(sb, s.anexos);
      proximoEm = new Date(Date.now() + pausaAleatoria()).toISOString();
      await sb.from("atendimento_fila").update({ proximo_em: proximoEm }).eq("id", 1);
      await fecharLote(sb, s.lote);
    }
  } finally {
    await sb.from("atendimento_fila").update({ ate: "epoch" }).eq("id", 1);
  }
  return json(200, { ok: true, enviadas, falhas });
}

// Resumo do lote quando acabou o último item (só para lotes de mais de uma mensagem).
async function fecharLote(sb: any, lote: string | null) {
  if (!lote) return;
  const { data } = await sb.from("atendimento_sugestoes").select("estado").eq("lote", lote);
  const todas = data ?? [];
  if (todas.length < 2 || todas.some((x: any) => x.estado === "agendada" || x.estado === "enviando")) return;
  const ok = todas.filter((x: any) => x.estado === "enviada").length, falhou = todas.filter((x: any) => x.estado === "falhou").length;
  const aviso = await avisar(resumoLote(ok, falhou));
  if (aviso !== "ok") console.error("resumo do lote:", aviso);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "Use POST." });
  const corpo = await req.json().catch(() => ({}));
  const acao = corpo?.acao;
  if (acao === "sugestoes" || acao === "alerta" || acao === "resolvido" || acao === "pular") {
    if (!chaveGrokOk(req)) return json(401, { ok: false, erro: "Chave inválida." });
    if (acao === "pular") return await porPular();
    return acao === "sugestoes" ? await porSugestoes(corpo) : acao === "alerta" ? await porAlerta(corpo) : await porResolvido(corpo);
  }
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "Acesso negado." });
  if (acao === "agendar") return await agendar(corpo);
  if (acao === "cancelar") return await cancelar(corpo);
  if (acao === "reagendar") return await reagendar(corpo);
  if (acao === "melhorar") return await melhorar(corpo);
  if (acao === "avulsa") return await avulsa(corpo);
  if (acao === "entrega_agendar") return await entregaAgendar(corpo);
  if (acao === "entrega_cancelar") return await entregaCancelar(corpo);
  if (acao === "entrega_reordenar") return await entregaReordenar(corpo);
  if (acao === "limpar_entregas") return await limparEntregas();
  if (acao === "responder_alerta") return await responderAlerta(corpo);
  if (acao === "tick") return await tick();
  return json(400, { ok: false, erro: "Ação desconhecida." });
});
