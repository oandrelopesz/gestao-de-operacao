// supabase/functions/saldo-real/index.ts
// Lê saldo e status de pagamento das contas Meta (só leitura) e grava em saldo_leituras. Chamada pelo pg_cron.
// POST { bm?: string }. Token por BM em secrets (nome em relatorios_meta_bms.secret); nunca sai desta função.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado } from "../_comum/acesso.ts";
import { type ContaMeta, lerConta } from "./mapear.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const API = `https://graph.facebook.com/${Deno.env.get("META_API_VERSION") || "v24.0"}`;
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

type Lido = ContaMeta & { currency?: string };

/** Lista as contas que o token enxerga (`me/adaccounts`), paginando pelo cursor. `?ids=` não existe mais na v26+. O token vai no cabeçalho e é apagado de qualquer erro. */
async function lerContas(token: string): Promise<Record<string, Lido>> {
  const out: Record<string, Lido> = {};
  let after = "";
  for (let pag = 0; pag < 20; pag++) {
    const q = new URLSearchParams({ limit: "200", fields: "account_id,account_status,spend_cap,amount_spent,is_prepay_account,currency", ...(after ? { after } : {}) });
    const r = await fetch(`${API}/me/adaccounts?${q}`, { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Meta ${r.status} código ${j?.error?.code ?? "?"}: ${String(j?.error?.message ?? "sem detalhe").split(token).join("***")}`);
    for (const d of j.data ?? []) out[String(d.account_id)] = d;
    after = j.paging?.cursors?.after && j.paging?.next ? j.paging.cursors.after : "";
    if (!after) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "acesso negado" });
  const corpo = await req.json().catch(() => ({}));
  let q = sb.from("relatorios_meta_bms").select("bm,secret").eq("ativa", true);
  if (typeof corpo.bm === "string") q = q.eq("bm", corpo.bm);
  const { data: bms, error } = await q;
  if (error) return json(500, { ok: false, erro: error.message });

  const saida: { bm: string; lidas: number; erros: { conta: string; erro: string }[] }[] = [];
  for (const { bm, secret } of bms ?? []) {
    const r = { bm, lidas: 0, erros: [] as { conta: string; erro: string }[] };
    saida.push(r);
    const token = Deno.env.get(secret) ?? "";
    if (!token) { r.erros.push({ conta: "*", erro: `secret ${secret} não cadastrado` }); continue; }
    const { data: contas } = await sb.from("relatorios_contas").select("id,conta_id").eq("plataforma", "meta").eq("ativa", true).eq("grupo", bm).not("cliente_id", "is", null);
    try {
      const lidos = await lerContas(token);
      for (const c of contas ?? []) {
        const d = lidos[c.conta_id];
        if (!d) { const e = "conta não veio na resposta da Meta"; r.erros.push({ conta: c.conta_id, erro: e }); await sb.rpc("saldo_leitura_erro", { p_conta: c.id, p_erro: e }); continue; }
        const l = lerConta(d);
        const { error: eg } = await sb.rpc("saldo_leitura_gravar", { p_conta: c.id, p_tipo: l.tipo, p_saldo: l.saldo, p_moeda: d.currency ?? "BRL", p_pagamento: l.pagamento });
        if (eg) r.erros.push({ conta: c.conta_id, erro: eg.message }); else r.lidas++;
      }
    } catch (e) {
      for (const c of contas ?? []) { r.erros.push({ conta: c.conta_id, erro: String((e as Error).message) }); await sb.rpc("saldo_leitura_erro", { p_conta: c.id, p_erro: String((e as Error).message) }); }
    }
  }
  return json(200, { ok: true, bms: saida });
});
