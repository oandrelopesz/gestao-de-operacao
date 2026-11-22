// Lembretes: acesso ao banco (tabelas lembretes e lembrete_avisos). A regra de horário fica em lembretes.ts.
import { supabase } from "@/integrations/supabase/client";
import { disparosEntre, type FormLembrete, type Lembrete, type Aviso } from "@/lib/lembretes";

// Tabelas novas ainda fora dos tipos gerados do Supabase (mesmo padrão de useMateriais.ts)
const tabela = (nome: "lembretes" | "lembrete_avisos") => supabase.from(nome as never) as any;

// Disparos mais antigos que isto não são recuperados ao abrir o sistema (evita uma enxurrada de popups)
export const JANELA_RECUPERACAO_MS = 7 * 24 * 60 * 60 * 1000;

export async function listarLembretes(): Promise<Lembrete[]> {
  const { data, error } = await tabela("lembretes").select("*").order("criado_em", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Lembrete[];
}

export function paraLinha(f: FormLembrete) {
  const semana = f.tipo === "semanal";
  const mensal = f.tipo === "mensal";
  return {
    titulo: f.titulo.trim(),
    descricao: f.descricao.trim() || null,
    tipo: f.tipo,
    horarios: [...f.horarios].sort(),
    dias_semana: semana ? [...f.dias_semana].sort((a, b) => a - b) : [],
    dia_mes: mensal ? f.dia_mes : null,
    data_inicio: f.data_inicio,
  };
}

export async function salvarLembrete(f: FormLembrete, id?: string): Promise<void> {
  const linha = paraLinha(f);
  if (id) {
    const { error } = await tabela("lembretes").update(linha).eq("id", id);
    if (error) throw error;
  } else {
    const { error } = await tabela("lembretes").insert({ ...linha, ativo: true });
    if (error) throw error;
  }
}

export async function definirAtivo(id: string, ativo: boolean): Promise<void> {
  const { error } = await tabela("lembretes").update({ ativo }).eq("id", id);
  if (error) throw error;
}

export async function excluirLembrete(id: string): Promise<void> {
  const { error } = await tabela("lembretes").delete().eq("id", id);
  if (error) throw error;
}

/** Cria os avisos que já venceram (desde a criação, até 7 dias atrás). A chave única impede duplicar. */
export async function gerarAvisos(lembretes: Lembrete[], agora: Date): Promise<void> {
  const fim = agora.toISOString();
  const linhas: { lembrete_id: string; disparo_em: string }[] = [];
  for (const l of lembretes) {
    const inicio = Math.max(Date.parse(l.criado_em), agora.getTime() - JANELA_RECUPERACAO_MS);
    for (const d of disparosEntre(l, new Date(inicio).toISOString(), fim)) {
      linhas.push({ lembrete_id: l.id, disparo_em: d });
    }
  }
  if (linhas.length === 0) return;
  const { error } = await tabela("lembrete_avisos").upsert(linhas, { onConflict: "lembrete_id,disparo_em", ignoreDuplicates: true });
  if (error) throw error;
}

/** Avisos vencidos, não confirmados, dentro da janela de recuperação. */
export async function avisosPendentes(agora: Date): Promise<Aviso[]> {
  const inicio = new Date(agora.getTime() - JANELA_RECUPERACAO_MS).toISOString();
  const { data, error } = await tabela("lembrete_avisos")
    .select("id, lembrete_id, disparo_em, confirmado_em, adiado_ate")
    .is("confirmado_em", null)
    .gte("disparo_em", inicio)
    .lte("disparo_em", agora.toISOString());
  if (error) throw error;
  return (data ?? []) as Aviso[];
}

export async function confirmarAvisos(ids: string[], agora: Date): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await tabela("lembrete_avisos").update({ confirmado_em: agora.toISOString() }).in("id", ids);
  if (error) throw error;
}

export async function adiarAvisos(ids: string[], minutos: number, agora: Date): Promise<void> {
  if (ids.length === 0) return;
  const ate = new Date(agora.getTime() + minutos * 60 * 1000).toISOString();
  const { error } = await tabela("lembrete_avisos").update({ adiado_ate: ate }).in("id", ids);
  if (error) throw error;
}
