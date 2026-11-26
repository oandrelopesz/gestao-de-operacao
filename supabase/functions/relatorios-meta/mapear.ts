// supabase/functions/relatorios-meta/mapear.ts
// Funções puras: resposta do Insights da Meta -> linhas campanha x dia do relatório. Sem rede, testável com node --test.
// ponytail: tipos de ação conferidos só contra o painel do Dr Márcio (integracao-meta-painel); a 1ª carga real devolve `tipos_de_acao` para conferir.

export type Acao = { action_type: string; value: string };
export interface InsightDia {
  campaign_id?: string; campaign_name: string; date_start: string; spend?: string; impressions?: string; clicks?: string;
  inline_link_clicks?: string; instagram_profile_visits?: unknown; instagram_profile_follow?: unknown; reach?: string; frequency?: string; actions?: Acao[]; action_values?: Acao[];
  results?: { indicator?: string; values?: { value?: string }[] }[];
}
export interface Campanha { id?: string; objective?: string; name: string; effective_status?: string; daily_budget?: string; lifetime_budget?: string }
export type Linha = { campanha: string; data: string; m: Record<string, number> };

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : 0; };
/** Campo próprio dos insights (não vem em `actions`); aceita número, texto ou lista [{value}]. Ausente = undefined. */
const campo = (v: unknown) => Array.isArray(v) ? v.reduce((t: number, x) => t + n((x as { value?: unknown })?.value), 0) : v === undefined ? undefined : n(v);
const acao = (l: Acao[] | undefined, tipos: string[]) => {
  for (const t of tipos) { const a = l?.find((x) => x.action_type === t); if (a) return n(a.value); }
  return undefined;
};

/** Código do que a coluna "Resultados" do Gerenciador conta nesta campanha (compra, alcance, clique...). Resultados de tipos diferentes não se somam.
 *  Tabela espelhada em src/lib/relatoriosCalculo.ts (TIPOS_RESULTADO). Indicador desconhecido vira código 100+hash: nunca se mistura com outro. */
export function tipoResultado(indicator: string | undefined): number | undefined {
  if (!indicator) return undefined;
  const i = indicator.toLowerCase();
  if (i === "reach") return 1;
  if (i.includes("link_click")) return 2;
  if (i.includes("purchase")) return 3;
  if (i.includes("messaging_conversation")) return 4;
  if (i.includes("lead")) return 5;
  if (i.includes("profile") || i.includes("instagram")) return 6;
  if (i.includes("landing_page")) return 7;
  if (i.includes("video_view") || i.includes("thruplay")) return 8;
  if (i.includes("engagement")) return 9;
  let h = 5381;
  for (const ch of i) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return 100 + (h % 900);
}
/** Resultados que NÃO somam por dia (a Meta calcula no período inteiro, sem repetir pessoas): alcance e pessoas que lembram do anúncio. */
const naoSoma = (i: string | undefined) => i === "reach" || i === "estimated_ad_recallers";
const tipoDe = (r: { results?: { indicator?: string }[] }) => tipoResultado(r.results?.find((x) => x?.indicator)?.indicator);

/** Sem o campo `results`: campanha de objetivo Cadastros (OUTCOME_LEADS) = lead (PV c01 = 14 no Gerenciador, 26/11); as demais = conversa iniciada; sem ela, lead. Leads = lead do formulário/site. */
export function mapearInsights(rows: InsightDia[], campanhas: Campanha[]): Linha[] {
  const porNome = new Map(campanhas.map((c) => [c.name, c]));
  // Campo `results` do Insights = a coluna "Resultados" do Gerenciador, qualquer que seja o objetivo (mensagem, lead, compra...).
  // Se a Meta devolveu o campo em alguma linha, as sem ele têm 0 resultado; se não devolveu em nenhuma, cai na regra antiga.
  const comResults = rows.some((r) => r.results !== undefined);
  // Resultado "alcance" (campanha de reconhecimento) não soma por dia: o do período vem de mapearPeriodo.
  const dosResults = (r: InsightDia) => (r.results ?? []).reduce((t, x) => t + (naoSoma(x?.indicator) ? 0 : n(x?.values?.[0]?.value)), 0);
  const linhas = rows.map((r) => {
    const conversa = acao(r.actions, ["onsite_conversion.messaging_conversation_started_7d"]);
    const lead = acao(r.actions, ["lead", "onsite_conversion.lead_grouped"]);
    const m: Record<string, number> = {
      investimento: n(r.spend), impressoes: n(r.impressions), cliques: n(r.clicks), cliques_link: n(r.inline_link_clicks),
      resultados: comResults ? dosResults(r) : porNome.get(r.campaign_name)?.objective === "OUTCOME_LEADS" ? lead ?? conversa ?? 0 : conversa ?? lead ?? 0, leads: lead ?? 0,
    };
    const ra = (r.results ?? []).filter((x) => naoSoma(x?.indicator));
    if (ra.length) m.resultados_periodo = ra.reduce((t, x) => t + n(x?.values?.[0]?.value), 0); // só vale quando o período é este dia
    const tipo = tipoDe(r);
    if (tipo !== undefined) m.resultado_tipo = tipo;
    if (r.reach !== undefined) { m.alcance = n(r.reach); m.frequencia = n(r.frequency); } // do dia; o do período vem de mapearPeriodo
    const visitas = campo(r.instagram_profile_visits);
    if (visitas !== undefined) m.visitas_perfil = visitas;
    const seguidores = campo(r.instagram_profile_follow); // coluna "Seguidores no Instagram" do Gerenciador
    if (seguidores !== undefined) m.seguidores = seguidores;
    const valor = acao(r.action_values, ["omni_purchase", "purchase"]);
    if (valor !== undefined) m.valor_conversao = valor;
    const c = porNome.get(r.campaign_name);
    if (c) {
      m.desativada = c.effective_status === "ACTIVE" ? 0 : 1;
      // Em centavos. Sem orçamento diário, o Gerenciador mostra o vitalício ("Total") na mesma coluna.
      const orc = n(c.daily_budget) > 0 ? n(c.daily_budget) : n(c.lifetime_budget);
      if (orc > 0) m.orcamento = orc / 100;
    }
    return { campanha: r.campaign_name, data: r.date_start, m };
  });
  // Campanhas com o mesmo nome no mesmo dia viram uma linha só (a chave do banco é conta+campanha+data).
  const juntas = new Map<string, Linha>();
  for (const l of linhas) {
    const k = `${l.campanha}|${l.data}`, a = juntas.get(k);
    if (!a) { juntas.set(k, l); continue; }
    delete a.m.alcance; delete a.m.frequencia; delete l.m.alcance; delete l.m.frequencia; // alcance de campanhas homônimas não se soma
    for (const [c, v] of Object.entries(l.m)) a.m[c] = c === "desativada" ? Math.min(a.m[c] ?? 1, v) : c === "resultado_tipo" ? a.m[c] ?? v : (a.m[c] ?? 0) + v;
  }
  return [...juntas.values()];
}

/** Só nomes e contagem de dias, para conferir os tipos de ação contra o Gerenciador na 1ª carga. */
export function tiposDeAcao(rows: InsightDia[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) for (const a of r.actions ?? []) out[a.action_type] = (out[a.action_type] ?? 0) + 1;
  return out;
}

/** Diagnóstico: valor por tipo, dia e campanha das ações que casam com `re` (conferir o que a Meta chama de seguidor). */
export function valoresDeAcao(rows: InsightDia[], re: RegExp): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) for (const a of r.actions ?? []) if (re.test(a.action_type)) { const k = `${a.action_type}|${r.date_start}|${r.campaign_name}`; out[k] = (out[k] ?? 0) + n(a.value); }
  return out;
}

/** Nome de uma campanha homônima no relatório: o nome + os 6 últimos dígitos do ID (dá para achar no Gerenciador). */
export const comId = (nome: string, id: string) => `${nome} #${id.slice(-6)}`; // ponytail: 6 dígitos; homônimas com o mesmo final colidiriam, usar o ID inteiro se aparecer

/** Campanhas com o mesmo nome na conta viram linhas separadas, como no Gerenciador (a chave do banco é o nome).
 *  Homônima = nome com mais de um ID na lista de campanhas da conta ou nas linhas recebidas; renomeia as linhas no lugar e devolve os nomes repetidos. */
export function nomesUnicos(campanhas: { id?: string; name: string }[], ...listas: { campaign_id?: string; campaign_name: string }[][]): Set<string> {
  const ids = new Map<string, Set<string>>();
  const pôr = (nome: string, id?: string) => { if (id) (ids.get(nome) ?? ids.set(nome, new Set()).get(nome)!).add(id); };
  for (const c of campanhas) pôr(c.name, c.id);
  for (const l of listas) for (const r of l) pôr(r.campaign_name, r.campaign_id);
  const rep = new Set([...ids].filter(([, s]) => s.size > 1).map(([nome]) => nome));
  for (const l of listas) for (const r of l) if (r.campaign_id && rep.has(r.campaign_name)) r.campaign_name = comId(r.campaign_name, r.campaign_id);
  return rep;
}

type Plat = { campaign_id?: string; campaign_name: string; publisher_platform?: string; reach?: string };
/** No nível de campanha a API quase não conta quem viu no Status do WhatsApp (Compizzo out/26: 769 contra 12.835 nos conjuntos);
 *  o Gerenciador conta. Devolve, por campanha, quanto somar ao alcance: WhatsApp dos conjuntos menos o WhatsApp da campanha (14.104 - 769 + 12.835 = 26.170, o do Gerenciador). */
export function extraWhatsapp(campanhas: Plat[], conjuntos: Plat[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of conjuntos) if (r.publisher_platform === "whatsapp") out.set(r.campaign_name, (out.get(r.campaign_name) ?? 0) + n(r.reach));
  for (const r of campanhas) if (r.publisher_platform === "whatsapp" && out.has(r.campaign_name)) out.set(r.campaign_name, out.get(r.campaign_name)! - n(r.reach));
  return out;
}

/** Alcance e frequência do período inteiro, por campanha (a Meta calcula sem repetir pessoas; alcance diário somado dá número maior). Nome repetido fica de fora. */
export function mapearPeriodo(rows: { campaign_id?: string; campaign_name: string; reach?: string; frequency?: string; impressions?: string; results?: InsightDia["results"] }[], extra = new Map<string, number>()): { campanha: string; m: Record<string, number> }[] {
  const cont = new Map<string, number>();
  for (const r of rows) cont.set(r.campaign_name, (cont.get(r.campaign_name) ?? 0) + 1);
  return rows.filter((r) => cont.get(r.campaign_name) === 1 && r.reach !== undefined)
    .map((r) => {
      const mais = extra.get(r.campaign_name) ?? 0;
      const alcance = n(r.reach) + mais;
      const m: Record<string, number> = { alcance, frequencia: mais && alcance > 0 ? n(r.impressions) / alcance : n(r.frequency) };
      const ra = (r.results ?? []).filter((x) => naoSoma(x?.indicator));
      if (ra.length) m.resultados_periodo = ra.reduce((t, x) => t + n(x?.values?.[0]?.value), 0) + (ra.some((x) => x?.indicator === "reach") ? mais : 0); // resultado = alcance: vale o do período inteiro
      const tipo = tipoDe(r);
      if (tipo !== undefined) m.resultado_tipo = tipo;
      return { campanha: r.campaign_name, m };
    });
}
