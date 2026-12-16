// Entregas pendentes: banco (RLS so_andre), arquivos no R2 (módulo `entregas`) e ações da função `atendimento`.
import { zipSync } from "fflate";
import { supabase } from "@/integrations/supabase/client";
import { chamarFuncao } from "@/lib/relatoriosApi";
import { apagarR2, baixarComReserva, enviarR2 } from "@/lib/r2";
import { caminhoDoPasso, type PassoDb } from "@/lib/entregasRegras";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };
const agora = () => new Date().toISOString();
const MAX_BYTES = 100 * 1024 * 1024, LIMITE_MIDIA = 16 * 1024 * 1024;
const PREFIXO = "entregas/";
const caminhoDe = (p: PassoDb) => p.anexo!.chave.slice(PREFIXO.length);

export interface Entrega { id: string; titulo: string; cliente_id: string | null; validade_dias: number; expira_em: string; criado_em: string; passos: PassoDb[] }

export async function listarEntregas(): Promise<Entrega[]> {
  const { data, error } = await t("entregas").select("*, passos:entrega_passos(*, sugestao:atendimento_sugestoes(estado, agendada_para, erro))").order("criado_em", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((e: any) => ({ ...e, passos: [...e.passos].sort((a: PassoDb, b: PassoDb) => a.ordem - b.ordem) }));
}
export async function criarEntrega(titulo: string, clienteId: string | null): Promise<string> {
  const { data, error } = await t("entregas").insert({ titulo, cliente_id: clienteId, validade_dias: 2, expira_em: new Date(Date.now() + 2 * 86400e3).toISOString() }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}
export async function atualizarEntrega(id: string, campos: { titulo?: string; cliente_id?: string | null }) { ok(await t("entregas").update({ ...campos, atualizado_em: agora() }).eq("id", id)); }
export async function prolongar(id: string, dias: number) { ok(await t("entregas").update({ validade_dias: dias, expira_em: new Date(Date.now() + dias * 86400e3).toISOString(), atualizado_em: agora() }).eq("id", id)); }
/** Cancela o que ainda não saiu: sem isso, apagar a entrega ou trocar o cliente deixaria mensagens agendadas no destino antigo. */
export async function cancelarAgendados(e: Entrega) {
  const ids = e.passos.filter((p) => p.sugestao?.estado === "agendada").map((p) => p.id);
  if (ids.length) await cancelarPassos(ids);
}
export async function apagarEntrega(e: Entrega) {
  await cancelarAgendados(e);
  const caminhos = e.passos.filter((p) => p.anexo).map(caminhoDe);
  if (caminhos.length) await apagarR2("entregas", caminhos);
  ok(await t("entregas").delete().eq("id", e.id));
}

export async function adicionarTexto(entregaId: string, texto: string, ordem: number) {
  ok(await t("entrega_passos").insert({ entrega_id: entregaId, ordem, tipo: "texto", texto }));
}
/** Sobe para o R2 e cria o passo. Áudio (audio/*) vira passo `audio`; o resto, `arquivo`. `nome` pode levar o caminho da pasta. */
export async function adicionarArquivo(entregaId: string, arquivo: File, nome: string, ordem: number, onProgresso?: (f: number) => void) {
  if (arquivo.size > MAX_BYTES) throw new Error(`${nome} passa de 100 MB.`);
  const id = crypto.randomUUID(), caminho = caminhoDoPasso(entregaId, id, nome), mime = (arquivo.type || "application/octet-stream").toLowerCase();
  await enviarR2("entregas", caminho, arquivo, mime, onProgresso);
  const anexo = { chave: `${PREFIXO}${caminho}`, nome, mime, tamanho: arquivo.size, documento: arquivo.size > LIMITE_MIDIA };
  const r = await t("entrega_passos").insert({ id, entrega_id: entregaId, ordem, tipo: mime.startsWith("audio/") ? "audio" : "arquivo", anexo });
  if (r.error) { void apagarR2("entregas", [caminho]).catch(() => {}); throw new Error(r.error.message); }
}
const salvando = new Set<Promise<unknown>>();
export function salvarTextoPasso(id: string, texto: string) {
  const p = Promise.resolve(t("entrega_passos").update({ texto }).eq("id", id)).then(ok);
  salvando.add(p); const solta = () => salvando.delete(p); p.then(solta, solta);
  return p;
}
export async function apagarPasso(p: PassoDb) {
  if (p.anexo) await apagarR2("entregas", [caminhoDe(p)]);
  ok(await t("entrega_passos").delete().eq("id", p.id));
}

export async function agendarEntrega(entregaId: string, quando: Date | null): Promise<{ agendadas: number; sem_destino: boolean }> {
  await Promise.allSettled([...salvando]); // texto editado sem sair do campo ainda está sendo salvo
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "entrega_agendar", entrega_id: entregaId, quando: quando ? quando.toISOString() : null }), "application/json", "Não foi possível agendar.");
  return { agendadas: j.agendadas as number, sem_destino: !!j.sem_destino };
}
export async function cancelarPassos(ids: string[]) { await chamarFuncao("atendimento", JSON.stringify({ acao: "entrega_cancelar", passo_ids: ids }), "application/json", "Não foi possível cancelar."); }
export async function reordenarPassos(entregaId: string, ids: string[]) { await chamarFuncao("atendimento", JSON.stringify({ acao: "entrega_reordenar", entrega_id: entregaId, ordem: ids }), "application/json", "Não foi possível reordenar."); }

function salvarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function baixarPasso(p: PassoDb) {
  if (p.anexo) return salvarBlob(await baixarComReserva("entregas", caminhoDe(p)), p.anexo.nome.split("/").pop() || "arquivo");
  salvarBlob(new Blob([p.texto ?? ""], { type: "text/plain;charset=utf-8" }), "texto.txt");
}
/** .zip com todos os arquivos (nome com a pasta, quando veio de pasta) e os textos como texto-N.txt. */
export async function baixarTudo(e: Entrega) {
  const itens: Record<string, Uint8Array> = {};
  for (const [i, p] of e.passos.entries()) {
    const prefixo = String(i + 1).padStart(2, "0");
    if (p.anexo) itens[`${prefixo}-${p.anexo.nome}`] = new Uint8Array(await (await baixarComReserva("entregas", caminhoDe(p))).arrayBuffer());
    else if (p.texto) itens[`${prefixo}-texto.txt`] = new TextEncoder().encode(p.texto);
  }
  salvarBlob(new Blob([zipSync(itens, { level: 0 })], { type: "application/zip" }), `${(e.titulo || "entrega").replace(/[\\/:*?"<>|]/g, "_")}.zip`);
}
export const copiarTexto = (texto: string) => navigator.clipboard.writeText(texto);
