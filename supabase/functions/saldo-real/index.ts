// supabase/functions/saldo-real/index.ts
// Lê saldo e status de pagamento das contas Meta (só leitura) e grava em saldo_leituras. Chamada pelo pg_cron.
// POST { bm?: string } (cron, Meta). Token por BM em secrets (nome em relatorios_meta_bms.secret); nunca sai desta função.
// POST com cabeçalho x-saldo-key (Google, script do Google Ads): { conta_id, saldo, moeda, pagamento?, tipo?, lido_em? }.
// Chave única no secret SALDO_GOOGLE_KEY. Só grava conta Google já cadastrada em relatorios_contas. lido_em é aceito e ignorado (vale a hora do servidor).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado, iguais } from "../_comum/acesso.ts";
import { type ContaMeta, lerConta } from "./mapear.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const API = `https://graph.facebook.com/${Deno.env.get("META_API_VERSION") || "v24.0"}`;
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const TIPOS = ["prepago", "cartao", "orcamento_total"], PAGTOS = ["ok", "pendente", "graca", "desativada"];

async function ingestGoogle(req: Request, chave: string) {
  const esperada = Deno.env.get("SALDO_GOOGLE_KEY") || "";
  if (esperada.length < 32 || !iguais(chave, esperada)) return json(401, { ok: false, erro: "chave inválida" });
  const b = await req.json().catch(() => null);
  const contaId = String(b?.conta_id ?? "").replace(/\D/g, "");   // aceita 123-456-7890
  if (!contaId) return json(400, { ok: false, erro: "conta_id obrigatório" });
  const saldo = b.saldo === null || b.saldo === undefined ? null : Number(b.saldo);
  if (saldo !== null && !Number.isFinite(saldo)) return json(400, { ok: false, erro: "saldo inválido" });
  const tipo = String(b.tipo ?? (saldo === null ? "cartao" : "prepago"));
  const pagamento = String(b.pagamento ?? "ok");
  const moeda = String(b.moeda ?? "BRL").toUpperCase();
  if (!TIPOS.includes(tipo) || !PAGTOS.includes(pagamento) || !/^[A-Z]{3}$/.test(moeda)) return json(400, { ok: false, erro: "tipo, pagamento ou moeda inválido" });
  if (tipo !== "cartao" && saldo === null) return json(400, { ok: false, erro: "saldo obrigatório fora do cartão" });
  const comTracos = contaId.replace(/^(\d{3})(\d{3})(\d{4})$/, "$1-$2-$3");   // relatorios_contas guarda 123-456-7890
  const { data: c } = await sb.from("relatorios_contas").select("id").eq("plataforma", "google").eq("ativa", true).in("conta_id", [contaId, comTracos]).not("cliente_id", "is", null).maybeSingle();
  if (!c) return json(404, { ok: false, erro: "conta Google não cadastrada" });
  const { error } = await sb.rpc("saldo_leitura_gravar", { p_conta: c.id, p_tipo: tipo, p_saldo: tipo === "cartao" ? null : saldo, p_moeda: moeda, p_pagamento: pagamento });
  if (error) return json(500, { ok: false, erro: error.message });
  return json(200, { ok: true });
}

type Lido = ContaMeta & { currency?: string };

/** Lista as contas que o token enxerga (`me/adaccounts`), paginando pelo cursor. `?ids=` não existe mais na v26+. O token vai no cabeçalho e é apagado de qualquer erro. */
async function lerContas(token: string, campos = "account_id,account_status,spend_cap,amount_spent,is_prepay_account,currency"): Promise<Record<string, Lido>> {
  const out: Record<string, Lido> = {};
  let after = "";
  for (let pag = 0; pag < 20; pag++) {
    const q = new URLSearchParams({ limit: "200", fields: campos, ...(after ? { after } : {}) });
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
  const chaveGoogle = req.headers.get("x-saldo-key");
  if (chaveGoogle) return ingestGoogle(req, chaveGoogle);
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
      // Texto "Saldo disponível" (pré-pago e Pix/boleto). Pede à parte: sem a permissão, a leitura principal segue pela fórmula do cap.
      const fundos = await lerContas(token, "account_id,funding_source_details{type,display_string}").catch(() => ({} as Record<string, Lido>));
      for (const [id, f] of Object.entries(fundos)) if (lidos[id]) lidos[id].funding_source_details = f.funding_source_details;
      if (!Object.keys(fundos).length) r.erros.push({ conta: "*", erro: "funding_source_details indisponível para o token" });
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
