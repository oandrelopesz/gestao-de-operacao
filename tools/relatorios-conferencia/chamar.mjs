// Chama a edge function relatorios-meta com a chave interna dos robôs (CRON_KEY em %USERPROFILE%\.gestao\seguranca.env).
// A API da Meta só é chamada pela função (regra do projeto); este arquivo nunca fala com a Meta.
// Uso: node chamar.mjs '{"acao":"sincronizar","bm":"Spike & Co","desde":"2026-10-01","ate":"2026-10-30"}'
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const PASTA = join(process.env.USERPROFILE || process.env.HOME, ".gestao");
const URL_FUNCAO = "https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-meta";
const chave = () => readFileSync(join(PASTA, "seguranca.env"), "utf8").match(/^CRON_KEY=(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, "");

export async function chamar(corpo, tentativas = 2) {
  let ultimo;
  for (let t = 0; t < tentativas; t++) {
    const r = await fetch(URL_FUNCAO, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-key": chave() }, body: JSON.stringify(corpo) });
    const texto = await r.text();
    try { const j = JSON.parse(texto); if (r.ok) return j; ultimo = new Error(`HTTP ${r.status}: ${texto.slice(0, 300)}`); }
    catch { ultimo = new Error(`HTTP ${r.status}: ${texto.slice(0, 300)}`); }
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  throw ultimo;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const j = await chamar(JSON.parse(process.argv[2]), 1);
  const resumo = (j.resultado ?? []).map((x) => x.periodos && typeof x.periodos === "object" && !Array.isArray(x.periodos) && x.acao !== undefined ? x : { bm: x.bm, conta: x.conta, ok: x.ok, erro: x.erro, linhas: x.linhas, periodos: typeof x.periodos === "number" ? x.periodos : undefined });
  console.log(JSON.stringify({ ok: j.ok, acao: j.acao, resultado: resumo }, null, 1).slice(0, 6000));
}
