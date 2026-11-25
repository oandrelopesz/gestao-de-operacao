// supabase/functions/relatorios-tiktok/index.ts
// TikTok Ads só leitura (Reporting) para os Relatórios. Único lugar do sistema que chama a Business API para isso.
// Um token por usuário que autorizou o app, em secrets TIKTOK_TOKEN_<NOME>. Também precisa de TIKTOK_APP_ID e TIKTOK_APP_SECRET.
// Os tokens nunca saem desta função: nem na resposta, nem em erro.
// POST { acao: "validar" }                         lista as contas que cada token enxerga e registra em relatorios_contas
// POST { acao: "sincronizar", dias?: 1..62 }       grava campanha x dia das contas ligadas a cliente (padrão 7 dias)
// POST { acao: "trocar_codigo", auth_code, nome }  troca o auth_code do aceite por token (guarde o retorno no secret TIKTOK_TOKEN_<NOME>)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado } from "../_comum/acesso.ts";
import { type LinhaTikTok, mapearReport, metricasVistas } from "./mapear.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const API = "https://business-api.tiktok.com/open_api/v1.3";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

class ErroTikTok extends Error {}

/** GET com token no cabeçalho. A API devolve HTTP 200 com code != 0 em erro. */
async function pegar<T>(token: string, caminho: string, params: Record<string, string>): Promise<T> {
  let r: Response | undefined;
  for (let t = 0; t < 3; t++) { // ponytail: 3 tentativas fixas em 429/5xx; backoff por código de limite só se aparecer
    r = await fetch(`${API}/${caminho}?${new URLSearchParams(params)}`, { headers: { "Access-Token": token } });
    if (r.status !== 429 && r.status < 500) break;
    await new Promise((ok) => setTimeout(ok, 1500 * (t + 1)));
  }
  const corpo = await r!.json().catch(() => ({}));
  if (!r!.ok || corpo?.code !== 0) {
    throw new ErroTikTok(`TikTok ${r!.status} código ${corpo?.code ?? "?"}: ${String(corpo?.message ?? "sem detalhe").split(token).join("***")}`);
  }
  return corpo.data as T;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "acesso negado" });
  const corpo = await req.json().catch(() => ({}));
  const acao = corpo?.acao;
  const appId = Deno.env.get("TIKTOK_APP_ID") ?? "";
  const appSecret = Deno.env.get("TIKTOK_APP_SECRET") ?? "";
  if (!appId || !appSecret) return json(200, { ok: false, erro: "secrets TIKTOK_APP_ID e TIKTOK_APP_SECRET não cadastrados" });

  if (acao === "trocar_codigo") {
    // O único caso em que o token aparece na resposta: é a hora de guardá-lo no secret. Chamada só com a chave de cron.
    const r = await fetch(`${API}/oauth2/access_token/`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: appId, secret: appSecret, auth_code: String(corpo.auth_code ?? "") }),
    });
    const c = await r.json().catch(() => ({}));
    if (c?.code !== 0) return json(200, { ok: false, erro: `TikTok código ${c?.code ?? "?"}: ${c?.message ?? "sem detalhe"}` });
    return json(200, { ok: true, access_token: c.data?.access_token, advertiser_ids: c.data?.advertiser_ids });
  }
  if (acao !== "validar" && acao !== "sincronizar") return json(400, { ok: false, erro: "acao: validar, sincronizar ou trocar_codigo" });

  const tokens = Object.entries(Deno.env.toObject()).filter(([k, v]) => k.startsWith("TIKTOK_TOKEN_") && v);
  if (!tokens.length) return json(200, { ok: false, erro: "nenhum secret TIKTOK_TOKEN_* cadastrado" });

  const resultado: Record<string, unknown>[] = [];
  for (const [secret, token] of tokens) {
    try {
      const { list } = await pegar<{ list: { advertiser_id: string; advertiser_name: string }[] }>(
        token, "oauth2/advertiser/get/", { app_id: appId, secret: appSecret });
      if (acao === "validar") {
        const { error } = await sb.from("relatorios_contas").upsert(
          list.map((c) => ({ plataforma: "tiktok", conta_id: c.advertiser_id, conta_nome: c.advertiser_name, grupo: secret })),
          { onConflict: "plataforma,conta_id" }); // não toca cliente_id nem ativa
        resultado.push({ secret, ok: !error, erro: error?.message, contas: list.map((c) => ({ conta_id: c.advertiser_id, nome: c.advertiser_name })) });
        continue;
      }
      const dias = Math.min(62, Math.max(1, Number(corpo.dias) || 7));
      const ate = new Date(Date.now() - 86400000); // até ontem, como o Google e a Meta
      const desde = new Date(ate.getTime() - (dias - 1) * 86400000);
      const { data: contas, error } = await sb.from("relatorios_contas").select("id,conta_id,conta_nome")
        .eq("plataforma", "tiktok").in("conta_id", list.map((c) => c.advertiser_id)).eq("ativa", true).not("cliente_id", "is", null);
      if (error) throw new ErroTikTok(error.message);
      for (const c of contas ?? []) {
        try {
          const linhas: LinhaTikTok[] = [];
          for (let pagina = 1; pagina <= 20; pagina++) {
            const d = await pegar<{ list: LinhaTikTok[]; page_info: { total_page: number } }>(token, "report/integrated/get/", {
              advertiser_id: c.conta_id, report_type: "BASIC", data_level: "AUCTION_CAMPAIGN",
              dimensions: JSON.stringify(["campaign_id", "stat_time_day"]),
              metrics: JSON.stringify(["campaign_name", "spend", "impressions", "clicks", "conversion", "reach", "profile_visits"]),
              start_date: dia(desde), end_date: dia(ate), page: String(pagina), page_size: "1000",
            });
            linhas.push(...d.list);
            if (pagina >= (d.page_info?.total_page ?? 1)) break;
          }
          const agora = new Date().toISOString();
          const rows = mapearReport(linhas).map((l) => ({ conta: c.id, campanha: l.campanha, data: l.data, data_fim: l.data, m: l.m, atualizado_em: agora }));
          for (let i = 0; i < rows.length; i += 500) {
            const { error: e } = await sb.from("relatorios_metricas_dia").upsert(rows.slice(i, i + 500), { onConflict: "conta,campanha,data,data_fim" });
            if (e) throw new ErroTikTok(e.message);
          }
          await sb.from("relatorios_contas").update({ ultimo_envio: agora }).eq("id", c.id);
          resultado.push({ secret, conta: c.conta_nome, ok: true, linhas: rows.length, metricas_vistas: metricasVistas(linhas) });
        } catch (e) { resultado.push({ secret, conta: c.conta_nome, ok: false, erro: (e as Error).message }); }
      }
    } catch (e) { resultado.push({ secret, ok: false, erro: (e as Error).message }); }
  }
  return json(200, { ok: true, acao, resultado });
});
