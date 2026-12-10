// Checklist de próximos passos: tabelas checklists e checklist_templates.
// O types.ts gerado ainda não conhece as tabelas novas: por isso `as any` no `.from(...)`.
import { supabase } from "@/integrations/supabase/client";
import type { Passo, PassoTemplate } from "@/lib/checklist";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

export interface ClienteOnboarding { id: string; nome: string; agencia: string }
export interface TemplateChecklist { id: string; nome: string; passos: PassoTemplate[]; ordem: number }
export interface ChecklistSalvo {
  id: string; cliente_id: string; aguia: boolean; titulo_nossa: string; titulo_cliente: string; passos: Passo[];
  enviado_em: string | null; atualizado_em: string;
  cliente: { nome: string; agencia: string; em_onboarding: boolean | null } | null;
}
export type ChecklistGravar = Pick<ChecklistSalvo, "cliente_id" | "aguia" | "titulo_nossa" | "titulo_cliente" | "passos" | "enviado_em">;

/** Só quem está marcado "em onboarding" na aba Clientes Ativos. */
export async function clientesEmOnboarding(): Promise<ClienteOnboarding[]> {
  const { data, error } = await t("clientes").select("id, nome, agencia").eq("em_onboarding", true).eq("arquivado", false).order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function listarChecklists(): Promise<ChecklistSalvo[]> {
  const { data, error } = await t("checklists").select("*, cliente:clientes(nome, agencia, em_onboarding)").order("atualizado_em", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Um checklist por cliente: grava por cima do anterior. */
export async function salvarChecklist(c: ChecklistGravar): Promise<void> {
  ok(await t("checklists").upsert({ ...c, atualizado_em: new Date().toISOString() }, { onConflict: "cliente_id" }));
}

export async function excluirChecklist(id: string): Promise<void> { ok(await t("checklists").delete().eq("id", id)); }

export async function listarTemplates(): Promise<TemplateChecklist[]> {
  const { data, error } = await t("checklist_templates").select("id, nome, passos, ordem").order("ordem").order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function salvarTemplate(m: { id?: string; nome: string; passos: PassoTemplate[] }): Promise<void> {
  const linha = { nome: m.nome.trim(), passos: m.passos, atualizado_em: new Date().toISOString() };
  ok(m.id ? await t("checklist_templates").update(linha).eq("id", m.id) : await t("checklist_templates").insert(linha));
}

export async function excluirTemplate(id: string): Promise<void> { ok(await t("checklist_templates").delete().eq("id", id)); }

export interface PassoPadrao extends PassoTemplate { id: string }

export async function listarPassosPadrao(): Promise<PassoPadrao[]> {
  const { data, error } = await t("checklist_passos_padrao").select("id, parte, texto, drive").order("criado_em");
  if (error) throw error;
  return data ?? [];
}

/** Repetido (mesma parte e mesmo texto) é ignorado. */
export async function salvarPassoPadrao(p: PassoTemplate): Promise<void> {
  const texto = p.texto.replace(/\s+/g, " ").trim();
  if (!texto) throw new Error("Escreva o passo.");
  ok(await t("checklist_passos_padrao").upsert({ parte: p.parte, texto, drive: p.drive }, { onConflict: "parte,texto", ignoreDuplicates: true }));
}

export async function excluirPassoPadrao(id: string): Promise<void> { ok(await t("checklist_passos_padrao").delete().eq("id", id)); }

/** Dias até a limpeza automática (30 dias depois da última atualização). */
export const diasRestantes = (atualizadoEm: string, agora = new Date()) =>
  Math.max(0, 30 - Math.floor((agora.getTime() - new Date(atualizadoEm).getTime()) / 86_400_000));
