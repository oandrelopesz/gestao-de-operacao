// supabase/functions/relatorios-ingest/index.ts
// Recebe as linhas campanha x dia do Google Ads Script (uma conta por chamada). O navegador não chama esta função.
// Chave no header x-relatorios-key (secret RELATORIOS_INGEST_KEY, mínimo 32 caracteres).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { iguais } from "../_comum/acesso.ts";
import { validarEnvio } from "./validar.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  const chave = Deno.env.get("RELATORIOS_INGEST_KEY") ?? "";
  const enviada = req.headers.get("x-relatorios-key") ?? "";
  if (chave.length < 32 || !iguais(enviada, chave)) return json(401, { ok: false, erro: "chave" });

  const texto = await req.text();
  if (texto.length > 2_000_000) return json(413, { ok: false, erro: "corpo grande demais" });
  let corpo: unknown;
  try { corpo = JSON.parse(texto); } catch { return json(400, { ok: false, erro: "JSON inválido" }); }
  const v = validarEnvio(corpo);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const { envio } = v;

  // Conta nova nasce sem cliente; conta existente mantém o cliente ligado (o upsert só toca estas colunas).
  const conta = await sb.from("relatorios_contas")
    .upsert({ plataforma: "google", conta_id: envio.conta_id, conta_nome: envio.conta_nome, grupo: envio.login, ultimo_envio: new Date().toISOString() },
      { onConflict: "plataforma,conta_id" })
    .select("id").single();
  if (conta.error) return json(500, { ok: false, erro: conta.error.message });

  const agora = new Date().toISOString();
  const rows = envio.linhas.map((l) => ({ conta: conta.data.id, campanha: l.campanha, data: l.data, data_fim: l.data, m: l.m, atualizado_em: agora }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from("relatorios_metricas_dia").upsert(rows.slice(i, i + 500), { onConflict: "conta,campanha,data,data_fim" });
    if (error) return json(500, { ok: false, erro: error.message });
  }
  return json(200, { ok: true, conta_id: envio.conta_id, linhas: rows.length });
});
