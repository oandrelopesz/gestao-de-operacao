// src/lib/atendimentoApi.ts
// Acesso da aba Atendimento ao banco (RLS so_andre) e à função `atendimento`. Tabelas fora dos tipos gerados: `as any`.
import { supabase } from "@/integrations/supabase/client";
import { chamarFuncao } from "@/lib/relatoriosApi";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

export type EstadoSug = "pendente" | "agendada" | "enviando" | "enviada" | "descartada" | "falhou" | "substituida";
/** Arquivo no R2 (módulo "atendimento") que acompanha a mensagem. `documento`: sai como arquivo, não como foto, vídeo ou áudio. */
export interface Anexo { chave: string; nome: string; mime: string; tamanho: number; documento: boolean; legenda?: string }
export interface Sugestao {
  id: string; rodada: string; cliente: string; cliente_id?: string | null; agencia: string; etiqueta: "effect" | "pessoal" | "spike" | "alt";
  chat_nome: string; chat_tipo: "grupo" | "privado"; telefone: string | null; jid: string | null;
  texto: string; texto_original: string; texto_antes_ia: string | null; motivo: string; estado: EstadoSug;
  anexos?: Anexo[]; erro: string | null; aviso_mencao: string | null; agendada_para: string | null; lote: string | null; enviada_em: string | null; criado_em: string;
}
export interface Alerta {
  id: string; tipo: "sem_resposta" | "privado" | "pedido_spike" | "pedido_alt"; cliente: string; etiqueta: string;
  chat_nome: string; chat_tipo: string; ultima_msg_em: string | null; trecho: string; estado: "aberto" | "resolvido";
  resolvido_por: string | null; resolvido_em: string | null; criado_em: string;
  sugestao: string; jid: string | null;
}

const SETE_DIAS = () => new Date(Date.now() - 7 * 86400e3).toISOString();

export async function listarSugestoes(): Promise<Sugestao[]> {
  const { data, error } = await t("atendimento_sugestoes").select("*")
    .or(`estado.in.(pendente,agendada,enviando,falhou),atualizado_em.gte.${SETE_DIAS()}`).order("criado_em", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}
export async function listarAlertas(): Promise<Alerta[]> {
  const { data, error } = await t("atendimento_alertas").select("*").or(`estado.eq.aberto,resolvido_em.gte.${SETE_DIAS()}`).order("criado_em", { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}
export async function listarGrupos(): Promise<{ jid: string; nome: string }[]> {
  const { data, error } = await t("relatorios_envio_grupos").select("jid, nome").order("nome");
  if (error) throw new Error(error.message);
  return data ?? [];
}

const agora = () => new Date().toISOString();
export async function salvarTexto(id: string, texto: string) { ok(await t("atendimento_sugestoes").update({ texto, atualizado_em: agora() }).eq("id", id).in("estado", ["pendente", "falhou"])); }
export async function escolherDestino(id: string, jid: string, nome: string) { ok(await t("atendimento_sugestoes").update({ jid, chat_nome: nome, atualizado_em: agora() }).eq("id", id).in("estado", ["pendente", "falhou"])); }
export async function descartar(ids: string[]) {
  const { data, error } = await t("atendimento_sugestoes").update({ estado: "descartada", atualizado_em: agora() }).in("id", ids).in("estado", ["pendente", "falhou"]).select("id");
  if (error) throw new Error(error.message);
  if ((data?.length ?? 0) < ids.length) throw new Error("Alguma já tinha sido enviada ou agendada e não foi descartada.");
}
export async function resolverAlerta(id: string) { ok(await t("atendimento_alertas").update({ estado: "resolvido", resolvido_por: "André", resolvido_em: agora() }).eq("id", id)); }
export async function salvarSugestaoAlerta(id: string, sugestao: string) { ok(await t("atendimento_alertas").update({ sugestao }).eq("id", id)); }
/** Aprova a resposta do alerta: entra na fila de envio e o alerta fecha. */
export async function responderAlerta(id: string, texto: string): Promise<void> {
  await chamarFuncao("atendimento", JSON.stringify({ acao: "responder_alerta", id, texto }), "application/json", "Não foi possível enviar a resposta.");
}
export async function desfazerIA(id: string, textoAnterior: string) { ok(await t("atendimento_sugestoes").update({ texto: textoAnterior, texto_antes_ia: null, atualizado_em: agora() }).eq("id", id)); }

export async function agendarSugestoes(ids: string[], quando: Date | null): Promise<number> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "agendar", ids, quando: quando ? quando.toISOString() : null }), "application/json", "Não foi possível agendar.");
  return j.agendadas as number;
}
export async function cancelarAgendadas(ids: string[]): Promise<number> { return (await chamarFuncao("atendimento", JSON.stringify({ acao: "cancelar", ids }), "application/json", "Não foi possível cancelar.")).canceladas as number; }
/** Muda o horário das agendadas: a mais cedo vai para `quando`, as outras mantêm a distância. `ignoradas` = já estavam saindo. */
export async function reagendarSugestoes(ids: string[], quando: Date): Promise<{ reagendadas: number; ignoradas: number }> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "reagendar", ids, quando: quando.toISOString() }), "application/json", "Não foi possível alterar o horário.");
  return { reagendadas: j.reagendadas as number, ignoradas: j.ignoradas as number };
}

/** Mensagem ainda por sair (estado agendada) ligada a um cliente. */
export interface Agendada { id: string; cliente_id: string; cliente: string; chat_nome: string; texto: string; anexos: Anexo[] | null; agendada_para: string; motivo: string; rodada: string }
/** Relatório agendado na aba Relatórios (cancela e muda lá, vale para vários clientes de uma vez). */
export interface RelatorioAgendado { id: string; quando: string; clientes: string[] }
export async function listarAgendadas(): Promise<{ mensagens: Agendada[]; relatorios: RelatorioAgendado[] }> {
  const [m, r] = await Promise.all([
    t("atendimento_sugestoes").select("id, cliente_id, cliente, chat_nome, texto, anexos, agendada_para, motivo, rodada").eq("estado", "agendada").not("cliente_id", "is", null).not("agendada_para", "is", null).order("agendada_para").order("criado_em"),
    t("relatorios_envio_agendamentos").select("id, quando, clientes").eq("estado", "agendado").order("quando"),
  ]);
  ok(m); ok(r);
  return { mensagens: m.data ?? [], relatorios: r.data ?? [] };
}
export async function melhorarTexto(id: string, pedido?: string): Promise<string> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "melhorar", id, pedido: pedido?.trim() || undefined }), "application/json", "Não foi possível melhorar com a IA.");
  return j.texto as string;
}

/** Melhora um texto solto (aba Mensagens). Não grava nada. */
export async function melhorarTextoSolto(texto: string, pedido?: string): Promise<string> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "melhorar", texto, pedido: pedido?.trim() || undefined }), "application/json", "Não foi possível melhorar com a IA.");
  return j.texto as string;
}
/** Mensagem avulsa para o destino ligado a cada cliente. quando=null envia já. */
export async function enviarAvulsa(clientes: string[], texto: string, quando: Date | null, anexos: Anexo[] = []): Promise<{ agendadas: number; sem_destino: string[] }> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "avulsa", clientes, texto, anexos, quando: quando ? quando.toISOString() : null }), "application/json", "Não foi possível enviar.");
  return { agendadas: j.agendadas as number, sem_destino: (j.sem_destino ?? []) as string[] };
}

/** Pendentes + alertas abertos (contador do menu). */
export async function contarAbertos(): Promise<number> {
  const [a, b] = await Promise.all([
    t("atendimento_sugestoes").select("id", { count: "exact", head: true }).eq("estado", "pendente"),
    t("atendimento_alertas").select("id", { count: "exact", head: true }).eq("estado", "aberto"),
  ]);
  return (a.count ?? 0) + (b.count ?? 0);
}
