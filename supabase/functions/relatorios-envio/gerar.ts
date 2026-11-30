// supabase/functions/relatorios-envio/gerar.ts
// Gera o relatório de um cliente NO SERVIDOR (o mesmo texto do botão "Gerar" da tela): números do período
// "últimos 7 dias" terminando ontem, template do cliente, texto da semana e, por fim, a IA adapta as recomendações
// aos números do dia. Se a IA falhar, o relatório sai sem recomendações (nunca com conselho de número velho).
// deno-lint-ignore-file no-explicit-any
import { REDES, type Rede } from "../_shared/relatoriosCalculo.ts";
import { gerarRelatorio } from "../_shared/relatoriosFormato.ts";
import { montarEntrada } from "../_shared/relatoriosMontar.ts";
import { addDias, hojeSP, segundaDe } from "../_shared/relatoriosPeriodo.ts";

export interface Gerado { texto: string; ini: string; fim: string; plataformas: Rede[]; semIA: boolean }

async function linhasDaConta(sb: any, conta: string, desde: string, ate: string) {
  const out: any[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("relatorios_metricas_dia").select("campanha, data, data_fim, m")
      .eq("conta", conta).gte("data_fim", desde).lte("data", ate).order("data").order("id").range(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

async function anunciosDaConta(sb: any, conta: string, desde: string, ate: string) {
  const out: any[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("relatorios_anuncios_dia").select("campanha, anuncio_id, anuncio, data, investimento, leads")
      .eq("conta", conta).gte("data", desde).lte("data", ate).order("data").order("anuncio_id").range(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

export async function gerarParaCliente(sb: any, clienteId: string, hoje = hojeSP()): Promise<Gerado | { erro: string }> {
  const [{ data: cli }, { data: contas }, { data: tpls }, { data: uso }, { data: sem }] = await Promise.all([
    sb.from("clientes").select("nome").eq("id", clienteId).maybeSingle(),
    sb.from("relatorios_contas").select("id, plataforma, top_criativos").eq("cliente_id", clienteId).eq("ativa", true),
    sb.from("relatorios_templates").select("id, metricas"),
    sb.from("relatorios_template_uso").select("plataforma, template_id").eq("cliente_id", clienteId),
    sb.from("relatorios_semana").select("semana, descricao, sem_descricao, acoes, ajustes").eq("cliente_id", clienteId).maybeSingle(),
  ]);
  if (!cli) return { erro: "cliente não encontrado" };
  if (!contas?.length) return { erro: `${cli.nome}: sem conta ligada.` };
  // últimos 7 dias terminando ontem; comparativo = os 7 dias anteriores (padrão da tela)
  const fim = addDias(hoje, -1), ini = addDias(hoje, -7), compFim = addDias(ini, -1), compIni = addDias(ini, -7);
  if (!sem || sem.semana !== segundaDe(fim) || (!sem.sem_descricao && !String(sem.descricao ?? "").trim())) return { erro: `${cli.nome}: falta a descrição desta semana.` };
  const desde = ini < compIni ? ini : compIni;
  const plataformas = await Promise.all(REDES.flatMap((rede) => {
    const conta = contas.find((c: any) => c.plataforma === rede);
    if (!conta) return [];
    const tpl = (tpls ?? []).find((t: any) => t.id === (uso ?? []).find((u: any) => u.plataforma === rede)?.template_id);
    return [Promise.all([linhasDaConta(sb, conta.id, desde, fim), conta.top_criativos ? anunciosDaConta(sb, conta.id, ini, fim) : undefined])
      .then(([linhas, anuncios]) => ({ rede, metricas: tpl?.metricas ?? null, linhas, anuncios }))];
  }));
  const base = montarEntrada({
    cliente: { nome: cli.nome }, ini, fim, compIni, compFim, plataformas,
    semana: { descricao: sem.sem_descricao ? "" : sem.descricao, acoes: sem.acoes ?? [], ajustes: sem.ajustes ?? [] },
  });
  if ("erro" in base) return base;
  // IA: recomendações e frase final adaptadas aos números de hoje, a partir do texto da semana e das ações
  let semIA = false;
  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/relatorios-ia`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-cron-key": Deno.env.get("CRON_KEY") ?? "" },
      body: JSON.stringify({ modo: "recomendar", relatorio: gerarRelatorio({ ...base, acoes: [], recomendacoes: undefined, fechamento: undefined }), semana: sem.sem_descricao ? "" : sem.descricao, pedidos: sem.acoes ?? [] }),
    });
    const j = await r.json();
    if (!r.ok || !j?.ok || !Array.isArray(j.proximos)) throw new Error(j?.erro || `IA ${r.status}`);
    base.recomendacoes = j.proximos; base.fechamento = j.fechamento;
  } catch (e: any) {
    console.error("IA do agendamento", cli.nome, e?.message || e);
    semIA = true; base.recomendacoes = undefined; base.fechamento = undefined; base.acoes = [];
  }
  return { texto: gerarRelatorio(base), ini, fim, plataformas: base.plataformas.map((p) => p.rede), semIA };
}
