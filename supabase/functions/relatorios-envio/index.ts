// supabase/functions/relatorios-envio/index.ts
// Envio dos relatórios pelo WhatsApp (Evolution, instância "André Lopes - Business").
// POST { acao: "atualizar_grupos" } -> 202 { ok: true }. A Evolution leva ~2 min para listar os grupos,
//   então a lista é buscada em segundo plano e gravada em relatorios_envio_grupos; o seletor do app lê dessa tabela.
// POST { acao: "enviar", clientes: [id], origem?: "botao"|"agendado", destino_teste?: jid } -> 202 { ok: true, aceitos }
//   Envia em segundo plano a sequência (abertura, relatório, fecho) de cada cliente para o destino dele e grava uma
//   linha em relatorios_envio_log por cliente. TRAVA: sem o secret ENVIO_LIBERADO=sim, só sai para os destinos de
//   ENVIO_TESTE_JIDS (jids separados por vírgula); qualquer outro destino é pulado e registrado. destino_teste manda o
//   relatório do cliente para um destino de teste sem mexer no destino real dele (só aceita jid da lista de teste).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado } from "../_comum/acesso.ts";
import { evo as evoBase, instBusiness } from "../_comum/evolution.ts";
import { gerarParaCliente } from "./gerar.ts";
import { chaveGrupo } from "../atendimento/regras.ts";
import { montarMensagens, type BlocoEnvio, type MensagemEnvio } from "../_shared/relatoriosEnvioBlocos.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

const evo = (caminho: string, init: RequestInit = {}) => evoBase(instBusiness(), caminho, init);

async function atualizarGrupos() {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const r = await evo("/group/fetchAllGroups/{i}?getParticipants=false");
  if (!r.ok) throw new Error(`Evolution ${r.status}`);
  const lista: any[] = await r.json();
  const linhas = lista
    .filter((g) => g?.id && g?.subject)
    .map((g) => ({ jid: g.id, nome: String(g.subject), membros: g.size ?? null, atualizado_em: new Date().toISOString() }));
  for (let i = 0; i < linhas.length; i += 200) {
    const { error } = await sb.from("relatorios_envio_grupos").upsert(linhas.slice(i, i + 200));
    if (error) throw error;
  }
  // grupos que o número não participa mais saem do cache (lista vazia ou bem menor que o cache = resposta incompleta da Evolution: não apaga nada)
  const ids = linhas.map((l) => l.jid);
  const { count: antes } = await sb.from("relatorios_envio_grupos").select("jid", { count: "exact", head: true });
  if (ids.length && ids.length >= (antes ?? 0) * 0.8) await sb.from("relatorios_envio_grupos").delete().not("jid", "in", `(${ids.map((x) => `"${x}"`).join(",")})`);
  // sugestão de grupo que ficou sem destino porque o grupo era novo demais para o cache: casa agora, só se o nome for único
  const { data: soltas } = await sb.from("atendimento_sugestoes").select("id, chat_nome").eq("estado", "pendente").eq("chat_tipo", "grupo").is("jid", null);
  for (const s of soltas ?? []) {
    const achados = linhas.filter((l) => chaveGrupo(l.nome) === chaveGrupo(s.chat_nome));
    if (achados.length === 1) await sb.from("atendimento_sugestoes").update({ jid: achados[0].jid }).eq("id", s.id).is("jid", null);
  }
}

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lista = (k: string) => (Deno.env.get(k) || "").split(",").map((x) => x.trim()).filter(Boolean);

async function imagemBase64(caminho: string): Promise<{ b64: string; mime: string }> {
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/r2?c=${encodeURIComponent("arquivos/" + caminho)}`);
  if (!r.ok) throw new Error(`imagem ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { b64: btoa(bin), mime: r.headers.get("content-type")?.split(";")[0] || "image/png" };
}

async function mandar(jid: string, m: MensagemEnvio) {
  let r: Response;
  if (m.tipo === "texto") {
    r = await evo("/message/sendText/{i}", { method: "POST", body: JSON.stringify({ number: jid, text: m.texto }) });
  } else {
    const { b64, mime } = await imagemBase64(m.imagem_caminho);
    r = await evo("/message/sendMedia/{i}", {
      method: "POST",
      body: JSON.stringify({ number: jid, mediatype: "image", mimetype: mime, caption: m.legenda || "", media: b64, fileName: m.imagem_caminho.split("/").pop() }),
    });
  }
  if (!r.ok) throw new Error(`Evolution ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// Cadência (André): dentro do destino, a abertura sai e o relatório vem de 1 a 5 s depois (sorteio). Entre destinos a
// pausa é maior, também sorteada: média = folga que sobra / destinos (teto de 30 s), cada pausa de 60% a 140% dela.
// O lote inteiro termina em até 10 min no pior caso. A edge function é morta em 150 s (limite de relógio do plano; em
// 04/12/2026 um lote de 13 morreu no 5º cliente por isso). Então cada execução trabalha até ~90 s e chama a si mesma
// (x-cron-key) com os clientes que faltam, mantendo o mesmo prazo final.
const LIMITE_TOTAL_MS = 10 * 60_000;
const MARGEM_MS = 60_000;        // rede, upload de imagem e logs
const FATIA_MS = 90_000;         // tempo máximo de cada execução antes de passar a vez (a pausa entre destinos conta)
const INTRA_MIN_MS = 1000, INTRA_MAX_MS = 5000;
const ENTRE_MEDIA_MAX_MS = 30_000;
const pausaIntra = () => dorme(INTRA_MIN_MS + Math.random() * (INTRA_MAX_MS - INTRA_MIN_MS));

async function enviar(ids: string[], origem: string, forcado: string | null, fimMs = Date.now() + LIMITE_TOTAL_MS) {
  const inicioFatia = Date.now();
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const liberado = Deno.env.get("ENVIO_LIBERADO") === "sim";
  const teste = lista("ENVIO_TESTE_JIDS");
  const origemLog = liberado ? origem : "teste";
  const [cl, ag, de, ge, sq] = await Promise.all([
    sb.from("clientes").select("id, nome, agencia").in("id", ids),
    sb.from("agencias").select("id, nome"),
    sb.from("relatorios_envio_destinos").select("cliente_id, jid, sequencia_modo").in("cliente_id", ids),
    sb.from("relatorios_gerados").select("cliente_id, texto").in("cliente_id", ids),
    sb.from("relatorios_envio_sequencias").select("agencia, cliente_id, blocos"),
  ]);
  const nomeAg = new Map<string, string>((ag.data ?? []).map((a: any) => [a.id, a.nome]));
  const destino = new Map<string, any>((de.data ?? []).map((d: any) => [d.cliente_id, d]));
  const texto = new Map<string, string>((ge.data ?? []).map((g: any) => [g.cliente_id, g.texto]));
  const seqAg = new Map<string, any>((sq.data ?? []).filter((x: any) => x.agencia).map((x: any) => [x.agencia, x.blocos]));
  const seqCl = new Map<string, any>((sq.data ?? []).filter((x: any) => x.cliente_id).map((x: any) => [x.cliente_id, x.blocos]));
  const log = async (cliente_id: string, destino_jid: string | null, status: string, erro?: string) => {
    await sb.from("relatorios_envio_log").insert({ cliente_id, destino_jid, origem: origemLog, status, erro: erro ?? null });
  };

  const grupos = new Map<string, { clientes: string[]; relatorios: string[]; blocos: BlocoEnvio[] | null }>();
  for (const c of cl.data ?? []) {
    const d = destino.get(c.id);
    const jid: string | null = forcado ?? d?.jid ?? null;
    if (!texto.has(c.id)) { await log(c.id, jid, "pulado", "sem relatório gerado nas últimas 24 h"); continue; }
    if (!jid) { await log(c.id, null, "pulado", "cliente sem grupo ou contato"); continue; }
    if (!liberado && !teste.includes(jid)) { await log(c.id, jid, "pulado", "trava de teste: destino não liberado"); continue; }
    const modo = d?.sequencia_modo ?? "agencia";
    const blocos = modo === "nenhuma" ? null : modo === "propria" ? seqCl.get(c.id) ?? null : seqAg.get(nomeAg.get(c.agencia) ?? c.agencia) ?? null;
    const g = grupos.get(jid) ?? { clientes: [], relatorios: [], blocos };
    g.clientes.push(c.id); g.relatorios.push(texto.get(c.id)!);
    grupos.set(jid, g);
  }
  const fila = [...grupos.entries()];
  let intra = 0;
  for (const [, g] of fila) intra += Math.max(0, montarMensagens(g.blocos, g.relatorios).length - 1);
  const folga = Math.max(0, fimMs - Date.now() - MARGEM_MS - intra * INTRA_MAX_MS);
  const mediaEntre = Math.min(ENTRE_MEDIA_MAX_MS, folga / (Math.max(1, fila.length) * 1.4));
  for (let k = 0; k < fila.length; k++) {
    const [jid, g] = fila[k];
    if (Date.now() > fimMs) {
      for (const [j2, g2] of fila.slice(k)) for (const id of g2.clientes) await log(id, j2, "falhou", "passou do limite de 10 min do lote");
      return;
    }
    if (k && Date.now() - inicioFatia > FATIA_MS) { await passarAVez(fila.slice(k), origem, forcado, fimMs, log); return; }
    try {
      const msgs = montarMensagens(g.blocos, g.relatorios);
      for (let i = 0; i < msgs.length; i++) { if (i) await pausaIntra(); await mandar(jid, msgs[i]); }
      for (const id of g.clientes) await log(id, jid, "enviado");
    } catch (e: any) {
      for (const id of g.clientes) await log(id, jid, "falhou", String(e?.message || e).slice(0, 300));
    }
    if (k < fila.length - 1) {
      const pausa = mediaEntre * (0.6 + Math.random() * 0.8);
      // a pausa não pode estourar a fatia: passa a vez antes de dormir
      if (Date.now() - inicioFatia + pausa > FATIA_MS) { await passarAVez(fila.slice(k + 1), origem, forcado, fimMs, log); return; }
      await dorme(pausa);
    }
  }
}

// Chama a própria função com os clientes que faltam (nova execução, novo relógio de 150 s). Se a chamada falhar,
// registra "falhou" para cada um em vez de deixar o lote sumir sem aviso.
async function passarAVez(resto: [string, { clientes: string[] }][], origem: string, forcado: string | null, fimMs: number, log: (id: string, jid: string | null, st: string, erro?: string) => Promise<void>) {
  const ids = resto.flatMap(([, g]) => g.clientes);
  let erro = "";
  for (let t = 0; t < 3; t++) {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/relatorios-envio`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-cron-key": Deno.env.get("CRON_KEY") || "" },
      body: JSON.stringify({ acao: "enviar", clientes: ids, origem, destino_teste: forcado, fim_ms: fimMs }),
    }).catch((e) => e);
    if (r instanceof Response && r.ok) return;
    erro = r instanceof Response ? `HTTP ${r.status}` : String(r?.message || r);
    await dorme(2000);
  }
  for (const [j, g] of resto) for (const id of g.clientes) await log(id, j, "falhou", `não passou para a próxima parte do lote (${erro})`);
}

// Agendamento: gera o relatório de cada cliente no servidor (5 por vez), grava em relatorios_gerados e dispara o envio.
// ponytail: não espera o dado do dia chegar (usa o que há até ontem); esperar até 2 h se for preciso medir atraso.
async function rodarAgendamento(ag: any) {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const ids: string[] = ag.clientes ?? [], prontos: string[] = [];
  for (let i = 0; i < ids.length; i += 5) {
    await Promise.all(ids.slice(i, i + 5).map(async (id) => {
      try {
        const g: any = await gerarParaCliente(sb, id);
        if (g.erro) throw new Error(g.erro);
        const { error } = await sb.from("relatorios_gerados").upsert({ cliente_id: id, texto: g.texto, ini: g.ini, fim: g.fim, plataformas: g.plataformas, criado_em: new Date().toISOString() });
        if (error) throw new Error(error.message);
        prontos.push(id);
      } catch (e: any) {
        await sb.from("relatorios_envio_log").insert({ cliente_id: id, origem: "agendado", status: "falhou", erro: `geração: ${String(e?.message || e).slice(0, 250)}`, agendamento_id: ag.id });
      }
    }));
  }
  if (prontos.length) await enviar(prontos, "agendado", ag.destino_teste ?? null);
  // O fechamento (resumo no WhatsApp + estado "feito") é feito pelo tick quando todos têm resultado no log.
  if (!prontos.length) await fechar(sb, ag);
}

// Resumo para o André: vai para ENVIO_RESUMO_JID; sem ele, para o primeiro grupo da lista de teste (nunca para cliente).
async function fechar(sb: any, ag: any) {
  const { data: tomado } = await sb.from("relatorios_envio_agendamentos").update({ estado: "feito" }).eq("id", ag.id).eq("estado", "rodando").select();
  if (!tomado?.length) return;
  const { data: logs } = await sb.from("relatorios_envio_log").select("cliente_id, status, erro, criado_em").in("cliente_id", ag.clientes).gte("criado_em", ag.iniciado_em).order("criado_em");
  const ult = new Map<string, any>((logs ?? []).map((l: any) => [l.cliente_id, l]));
  const { data: cls } = await sb.from("clientes").select("id, nome").in("id", ag.clientes);
  const nome = new Map<string, string>((cls ?? []).map((c: any) => [c.id, c.nome]));
  const ok = [...ult.values()].filter((l) => l.status === "enviado").length;
  const ruins = ag.clientes.map((id: string) => ({ id, l: ult.get(id) })).filter((x: any) => x.l?.status !== "enviado");
  const texto = `📬 Envio agendado: ${ok} de ${ag.clientes.length} enviados.` + (ruins.length ? `

Não saíram:
` + ruins.map((x: any) => `- ${nome.get(x.id) ?? x.id}: ${x.l ? `${x.l.status}${x.l.erro ? ` (${x.l.erro})` : ""}` : "sem resultado"}`).join("\n") : "");
  // IA falhou na geração: o relatório saiu sem a seção de recomendações
  const { data: gs } = await sb.from("relatorios_gerados").select("cliente_id, texto").in("cliente_id", ag.clientes);
  const semRec = (gs ?? []).filter((g: any) => ult.get(g.cliente_id)?.status === "enviado" && !String(g.texto).includes("Recomendações")).map((g: any) => nome.get(g.cliente_id) ?? g.cliente_id);
  const aviso = semRec.length ? `

Enviados sem recomendações (IA falhou): ${semRec.join(", ")}` : "";
  const jid = Deno.env.get("ENVIO_RESUMO_JID") || lista("ENVIO_TESTE_JIDS").find((j) => j.endsWith("@g.us"));
  // Instância própria do resumo ("André Lopes - API"), para não sair pelo número que envia aos clientes. Se ela falhar, tenta a de envio
  // e a falha fica gravada no agendamento (o André vê em vermelho na tela Agendar).
  const inst = Deno.env.get("RESUMO_INSTANCE"), chave = Deno.env.get("RESUMO_INSTANCE_KEY");
  let falha = "";
  if (jid && inst && chave) {
    const r = await fetch(`${Deno.env.get("EVOLUTION_URL")}/message/sendText/${encodeURIComponent(inst)}`, { method: "POST", headers: { apikey: chave, "Content-Type": "application/json" }, body: JSON.stringify({ number: jid, text: texto + aviso }) }).catch((e) => e);
    if (!(r instanceof Response) || !r.ok) falha = `instância ${inst}: ${r instanceof Response ? r.status : r?.message}`;
  } else if (!jid) falha = "sem destino do resumo";
  if (jid && (falha || !(inst && chave))) {
    const e = await mandar(jid, { tipo: "texto", texto: texto + aviso }).then(() => "", (x) => String(x?.message || x));
    falha = e ? `${falha ? falha + "; " : ""}instância de envio: ${e}` : falha ? `${falha} (saiu pela instância de envio)` : "";
  }
  if (falha) { console.error("resumo", falha); await sb.from("relatorios_envio_agendamentos").update({ resumo_erro: falha.slice(0, 300) }).eq("id", ag.id); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "Use POST." });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "Acesso negado." });
  const corpo = await req.json().catch(() => ({}));
  const { acao } = corpo;
  if (acao === "enviar") {
    const ids: string[] = Array.isArray(corpo.clientes) ? corpo.clientes.filter((x: unknown) => typeof x === "string").slice(0, 100) : [];
    if (!ids.length) return json(400, { ok: false, erro: "Informe os clientes." });
    const forcado = typeof corpo.destino_teste === "string" ? corpo.destino_teste : null;
    if (forcado && !lista("ENVIO_TESTE_JIDS").includes(forcado)) return json(403, { ok: false, erro: "destino_teste fora da lista de teste." });
    const origem = corpo.origem === "agendado" ? "agendado" : "botao";
    // @ts-ignore EdgeRuntime existe no Supabase
    EdgeRuntime.waitUntil(enviar(ids, origem, forcado, typeof corpo.fim_ms === "number" && corpo.fim_ms > Date.now() ? Math.min(corpo.fim_ms, Date.now() + LIMITE_TOTAL_MS) : undefined).catch((e) => console.error("enviar", e?.message || e)));
    return json(202, { ok: true, aceitos: ids.length });
  }
  if (acao === "tick") {
    // Chamado a cada minuto pelo cron. Pega os agendamentos vencidos e marca 'rodando' antes de começar (não roda duas vezes).
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    // Fecha os que já terminaram: todos com resultado no log, ou 14 min desde o início (lote tem teto de 10 min).
    const { data: andando } = await sb.from("relatorios_envio_agendamentos").select("*").eq("estado", "rodando");
    for (const ag of andando ?? []) {
      const { data: l } = await sb.from("relatorios_envio_log").select("cliente_id").in("cliente_id", ag.clientes).gte("criado_em", ag.iniciado_em);
      const feitos = new Set((l ?? []).map((x: any) => x.cliente_id));
      if (ag.clientes.every((id: string) => feitos.has(id)) || Date.now() - new Date(ag.iniciado_em).getTime() > 14 * 60_000) {
        // @ts-ignore EdgeRuntime existe no Supabase
        EdgeRuntime.waitUntil(fechar(sb, ag).catch((e) => console.error("fechar", e?.message || e)));
      }
    }
    const { data } = await sb.from("relatorios_envio_agendamentos").update({ estado: "rodando", iniciado_em: new Date().toISOString() })
      .eq("estado", "agendado").lte("quando", new Date().toISOString()).select();
    for (const ag of data ?? []) {
      // @ts-ignore EdgeRuntime existe no Supabase
      EdgeRuntime.waitUntil(rodarAgendamento(ag).catch((e) => console.error("agendamento", e?.message || e)));
    }
    return json(200, { ok: true, iniciados: (data ?? []).length });
  }
  if (acao === "gerar_teste") {
    // Só gera e devolve o texto (com a IA); não grava nem envia nada. Serve para validar a geração no servidor.
    if (typeof corpo.cliente !== "string") return json(400, { ok: false, erro: "Informe o cliente." });
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    return json(200, { ok: true, ...(await gerarParaCliente(sb, corpo.cliente)) });
  }
  if (acao === "atualizar_grupos") {
    // @ts-ignore EdgeRuntime existe no Supabase
    EdgeRuntime.waitUntil(atualizarGrupos().catch((e) => console.error("atualizar_grupos", e?.message || e)));
    return json(202, { ok: true });
  }
  return json(400, { ok: false, erro: "Ação desconhecida." });
});
