// supabase/functions/relatorios-voz/index.ts
// Ditado do resumo da semana: recebe o áudio gravado no navegador e devolve o texto, com vírgulas e os termos do nicho.
// POST (corpo = áudio, Content-Type = audio/webm|mp4|...)  ->  { ok: true, texto: string }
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

const TERMOS = "CPL, CPC, CPM, CTR, ROAS, CRM, leads, conversas, campanha de mensagens, visitas ao perfil, seguidores, Meta Ads, Google Ads, TikTok Ads, Performance Max, criativo, público, saldo, verba, agendamento, consulta";

/** Dica para o Whisper: termos fixos do nicho + os termos que o André já corrigiu no Transcritor (mais usados primeiro). */
async function dica(): Promise<string> {
  let extras: string[] = [];
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data } = await sb.from("transcritor_termos").select("para").order("vezes", { ascending: false }).limit(40);
    extras = (data ?? []).map((r: any) => String(r.para)).filter(Boolean);
  } catch { /* segue só com os termos fixos */ }
  return `Resumo semanal de tráfego pago, em português do Brasil, com vírgulas e pontos. Termos: ${[TERMOS, ...extras].join(", ")}`.slice(0, 900);
}

async function transcrever(audio: Blob, tipo: string, modelo: string, prompt: string): Promise<Response> {
  const ext = tipo.includes("mp4") ? "mp4" : tipo.includes("ogg") ? "ogg" : tipo.includes("wav") ? "wav" : "webm";
  const f = new FormData();
  f.append("file", audio, `ditado.${ext}`);
  f.append("model", modelo);
  f.append("language", "pt");
  f.append("prompt", prompt);
  return await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("OPENAI_API_KEY")}` }, body: f });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "acesso negado" });
  if (!Deno.env.get("OPENAI_API_KEY")) return json(500, { ok: false, erro: "Falta o secret OPENAI_API_KEY." });
  const tipo = (req.headers.get("content-type") || "audio/webm").split(";")[0];
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length < 1000) return json(400, { ok: false, erro: "Áudio vazio ou curto demais." });
  if (bytes.length > 24 * 1024 * 1024) return json(413, { ok: false, erro: "Áudio grande demais (máximo 24 MB)." });
  const audio = new Blob([bytes], { type: tipo });
  const prompt = await dica();
  try {
    let r = await transcrever(audio, tipo, Deno.env.get("OPENAI_MODELO_TRANSCRICAO") || "gpt-4o-transcribe", prompt);
    if (!r.ok) r = await transcrever(audio, tipo, "whisper-1", prompt); // reserva
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) { console.error("relatorios-voz:", r.status, j?.error?.message); return json(502, { ok: false, erro: "Não foi possível transcrever o áudio agora." }); }
    const texto = String(j.text ?? "").trim();
    if (!texto) return json(422, { ok: false, erro: "Não ouvi nada no áudio." });
    return json(200, { ok: true, texto });
  } catch (e) {
    console.error("relatorios-voz:", (e as any)?.message);
    return json(502, { ok: false, erro: "Não foi possível transcrever o áudio agora." });
  }
});
