// supabase/functions/relatorios-envio/index.ts
// Envio dos relatórios pelo WhatsApp (Evolution, instância "André Lopes - Business").
// POST { acao: "atualizar_grupos" } -> 202 { ok: true }. A Evolution leva ~2 min para listar os grupos,
//   então a lista é buscada em segundo plano e gravada em relatorios_envio_grupos; o seletor do app lê dessa tabela.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado } from "../_comum/acesso.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

const evo = (caminho: string, init: RequestInit = {}) =>
  fetch(`${Deno.env.get("EVOLUTION_URL")}${caminho.replace("{i}", encodeURIComponent(Deno.env.get("EVOLUTION_INSTANCE")!))}`, {
    ...init,
    headers: { apikey: Deno.env.get("EVOLUTION_INSTANCE_KEY")!, "Content-Type": "application/json" },
  });

async function atualizarGrupos() {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const r = await evo("/group/fetchAllGroups/{i}?getParticipants=false");
  if (!r.ok) throw new Error(`Evolution ${r.status}`);
  const lista: any[] = await r.json();
  const linhas = lista
    .filter((g) => g?.id && g?.subject)
    .map((g) => ({ jid: g.id, nome: String(g.subject), membros: g.size ?? null, atualizado_em: new Date().toISOString() }));
  for (let i = 0; i < linhas.length; i += 200) {
    const { error } = await sb.from("relatorios_envio_grupos").upsert(linhas.slice(i, i + 200));
    if (error) throw error;
  }
  // grupos que o número não participa mais saem do cache
  const ids = linhas.map((l) => l.jid);
  if (ids.length) await sb.from("relatorios_envio_grupos").delete().not("jid", "in", `(${ids.map((x) => `"${x}"`).join(",")})`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "Use POST." });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "Acesso negado." });
  const { acao } = await req.json().catch(() => ({}));
  if (acao === "atualizar_grupos") {
    // @ts-ignore EdgeRuntime existe no Supabase
    EdgeRuntime.waitUntil(atualizarGrupos().catch((e) => console.error("atualizar_grupos", e?.message || e)));
    return json(202, { ok: true });
  }
  return json(400, { ok: false, erro: "Ação desconhecida." });
});
