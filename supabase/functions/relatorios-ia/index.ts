// supabase/functions/relatorios-ia/index.ts
// "Melhorar com IA" do texto da semana de UM cliente. Só reescreve o texto; nenhum número novo pode aparecer.
// POST { texto: string }  ->  { ok: true, texto: string }
// deno-lint-ignore-file no-explicit-any
import Anthropic from "npm:@anthropic-ai/sdk@0.133.0";
import { acessoLiberado } from "../_comum/acesso.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

const SISTEMA = `Você reescreve o resumo semanal de tráfego pago que um gestor escreveu para o cliente.
Regras:
- Português do Brasil, tom profissional e direto, frases curtas. Pode virar tópicos iniciados por "- ".
- Corrija ortografia, pontuação e clareza. Não invente fatos, causas, ações ou números.
- Mantenha todos os números e valores exatamente como estão. Nunca acrescente número que não esteja no texto original.
- Devolva só o texto reescrito, sem comentários, sem aspas e sem título.`;

const numeros = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")).sort();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "acesso negado" });
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json(500, { ok: false, erro: "Falta o secret ANTHROPIC_API_KEY." });
  const corpo = await req.json().catch(() => ({}));
  const texto = typeof corpo?.texto === "string" ? corpo.texto.trim() : "";
  if (!texto) return json(400, { ok: false, erro: "texto vazio" });
  if (texto.length > 4000) return json(400, { ok: false, erro: "texto grande demais (máximo 4000 caracteres)" });

  try {
    const r: any = await new Anthropic({ maxRetries: 1, timeout: 60_000 }).messages.create({
      model: Deno.env.get("CLAUDE_MODELO") || "claude-sonnet-5-5",
      max_tokens: 1500,
      system: SISTEMA,
      messages: [{ role: "user", content: texto }],
    });
    const novo = (r.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
    if (!novo) return json(502, { ok: false, erro: "A IA devolveu um texto vazio." });
    // Trava contra invenção: todo número do resultado precisa existir no original.
    const orig = numeros(texto);
    const sobra = numeros(novo).filter((n) => { const i = orig.indexOf(n); if (i < 0) return true; orig.splice(i, 1); return false; });
    if (sobra.length) return json(422, { ok: false, erro: `A IA acrescentou número que não estava no texto (${sobra.join(", ")}). Descartado.` });
    return json(200, { ok: true, texto: novo });
  } catch (e) {
    console.error("relatorios-ia:", (e as any)?.status, (e as any)?.message);
    return json(502, { ok: false, erro: "Não foi possível falar com o Claude agora." });
  }
});
