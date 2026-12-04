// src/lib/relatoriosApi.ts
// Acesso ao banco da aba Relatórios. Tabelas novas ainda fora dos tipos gerados do Supabase: `as any` no from(), como em taxasGuardadas.ts.
import { supabase } from "@/integrations/supabase/client";
import { filtroClienteDisponivel } from "@/lib/churn";
import type { Linha, Rede } from "@/lib/relatoriosCalculo";
import { hojeSP, janelasDoSincronizar } from "@/lib/relatoriosPeriodo";
import { divergencias, somarBanco } from "@/lib/relatoriosConferir";
import type { LinhaImport } from "@/lib/relatoriosCsv";
import type { AnuncioDia } from "@/lib/relatoriosMontar";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

export interface ClienteRel { id: string; nome: string; agencia: string }
export interface ContaRel { id: string; cliente_id: string | null; plataforma: Rede; conta_id: string; conta_nome: string; grupo: string | null; ultimo_envio: string | null; top_criativos: boolean }
export interface TemplateRel { id: string; plataforma: Rede; nome: string; metricas: string[] }
export type UsoRel = Record<string, Partial<Record<Rede, string>>>;
/** `marca`: marcaNumeros() do relatório na hora em que a IA fez as recomendações (null = sem marca, trata como velha). */
export interface SemanaRel { semana: string; descricao: string; sem_descricao?: boolean; acoes: string[]; ajustes: { rede: Rede; valor: number }[]; recomendacoes?: string[]; fechamento?: string; marca?: string | null }
export interface GeradoRel { cliente_id: string; texto: string; ini: string; fim: string; plataformas: Rede[]; criado_em: string }

export async function listarClientes(): Promise<ClienteRel[]> {
  const { data, error } = await supabase.from("clientes").select("id, nome, agencia").eq("arquivado", false).or(filtroClienteDisponivel()).order("nome");
  if (error) throw error;
  return (data ?? []) as ClienteRel[];
}

export async function listarContas(): Promise<ContaRel[]> {
  const { data, error } = await t("relatorios_contas").select("id, cliente_id, plataforma, conta_id, conta_nome, grupo, ultimo_envio, top_criativos").eq("ativa", true).order("conta_nome");
  if (error) throw error;
  return data ?? [];
}

export async function ligarConta(contaId: string, clienteId: string | null, plataforma: Rede): Promise<void> {
  if (clienteId) ok(await t("relatorios_contas").update({ cliente_id: null }).eq("cliente_id", clienteId).eq("plataforma", plataforma));
  ok(await t("relatorios_contas").update(clienteId ? { cliente_id: clienteId, ativa: true } : { cliente_id: null }).eq("id", contaId)); // ligar já liga a sincronização (a rotina e o botão só leem conta ativa)
}

export async function criarConta(plataforma: Rede, contaId: string, nome: string, grupo: string): Promise<void> {
  ok(await t("relatorios_contas").insert({ plataforma, conta_id: contaId.trim(), conta_nome: nome.trim(), grupo: grupo.trim() || null }));
}

export async function ultimoEnvioGoogle(): Promise<string | null> {
  const { data, error } = await t("relatorios_contas").select("ultimo_envio").eq("plataforma", "google").not("ultimo_envio", "is", null).order("ultimo_envio", { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0]?.ultimo_envio ?? null;
}

export async function listarTemplates(): Promise<TemplateRel[]> {
  const { data, error } = await t("relatorios_templates").select("id, plataforma, nome, metricas").order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function salvarTemplate(x: { id?: string; plataforma: Rede; nome: string; metricas: string[] }): Promise<string> {
  const linha = { plataforma: x.plataforma, nome: x.nome.trim(), metricas: x.metricas };
  if (x.id) { ok(await t("relatorios_templates").update(linha).eq("id", x.id)); return x.id; }
  const { data, error } = await t("relatorios_templates").insert(linha).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}
export async function excluirTemplate(id: string): Promise<void> { ok(await t("relatorios_templates").delete().eq("id", id)); }

export async function listarUso(): Promise<UsoRel> {
  const { data, error } = await t("relatorios_template_uso").select("cliente_id, plataforma, template_id");
  if (error) throw error;
  const uso: UsoRel = {};
  for (const r of data ?? []) (uso[r.cliente_id] ??= {})[r.plataforma as Rede] = r.template_id;
  return uso;
}
export async function aplicarTemplate(templateId: string, plataforma: Rede, marcar: string[], desmarcar: string[]): Promise<void> {
  if (marcar.length) ok(await t("relatorios_template_uso").upsert(marcar.map((c) => ({ cliente_id: c, plataforma, template_id: templateId })), { onConflict: "cliente_id,plataforma" }));
  if (desmarcar.length) ok(await t("relatorios_template_uso").delete().eq("template_id", templateId).eq("plataforma", plataforma).in("cliente_id", desmarcar));
}

export async function listarSemanas(): Promise<Record<string, SemanaRel>> {
  const { data, error } = await t("relatorios_semana").select("cliente_id, semana, descricao, sem_descricao, acoes, ajustes, recomendacoes, fechamento, recomendacoes_marca");
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: any) => [r.cliente_id, { semana: r.semana, descricao: r.descricao, sem_descricao: !!r.sem_descricao, acoes: r.acoes, ajustes: r.ajustes, recomendacoes: r.recomendacoes ?? [], fechamento: r.fechamento ?? "", marca: r.recomendacoes_marca ?? null }]));
}
export async function salvarSemana(clienteId: string, s: SemanaRel): Promise<void> {
  ok(await t("relatorios_semana").upsert({ cliente_id: clienteId, semana: s.semana, descricao: s.descricao, sem_descricao: !!s.sem_descricao, acoes: s.acoes, ajustes: s.ajustes, recomendacoes: s.recomendacoes ?? [], fechamento: s.fechamento ?? "", recomendacoes_marca: s.recomendacoes?.length ? s.marca ?? null : null, atualizado_em: new Date().toISOString() }, { onConflict: "cliente_id" }));
}

export async function listarOcultos(): Promise<{ clientes: Set<string>; agencias: Set<string>; desativados: Set<string> }> {
  const { data, error } = await t("relatorios_ocultos").select("tipo, ref");
  if (error) throw error;
  const rows = (data ?? []) as { tipo: string; ref: string }[];
  return { clientes: new Set(rows.filter((r) => r.tipo === "cliente").map((r) => r.ref)), agencias: new Set(rows.filter((r) => r.tipo === "agencia").map((r) => r.ref)), desativados: new Set(rows.filter((r) => r.tipo === "desativado").map((r) => r.ref)) };
}
export async function definirOculto(tipo: "cliente" | "agencia" | "desativado", ref: string, oculto: boolean): Promise<void> {
  if (oculto) ok(await t("relatorios_ocultos").upsert({ tipo, ref }, { onConflict: "tipo,ref" }));
  else ok(await t("relatorios_ocultos").delete().eq("tipo", tipo).eq("ref", ref));
}

/** Anúncios por dia (só contas com top_criativos), todas as páginas. */
export async function anunciosDaConta(contaId: string, desde: string, ate: string): Promise<AnuncioDia[]> {
  const out: AnuncioDia[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await t("relatorios_anuncios_dia").select("campanha, anuncio_id, anuncio, data, investimento, leads").eq("conta", contaId).gte("data", desde).lte("data", ate).order("data").order("anuncio_id").range(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

/** Linhas que encostam no intervalo [desde, ate], todas as páginas (o Supabase corta em 1000). */
export async function linhasDaConta(contaId: string, desde: string, ate: string): Promise<(Linha & { campanha: string })[]> {
  const out: (Linha & { campanha: string })[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await t("relatorios_metricas_dia").select("campanha, data, data_fim, m").eq("conta", contaId).gte("data_fim", desde).lte("data", ate).order("data").order("id").range(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

export async function importarLinhas(contaId: string, linhas: LinhaImport[]): Promise<void> {
  const rows = linhas.map((l) => ({ conta: contaId, campanha: l.campanha, data: l.data, data_fim: l.data_fim ?? l.data, m: l.m, atualizado_em: new Date().toISOString() }));
  for (let i = 0; i < rows.length; i += 500) ok(await t("relatorios_metricas_dia").upsert(rows.slice(i, i + 500), { onConflict: "conta,campanha,data,data_fim" }));
}

export async function salvarGerado(g: { cliente_id: string; texto: string; ini: string; fim: string; plataformas: Rede[] }): Promise<void> {
  ok(await t("relatorios_gerados").upsert({ ...g, criado_em: new Date().toISOString() }, { onConflict: "cliente_id" }));
}
export interface GravacaoRel { id: string; cliente_nome: string; plataforma: string; nome: string; status: "pendente" | "gravando" | "gravado" | "ja_existia" | "erro"; erro: string | null; criado_em: string }
/** Enfileira as notas; o agente local (tools/vault-agent) grava no Obsidian. Só barra o que já está na fila; nota já gravada volta como "já existia" (se alguém apagou no vault, grava de novo). Erro antigo da mesma nota é substituído. */
export async function enfileirarGravacoes(notas: { cliente_id: string; cliente_nome: string; plataforma: string; nome: string; inicio: string; fim: string; conteudo: string }[]): Promise<number> {
  const nomes = notas.map((n) => n.nome);
  const { data, error } = await t("relatorios_gravacoes").select("nome, cliente_id").in("nome", nomes).in("status", ["pendente", "gravando"]);
  if (error) throw error;
  const ja = new Set((data ?? []).map((r: { nome: string; cliente_id: string }) => r.cliente_id + "|" + r.nome));
  const novas = notas.filter((n) => !ja.has(n.cliente_id + "|" + n.nome));
  if (novas.length) {
    ok(await t("relatorios_gravacoes").delete().eq("status", "erro").in("nome", novas.map((n) => n.nome)).in("cliente_id", novas.map((n) => n.cliente_id)));
    ok(await t("relatorios_gravacoes").insert(novas));
  }
  return novas.length;
}
export async function listarGravacoes(): Promise<GravacaoRel[]> {
  const { data, error } = await t("relatorios_gravacoes").select("id, cliente_nome, plataforma, nome, status, erro, criado_em").gte("criado_em", new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()).order("criado_em", { ascending: false }).limit(100);
  if (error) throw error;
  return data ?? [];
}
export async function listarGerados(): Promise<Record<string, GeradoRel>> {
  const { data, error } = await t("relatorios_gerados").select("cliente_id, texto, ini, fim, plataformas, criado_em").gte("criado_em", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: GeradoRel) => [r.cliente_id, r]));
}

export async function chamarFuncao(nome: string, corpo: BodyInit, tipo: string, falha: string): Promise<any> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sessão expirada. Entre de novo.");
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${nome}`, {
    method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": tipo }, body: corpo,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.erro ?? falha);
  return j;
}

/** Ditado: manda o áudio gravado e recebe o texto (com pontuação e os termos do nicho). */
export async function transcreverAudio(audio: Blob): Promise<string> {
  return (await chamarFuncao("relatorios-voz", audio, audio.type || "audio/webm", "Não foi possível transcrever o áudio.")).texto as string;
}

/** Recomendações e Próximos Passos + frase final, cruzando métricas, semana e pedidos. A função recusa se a IA inventar número. */
export async function recomendarProximos(relatorio: string, semana: string, pedidos: string[]): Promise<{ proximos: string[]; fechamento: string }> {
  const j = await chamarFuncao("relatorios-ia", JSON.stringify({ modo: "recomendar", relatorio, semana, pedidos }), "application/json", "Não foi possível gerar as recomendações.");
  return { proximos: j.proximos, fechamento: j.fechamento };
}

/** Sugestão da IA para a semana de um cliente: cada campo só existe se aquela geração o trouxe. */
export interface SugestaoSemana { texto?: string; proximos?: string[]; fechamento?: string; marca?: string | null }

/** "Melhorar tudo": UMA geração com resumo da semana, próximos passos e frase final. A função recusa se a IA inventar número. */
export async function gerarSemanaIA(texto: string, relatorio: string, pedidos: string[]): Promise<Required<Omit<SugestaoSemana, "marca">>> {
  const j = await chamarFuncao("relatorios-ia", JSON.stringify({ modo: "semana", texto, relatorio, pedidos }), "application/json", "Não foi possível melhorar a semana.");
  return { texto: j.texto, proximos: j.proximos, fechamento: j.fechamento };
}

/**
 * Botão único do campo da semana. "Melhorar com IA" (soRec false): texto, recomendações e frase final numa geração só;
 * sem texto da semana, só as recomendações. "Refazer recomendações com IA" (soRec true): o texto fica, refaz o resto.
 * `relatorio`: relatório do cliente sem ações nem recomendações (o que a IA pode citar).
 */
export async function iaDaSemana(descricao: string, relatorio: string, acoes: string[], soRec: boolean): Promise<Omit<SugestaoSemana, "marca">> {
  if (!relatorio.trim()) throw new Error("Sem números no período para a IA usar.");
  return descricao.trim() && !soRec ? gerarSemanaIA(descricao, relatorio, acoes) : recomendarProximos(relatorio, descricao, acoes);
}

/** Botão "Sincronizar": relê as contas da Meta e grava dia a dia o que a tela mostra (período e comparação) de cada conta ligada a cliente, mais o alcance dos `periodos` (alcance não se soma dia a dia). Uma chamada por BM e janela, para não estourar o tempo da função. */
export async function sincronizarMeta(periodos: [string, string][]): Promise<{ contas: number; linhas: number; erros: string[]; conferidas: number; divergentes: string[] }> {
  const { data: sessao } = await supabase.auth.getSession();
  if (!sessao.session) throw new Error("Sessão expirada. Entre de novo.");
  const chamar = async (corpo: object) => {
    const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/relatorios-meta`, {
      method: "POST", headers: { Authorization: `Bearer ${sessao.session!.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.erro ?? "Falha ao sincronizar a Meta.");
    return j.resultado as { bm: string; conta?: string; conta_id?: string; ok: boolean; erro?: string; linhas?: number }[];
  };
  const { data: bms, error } = await t("relatorios_meta_bms").select("bm").eq("ativa", true);
  if (error) throw new Error(error.message);
  await chamar({ acao: "validar" }).catch(() => []); // contas novas atribuídas na Meta passam a existir
  const janelas = janelasDoSincronizar(periodos, hojeSP());
  if (!janelas.length) throw new Error("O período escolhido ainda não começou.");
  const vistas = new Set<string>(); let linhas = 0; const erros: string[] = [];
  for (const { bm } of bms ?? []) {
    for (const [i, [desde, ate]] of janelas.entries()) {
      try {
        for (const r of await chamar({ acao: "sincronizar", desde, ate, bm, periodos: i === 0 ? periodos : [] })) {
          if (r.ok && r.conta_id) { vistas.add(`${bm}|${r.conta_id}`); linhas += r.linhas ?? 0; } else if (!r.ok) erros.push(`${r.conta ?? r.bm}: ${r.erro}`);
        }
      } catch (e) { erros.push(`${bm}: ${(e as Error).message}`); }
    }
  }
  // Conferência: a Meta agora x o que ficou gravado, por campanha. Só leitura; diferença real aparece com o nome da conta.
  let conferidas = 0; const divergentes: string[] = [];
  const fila = [...vistas];
  await Promise.all([0, 1, 2].map(async () => {
    for (let k = fila.shift(); k; k = fila.shift()) {
      const [bm, conta] = k.split("|");
      try {
        const r = (await chamar({ acao: "conferir", bm, conta, periodos }))[0] as unknown as { ok: boolean; erro?: string; conta?: string; periodos?: Record<string, Record<string, Record<string, number>>>; indicadores?: Record<string, string> };
        if (!r?.ok) { erros.push(`conferência ${conta}: ${r?.erro ?? "sem resposta"}`); continue; }
        const { data: c } = await t("relatorios_contas").select("id").eq("plataforma", "meta").eq("conta_id", conta).maybeSingle();
        const linhasBanco = await linhasDaConta(c.id, periodos.map((p) => p[0]).sort()[0], periodos.map((p) => p[1]).sort().at(-1)!);
        const dif = periodos.flatMap(([ini, fim]) => divergencias(somarBanco(linhasBanco, ini, fim), r.periodos?.[`${ini}|${fim}`] ?? {}, r.indicadores ?? {}));
        conferidas++;
        if (dif.length) divergentes.push(`${r.conta ?? conta}: ${dif.slice(0, 2).map((d) => `${d.campanha} ${d.metrica} ${d.banco} no sistema x ${d.api} na Meta`).join("; ")}${dif.length > 2 ? ` (+${dif.length - 2})` : ""}`);
      } catch (e) { erros.push(`conferência ${conta}: ${(e as Error).message}`); }
    }
  }));
  const tk = await sincronizarTikTok(periodos);
  erros.push(...tk.erros);
  return { contas: vistas.size + tk.contas, linhas: linhas + tk.linhas, erros: [...new Set(erros)], conferidas, divergentes };
}

/** TikTok: relê as contas liberadas e grava dia a dia, do começo dos períodos até ontem (a função aceita até 62 dias). Sem conferência extra: gasto, impressões, cliques e conversões foram batidos com o Gerenciador. */
async function sincronizarTikTok(periodos: [string, string][]): Promise<{ contas: number; linhas: number; erros: string[] }> {
  const { data: sessao } = await supabase.auth.getSession();
  if (!sessao.session) return { contas: 0, linhas: 0, erros: [] };
  const desde = periodos.map((p) => p[0]).sort()[0];
  const dias = Math.min(62, Math.max(1, Math.round((Date.parse(hojeSP()) - Date.parse(desde)) / 86400000)));
  const chamar = async (acao: string) => {
    const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/relatorios-tiktok`, {
      method: "POST", headers: { Authorization: `Bearer ${sessao.session!.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ acao, dias }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.erro ?? "falha");
    return j.resultado as { ok: boolean; erro?: string; conta?: string; linhas?: number }[];
  };
  try {
    await chamar("validar").catch(() => []); // contas novas liberadas no TikTok passam a existir
    const res = await chamar("sincronizar");
    return {
      contas: res.filter((x) => x.ok && x.conta).length, linhas: res.reduce((a, x) => a + (x.ok ? x.linhas ?? 0 : 0), 0),
      erros: res.filter((x) => !x.ok).map((x) => `TikTok ${x.conta ?? ""}: ${x.erro}`),
    };
  } catch (e) { return { contas: 0, linhas: 0, erros: [`TikTok: ${(e as Error).message}`] }; }
}

/** Pede à função que releia na Meta as contas que cada token enxerga (contas atribuídas há pouco passam a aparecer). Falha não trava a tela. */
export async function atualizarContasMeta(): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/relatorios-meta`, {
      method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "validar" }),
    });
  } catch { /* segue com as contas já gravadas */ }
}

/* ---------- Envio pelo WhatsApp (Evolution): destino de cada cliente ---------- */
export interface GrupoEnvio { jid: string; nome: string; membros: number | null }
export interface DestinoEnvio { jid: string; nome: string; tipo: "grupo" | "contato" }

export async function listarGruposEnvio(): Promise<GrupoEnvio[]> {
  const { data, error } = await t("relatorios_envio_grupos").select("jid, nome, membros").order("nome").range(0, 4999);
  if (error) throw error;
  return data ?? [];
}

export async function destinoDoCliente(clienteId: string): Promise<DestinoEnvio | null> {
  const { data, error } = await t("relatorios_envio_destinos").select("jid, nome, tipo").eq("cliente_id", clienteId).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function salvarDestino(clienteId: string, d: DestinoEnvio | null): Promise<void> {
  if (!d) { ok(await t("relatorios_envio_destinos").delete().eq("cliente_id", clienteId)); return; }
  ok(await t("relatorios_envio_destinos").upsert({ cliente_id: clienteId, jid: d.jid, nome: d.nome, tipo: d.tipo, atualizado_em: new Date().toISOString() }));
}

/** Clientes que já têm destino (para marcar "Sem grupo" no Envio). */
export async function clientesComDestino(): Promise<Set<string>> {
  const { data, error } = await t("relatorios_envio_destinos").select("cliente_id");
  if (error) throw error;
  return new Set((data ?? []).map((x: { cliente_id: string }) => x.cliente_id));
}

/** Pede à função para reler os grupos do número na Evolution (leva ~2 min, em segundo plano). */
export async function atualizarGruposEnvio(): Promise<void> {
  await chamarFuncao("relatorios-envio", JSON.stringify({ acao: "atualizar_grupos" }), "application/json", "Não foi possível atualizar os grupos.");
}

/** Mais recente `atualizado_em` do cache de grupos, para saber quando a atualização terminou. */
export async function gruposAtualizadosEm(): Promise<string | null> {
  const { data, error } = await t("relatorios_envio_grupos").select("atualizado_em").order("atualizado_em", { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0]?.atualizado_em ?? null;
}

/** Relê os grupos do número na Evolution e espera o cache ser regravado (costuma levar de 30 s a 2 min). Falha se passar de 3 min. */
export async function sincronizarGrupos(): Promise<void> {
  const antes = await gruposAtualizadosEm();
  await atualizarGruposEnvio();
  for (let i = 0; i < 36; i++) {
    await new Promise((ok) => setTimeout(ok, 5000));
    if ((await gruposAtualizadosEm().catch(() => antes)) !== antes) return;
  }
  throw new Error("A sincronização dos grupos demorou demais. Tente de novo em alguns minutos.");
}

/* ---------- Envio: sequência fixa de mensagens (por agência) e modelos ---------- */
import { normalizarBlocos, type BlocoEnvio } from "@/lib/relatoriosEnvioBlocos";
export type { BlocoEnvio } from "@/lib/relatoriosEnvioBlocos";
export interface ModeloEnvio { id: string; nome: string; blocos: BlocoEnvio[] }

export async function sequenciaDaAgencia(agencia: string): Promise<BlocoEnvio[]> {
  const { data, error } = await t("relatorios_envio_sequencias").select("blocos").eq("agencia", agencia).maybeSingle();
  if (error) throw error;
  return normalizarBlocos(data?.blocos);
}

export async function salvarSequenciaAgencia(agencia: string, blocos: BlocoEnvio[]): Promise<void> {
  const b = normalizarBlocos(blocos);
  const { data, error } = await t("relatorios_envio_sequencias").select("id").eq("agencia", agencia).maybeSingle();
  if (error) throw error;
  const agora = new Date().toISOString();
  if (data) ok(await t("relatorios_envio_sequencias").update({ blocos: b, atualizado_em: agora }).eq("id", data.id));
  else ok(await t("relatorios_envio_sequencias").insert({ agencia, blocos: b }));
}

export async function listarModelosEnvio(): Promise<ModeloEnvio[]> {
  const { data, error } = await t("relatorios_envio_modelos").select("id, nome, blocos").order("nome");
  if (error) throw error;
  return (data ?? []).map((m: ModeloEnvio) => ({ ...m, blocos: normalizarBlocos(m.blocos) }));
}

export async function salvarModeloEnvio(nome: string, blocos: BlocoEnvio[], id?: string): Promise<void> {
  const linha = { nome: nome.trim(), blocos: normalizarBlocos(blocos), atualizado_em: new Date().toISOString() };
  if (id) ok(await t("relatorios_envio_modelos").update(linha).eq("id", id));
  else ok(await t("relatorios_envio_modelos").insert(linha));
}

export async function apagarModeloEnvio(id: string): Promise<void> {
  ok(await t("relatorios_envio_modelos").delete().eq("id", id));
}

/** Aplica os blocos como sequência própria de cada cliente (substitui a que existia). Quem já tem destino passa a usar a própria. */
export async function aplicarSequenciaAosClientes(clienteIds: string[], blocos: BlocoEnvio[]): Promise<void> {
  if (!clienteIds.length) return;
  const b = normalizarBlocos(blocos);
  ok(await t("relatorios_envio_sequencias").delete().in("cliente_id", clienteIds));
  ok(await t("relatorios_envio_sequencias").insert(clienteIds.map((cliente_id) => ({ cliente_id, blocos: b }))));
  ok(await t("relatorios_envio_destinos").update({ sequencia_modo: "propria" }).in("cliente_id", clienteIds));
}

/** Manda os relatórios gerados pela função de envio (Evolution). Responde na hora; o resultado vai para o log. */
export async function enviarRelatorios(clientes: string[]): Promise<void> {
  await chamarFuncao("relatorios-envio", JSON.stringify({ acao: "enviar", clientes, origem: "botao" }), "application/json", "Não foi possível iniciar o envio.");
}

/** Última linha do log de cada cliente criada depois de `desde` (ISO). Serve para acompanhar o envio. */
export async function resultadoEnvio(clientes: string[], desde: string): Promise<Record<string, { status: string; erro: string | null }>> {
  const { data, error } = await t("relatorios_envio_log").select("cliente_id,status,erro,criado_em").in("cliente_id", clientes).gte("criado_em", desde).order("criado_em", { ascending: true });
  if (error) throw error;
  const r: Record<string, { status: string; erro: string | null }> = {};
  for (const x of data ?? []) r[x.cliente_id] = { status: x.status, erro: x.erro };
  return r;
}

export interface AgendamentoEnvio { id: string; quando: string; clientes: string[]; estado: string }

/** Agendamentos ainda por vir ou em andamento, do mais próximo ao mais distante. */
export async function listarAgendamentos(): Promise<AgendamentoEnvio[]> {
  const { data, error } = await t("relatorios_envio_agendamentos").select("id,quando,clientes,estado").in("estado", ["agendado", "rodando"]).order("quando");
  if (error) throw error;
  return data ?? [];
}

/** Resumos que não chegaram como esperado nos últimos 3 dias (texto do erro), para aparecer em vermelho. */
export async function resumosComFalha(): Promise<string[]> {
  const { data, error } = await t("relatorios_envio_agendamentos").select("quando,resumo_erro").not("resumo_erro", "is", null).gte("quando", new Date(Date.now() - 3 * 864e5).toISOString()).order("quando", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((x: { quando: string; resumo_erro: string }) => `${new Date(x.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}: ${x.resumo_erro}`);
}

export async function agendarEnvio(quando: string, clientes: string[]): Promise<void> {
  ok(await t("relatorios_envio_agendamentos").insert({ quando, clientes }));
}

export async function cancelarAgendamento(id: string): Promise<void> {
  ok(await t("relatorios_envio_agendamentos").update({ estado: "cancelado" }).eq("id", id).eq("estado", "agendado"));
}

/* ---------- Envio: sequência de cada cliente (da agência, própria ou nenhuma) ---------- */
export type ModoSequencia = "agencia" | "propria" | "nenhuma";

/** Modo de cada cliente que tem destino. Quem não aparece usa a da agência. */
export async function modosSequencia(): Promise<Map<string, ModoSequencia>> {
  const { data, error } = await t("relatorios_envio_destinos").select("cliente_id, sequencia_modo");
  if (error) throw error;
  return new Map((data ?? []).map((x: { cliente_id: string; sequencia_modo: ModoSequencia | null }) => [x.cliente_id, x.sequencia_modo ?? "agencia"]));
}

/** Sequência própria do cliente; null se não tiver. */
export async function sequenciaDoCliente(clienteId: string): Promise<BlocoEnvio[] | null> {
  const { data, error } = await t("relatorios_envio_sequencias").select("blocos").eq("cliente_id", clienteId).maybeSingle();
  if (error) throw error;
  return data ? normalizarBlocos(data.blocos) : null;
}

/** Troca o modo do cliente (precisa ter destino); em "propria" grava os blocos dele. */
export async function salvarSequenciaCliente(clienteId: string, modo: ModoSequencia, blocos: BlocoEnvio[]): Promise<void> {
  if (modo === "propria") {
    const b = normalizarBlocos(blocos);
    ok(await t("relatorios_envio_sequencias").delete().eq("cliente_id", clienteId));
    ok(await t("relatorios_envio_sequencias").insert({ cliente_id: clienteId, blocos: b }));
  }
  ok(await t("relatorios_envio_destinos").update({ sequencia_modo: modo }).eq("cliente_id", clienteId));
}
