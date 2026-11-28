// supabase/functions/relatorios-meta/index.ts
// Meta Ads só leitura (ads_read) para os Relatórios. Único lugar do sistema que chama a Graph API para isso.
// Token por BM em secrets (nome em relatorios_meta_bms.secret). O token nunca sai desta função: nem na resposta, nem em erro.
// POST { acao: "validar", bm?: string }               lista as contas que cada token enxerga e registra em relatorios_contas
// POST { acao: "conferir", periodos: [[ini,fim],..], bm?, conta? }  SÓ LEITURA: totais por campanha de cada período (conferência contra o banco)
// POST { acao: "sincronizar", dias?: 1..62, bm?: string, conta?: string, periodos?: [[ini,fim],..] }  grava (e, em `periodos`, alcance do período fechado) campanha x dia das contas ligadas a cliente (padrão 7 dias)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado } from "../_comum/acesso.ts";
import { type Campanha, type InsightDia, comId, extraWhatsapp, mapearInsights, nomesUnicos, mapearPeriodo, tiposDeAcao, valoresDeAcao } from "./mapear.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const API = `https://graph.facebook.com/${Deno.env.get("META_API_VERSION") || "v24.0"}`;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

class ErroMeta extends Error {}

/** GET com token no cabeçalho, paginando pelo cursor `after` (o paging.next carrega o token na URL, por isso não é usado). */
async function pegar<T>(token: string, caminho: string, params: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  let after = "";
  for (let pag = 0; pag < 40; pag++) {
    const q = new URLSearchParams({ limit: "500", ...params, ...(after ? { after } : {}) });
    let r: Response | undefined;
    let corpo: any = {};
    for (let t = 0; t < 4; t++) { // ponytail: 4 tentativas fixas; a Meta devolve 400 com código 1/2 (instável) e 4/17/32/613 (limite) além de 429/5xx
      r = await fetch(`${API}/${caminho}?${q}`, { headers: { Authorization: `Bearer ${token}` } });
      corpo = await r.json().catch(() => ({}));
      const instavel = [1, 2, 4, 17, 32, 613].includes(Number(corpo?.error?.code));
      if (!instavel && r.status !== 429 && r.status < 500) break;
      await new Promise((ok) => setTimeout(ok, 1500 * (t + 1)));
    }
    if (!r!.ok) {
      const e = corpo?.error ?? {};
      throw new ErroMeta(`Meta ${r!.status} código ${e.code ?? "?"}: ${String(e.message ?? "sem detalhe").split(token).join("***")}`);
    }
    out.push(...(corpo.data ?? []));
    after = corpo.paging?.cursors?.after && corpo.paging?.next ? corpo.paging.cursors.after : "";
    if (!after) break;
  }
  return out;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

/** O nome com `#ID` fica estável: se a conta já tem linhas `Nome #123456` no banco, `Nome` é homônima mesmo numa janela em que só uma delas teve gasto
 *  (sem isso a mesma campanha trocava de nome conforme a janela e o período somava em dobro). Devolve a lista com as "fantasmas" de ID desconhecido, só para o nomesUnicos enxergar a repetição. */
// deno-lint-ignore no-explicit-any
async function comHomonimasConhecidas(sb: any, contaId: string, campanhas: Campanha[]): Promise<Campanha[]> {
  const { data } = await sb.from("relatorios_metricas_dia").select("campanha").eq("conta", contaId).like("campanha", "% #______").limit(1000); // ponytail: 1000 linhas bastam para achar os nomes; paginar se uma conta tiver mais
  const bases = new Set<string>((data ?? []).filter((r: { campanha: string }) => / #\d{6}$/.test(r.campanha)).map((r: { campanha: string }) => r.campanha.replace(/ #\d{6}$/, "")).filter((n: string, i: number, a: string[]) => n && a.indexOf(n) === i));
  return [...campanhas, ...[...bases].map((name) => ({ id: "conhecida", name }))];
}

/** Alcance e frequência de um período fechado, por campanha (com a correção do Status do WhatsApp). Só leitura. */
async function alcanceDoPeriodo(token: string, act: string, ini: string, fim: string, campanhas: Campanha[]) {
  const tr = JSON.stringify({ since: ini, until: fim });
  const plat = { time_range: tr, fields: "campaign_id,campaign_name,reach", breakdowns: "publisher_platform" };
  const campPlat = await pegar<Parameters<typeof extraWhatsapp>[0][number]>(token, `${act}/insights`, { level: "campaign", ...plat });
  const conjPlat = campPlat.some((r) => r.publisher_platform === "whatsapp") // ponytail: só consulta os conjuntos quando a campanha rodou no WhatsApp
    ? await pegar<Parameters<typeof extraWhatsapp>[1][number]>(token, `${act}/insights`, { level: "adset", ...plat }) : [];
  const doPeriodo = await pegar<Parameters<typeof mapearPeriodo>[0][number]>(token, `${act}/insights`, {
    level: "campaign", time_range: tr, fields: "campaign_id,campaign_name,reach,frequency,impressions,results" });
  nomesUnicos(campanhas, campPlat, conjPlat, doPeriodo);
  return mapearPeriodo(doPeriodo, extraWhatsapp(campPlat, conjPlat));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "acesso negado" });
  const corpo = await req.json().catch(() => ({}));
  const acao = corpo?.acao;
  if (acao !== "validar" && acao !== "sincronizar" && acao !== "conferir") return json(400, { ok: false, erro: "acao: validar, sincronizar ou conferir" });

  let q = sb.from("relatorios_meta_bms").select("bm,secret").eq("ativa", true);
  if (typeof corpo.bm === "string") q = q.eq("bm", corpo.bm);
  const { data: bms, error: eBms } = await q;
  if (eBms) return json(500, { ok: false, erro: eBms.message });

  const resultado: Record<string, unknown>[] = [];
  for (const { bm, secret } of bms ?? []) {
    const token = Deno.env.get(secret) ?? "";
    if (!token) { resultado.push({ bm, ok: false, erro: `secret ${secret} não cadastrado` }); continue; }
    try {
      if (acao === "validar") {
        const contas = await pegar<{ account_id: string; name: string; account_status: number; currency: string }>(
          token, "me/adaccounts", { fields: "account_id,name,account_status,currency" });
        const { error } = await sb.from("relatorios_contas").upsert(
          contas.map((c) => ({ plataforma: "meta", conta_id: c.account_id, conta_nome: c.name, grupo: bm })),
          { onConflict: "plataforma,conta_id" }); // não toca cliente_id nem ativa
        resultado.push({ bm, ok: !error, erro: error?.message, contas: contas.map((c) => ({ conta_id: c.account_id, nome: c.name, status: c.account_status, moeda: c.currency })) });
      } else if (acao === "conferir") {
        // Só leitura: totais por campanha de cada período, para o script de conferência comparar com a soma do banco. Não grava nada.
        const periodos = (Array.isArray(corpo.periodos) ? corpo.periodos : []).slice(0, 4)
          .filter((p: unknown) => Array.isArray(p) && /^\d{4}-\d{2}-\d{2}$/.test(p[0]) && /^\d{4}-\d{2}-\d{2}$/.test(p[1]) && p[0] <= p[1]) as [string, string][];
        if (!periodos.length) throw new ErroMeta("periodos: [[ini,fim],..] (até 4)");
        let qc = sb.from("relatorios_contas").select("id,conta_id,conta_nome").eq("plataforma", "meta").eq("grupo", bm).eq("ativa", true).not("cliente_id", "is", null);
        if (typeof corpo.conta === "string") qc = qc.eq("conta_id", corpo.conta);
        const { data: contas, error } = await qc;
        if (error) throw new ErroMeta(error.message);
        for (const c of contas ?? []) {
          try {
            const act = `act_${c.conta_id}`;
            const campanhas = await comHomonimasConhecidas(sb, c.id, await pegar<Campanha>(token, `${act}/campaigns`, { fields: "id,name,objective,effective_status,daily_budget,lifetime_budget" }));
            const porPeriodo: Record<string, Record<string, Record<string, number>>> = {};
            const indicadores: Record<string, string> = {};
            for (const [ini, fim] of periodos) {
              const insights = await pegar<InsightDia>(token, `${act}/insights`, {
                level: "campaign", time_range: JSON.stringify({ since: ini, until: fim }),
                fields: "campaign_id,campaign_name,spend,impressions,clicks,inline_link_clicks,instagram_profile_visits,instagram_profile_follow,reach,frequency,results,actions,action_values" });
              const homonimas = nomesUnicos(campanhas, insights);
              const camps = campanhas.map((x) => homonimas.has(x.name) && x.id ? { ...x, name: comId(x.name, x.id) } : x);
              if (typeof corpo.bruto === "string") (indicadores as Record<string, unknown>)[`bruto ${ini}`] = insights.filter((r) => r.campaign_name.includes(corpo.bruto)).map((r) => ({ n: r.campaign_name, results: r.results, actions: r.actions?.filter((a) => /lead|messag|conversation|click|engage/.test(a.action_type)) })); // diagnóstico: linha crua da Meta
              const out: Record<string, Record<string, number>> = {};
              for (const r of insights) { const ind = r.results?.find((x) => x?.indicator)?.indicator; if (ind) indicadores[r.campaign_name] = ind; }
              for (const l of mapearInsights(insights, camps)) out[l.campanha] = l.m;
              for (const l of await alcanceDoPeriodo(token, act, ini, fim, campanhas)) out[l.campanha] = { ...(out[l.campanha] ?? {}), ...l.m };
              porPeriodo[`${ini}|${fim}`] = out;
            }
            resultado.push({ bm, conta: c.conta_nome, conta_id: c.conta_id, ok: true, periodos: porPeriodo, indicadores });
          } catch (e) { resultado.push({ bm, conta: c.conta_nome, conta_id: c.conta_id, ok: false, erro: (e as Error).message }); }
        }
      } else {
        const iso = /^\d{4}-\d{2}-\d{2}$/;
        const periodos: [string, string][] = (Array.isArray(corpo.periodos) ? corpo.periodos : []).slice(0, 4)
          .filter((p: unknown) => Array.isArray(p) && iso.test(p[0]) && iso.test(p[1]) && p[0] < p[1]) as [string, string][];
        const dias = Math.min(62, Math.max(1, Number(corpo.dias) || 7));
        let ate = new Date(Date.now() - 86400000); // até ontem, como o script do Google
        let desde = new Date(ate.getTime() - (dias - 1) * 86400000);
        if (iso.test(corpo.desde) && iso.test(corpo.ate)) { // janela explícita (máx. 62 dias, até hoje em São Paulo: o Gerenciador também mostra o dia parcial)
          const d = new Date(`${corpo.desde}T12:00:00Z`), a = new Date(`${corpo.ate}T12:00:00Z`);
          if (d <= a && a.getTime() - d.getTime() < 62 * 86400000 && dia(a) <= dia(new Date(Date.now() - 3 * 3600000))) { desde = d; ate = a; }
        }
        let qs = sb.from("relatorios_contas").select("id,conta_id,conta_nome,top_criativos")
          .eq("plataforma", "meta").eq("grupo", bm).eq("ativa", true).not("cliente_id", "is", null);
        if (typeof corpo.conta === "string") qs = qs.eq("conta_id", corpo.conta); // uma conta por chamada: BM grande estoura os 150 s
        const { data: contas, error } = await qs;
        if (error) throw new ErroMeta(error.message);
        for (const c of contas ?? []) {
          try {
            const act = `act_${c.conta_id}`;
            const [insights, campanhasAPI] = await Promise.all([
              pegar<InsightDia>(token, `${act}/insights`, {
                level: "campaign", time_increment: "1", time_range: JSON.stringify({ since: dia(desde), until: dia(ate) }),
                fields: "campaign_id,campaign_name,spend,impressions,clicks,inline_link_clicks,instagram_profile_visits,instagram_profile_follow,reach,frequency,results,actions,action_values" }),
              pegar<Campanha>(token, `${act}/campaigns`, { fields: "id,name,objective,effective_status,daily_budget,lifetime_budget" }),
            ]);
            const campanhas = await comHomonimasConhecidas(sb, c.id, campanhasAPI);
            const agora = new Date().toISOString();
            const homonimas = nomesUnicos(campanhas, insights);
            const camps = campanhas.map((x) => homonimas.has(x.name) && x.id ? { ...x, name: comId(x.name, x.id) } : x);
            if (homonimas.size) { // apaga a linha antiga que juntava as homônimas sob o nome sem ID (senão o período soma em dobro)
              const { error: e } = await sb.from("relatorios_metricas_dia").delete().eq("conta", c.id).in("campanha", [...homonimas]).gte("data", dia(desde)).lte("data", dia(ate));
              if (e) throw new ErroMeta(e.message);
            }
            const rows = mapearInsights(insights, camps).map((l) => ({ conta: c.id, campanha: l.campanha, data: l.data, data_fim: l.data, m: l.m, atualizado_em: agora }));
            for (let i = 0; i < rows.length; i += 500) {
              const { error: e } = await sb.from("relatorios_metricas_dia").upsert(rows.slice(i, i + 500), { onConflict: "conta,campanha,data,data_fim" });
              if (e) throw new ErroMeta(e.message);
            }
            // Anúncios por dia (só contas marcadas com top_criativos): base do "Melhores criativos" do relatório.
            if (c.top_criativos) {
              const ads = await pegar<{ campaign_name: string; ad_id: string; ad_name: string; date_start: string; spend?: string; actions?: { action_type: string; value: string }[] }>(token, `${act}/insights`, {
                level: "ad", time_increment: "1", time_range: JSON.stringify({ since: dia(desde), until: dia(ate) }), fields: "campaign_name,ad_id,ad_name,spend,actions" });
              const lead = (a: typeof ads[number]) => Number((a.actions?.find((x) => x.action_type === "lead") ?? a.actions?.find((x) => x.action_type === "onsite_conversion.lead_grouped"))?.value) || 0;
              const linAds = ads.map((a) => ({ conta: c.id, campanha: a.campaign_name, anuncio_id: a.ad_id, anuncio: a.ad_name, data: a.date_start, investimento: Number(a.spend) || 0, leads: lead(a), atualizado_em: agora }));
              for (let i = 0; i < linAds.length; i += 500) {
                const { error: e } = await sb.from("relatorios_anuncios_dia").upsert(linAds.slice(i, i + 500), { onConflict: "conta,anuncio_id,data" });
                if (e) throw new ErroMeta(e.message);
              }
            }
            // Alcance e frequência de cada período pedido (linha fechada data..data_fim; dia único já vem na linha do dia).
            let periodosGravados = 0;
            for (const [ini, fim] of periodos) {
              const lin = await alcanceDoPeriodo(token, act, ini, fim, campanhas);
              if (!lin.length) continue;
              const { error: e } = await sb.from("relatorios_metricas_dia").upsert(
                lin.map((l) => ({ conta: c.id, campanha: l.campanha, data: ini, data_fim: fim, m: l.m, atualizado_em: agora })), { onConflict: "conta,campanha,data,data_fim" });
              if (e) throw new ErroMeta(e.message);
              periodosGravados++;
            }
            // Diagnóstico: testa campos de insights pelo nome (um por chamada) para achar de onde vem "Seguidores no Instagram".
            const sondas: Record<string, unknown> = {};
            if (corpo.diagnostico && Array.isArray(corpo.campos_extra) && /matheus/i.test(c.conta_nome)) {
              for (const f of corpo.campos_extra.slice(0, 8).filter((x: unknown) => typeof x === "string" && /^[a-z_]+$/.test(x as string))) {
                try {
                  const r = await pegar<Record<string, unknown>>(token, `${act}/insights`, { level: "campaign", time_range: JSON.stringify({ since: dia(desde), until: dia(ate) }), fields: `campaign_name,${f}` });
                  sondas[f] = r.map((x) => `${x.campaign_name}=${JSON.stringify(x[f])}`).join(" | ").slice(0, 400);
                } catch (e) { sondas[f] = `ERRO ${(e as Error).message.slice(0, 160)}`; }
              }
            }
            await sb.from("relatorios_contas").update({ ultimo_envio: agora }).eq("id", c.id);
            resultado.push({ bm, conta: c.conta_nome, conta_id: c.conta_id, ok: true, linhas: rows.length, periodos: periodosGravados, tipos_de_acao: tiposDeAcao(insights), ...(corpo.diagnostico ? { valores: valoresDeAcao(insights, /follow|like|instagram/i), sondas } : {}) });
          } catch (e) { resultado.push({ bm, conta: c.conta_nome, conta_id: c.conta_id, ok: false, erro: (e as Error).message }); }
        }
      }
    } catch (e) { resultado.push({ bm, ok: false, erro: (e as Error).message }); }
  }
  return json(200, { ok: true, acao, resultado });
});
