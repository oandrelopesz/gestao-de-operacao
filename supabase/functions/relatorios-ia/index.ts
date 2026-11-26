// supabase/functions/relatorios-ia/index.ts
// "Melhorar com IA" de UM cliente. Nenhum número novo pode aparecer em nenhum dos modos.
// POST { texto: string, contexto?: string }  ->  { ok: true, texto: string }     (reescreve o resumo da semana, em tópicos quando couber; contexto = relatório do cliente, só para a IA entender)
// POST { modo: "recomendar", relatorio, semana, pedidos: string[] }  ->  { ok: true, proximos: string[], fechamento: string }
// POST { modo: "semana", relatorio, texto, pedidos: string[] }  ->  { ok: true, texto, proximos: string[], fechamento: string }   (uma só geração: resumo + próximos passos + frase final)
// deno-lint-ignore-file no-explicit-any
import Anthropic from "npm:@anthropic-ai/sdk@0.133.0";
import { acessoLiberado } from "../_comum/acesso.ts";
import { lerSemana, numeros, numerosNovos } from "./travar.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

const SISTEMA = `Você reescreve o resumo semanal de tráfego pago que um gestor escreveu para o cliente.
Regras:
- Português do Brasil, tom profissional e direto, frases curtas.
- O texto pode ter sido ditado por voz: ajuste vírgulas, pontos e frases quebradas. Quando falar de assuntos diferentes, separe em tópicos, um por linha, cada um iniciado por "- ". Se for um assunto só, mantenha em frase corrida.
- Corrija ortografia, pontuação e clareza. Não invente fatos, causas, ações ou números.
- Mantenha todos os números e valores exatamente como estão. Nunca acrescente número que não esteja no texto original.
- Se vier um CONTEXTO (relatório com os números do cliente), use-o só para entender a semana e escolher o que destacar. Pode citar números dele, nunca invente outros.
- Devolva só o texto reescrito, sem comentários, sem aspas e sem título.`;

const SISTEMA_RECOMENDAR = `Você escreve o fecho de um relatório semanal de tráfego pago que o gestor envia ao cliente pelo WhatsApp.
Você recebe: o relatório com os números do período, o que o gestor contou da semana e os próximos passos que ele pediu.
Devolva SOMENTE um JSON: {"proximos": ["...", "..."], "fechamento": "..."}
- "proximos": de 2 a 4 tópicos curtos para a seção "Recomendações e Próximos Passos". Cruze as métricas, o contexto da semana e os pedidos do gestor. Todo pedido do gestor deve aparecer. Cada tópico diz o que fazer e por quê, sem inventar fatos.
- "fechamento": UMA frase motivacional que resume o relatório (o que segurou, o que melhorou, o que vem agora), tom animado e profissional, no máximo um emoji no fim.
- NUNCA sugira criativo novo nem mais verba para campanha marcada como desativada.
- Português do Brasil. Use só números que estejam no material recebido; nunca crie número, percentual ou meta.`;

const SISTEMA_SEMANA = `Você escreve a parte de texto de um relatório semanal de tráfego pago que o gestor envia ao cliente pelo WhatsApp.
Você recebe: o relatório com os números do período, o que o gestor contou da semana e os próximos passos que ele pediu.
Devolva SOMENTE um JSON: {"texto": "...", "proximos": ["...", "..."], "fechamento": "..."}
- "texto": o que o gestor contou da semana, reescrito. Português do Brasil, tom profissional e direto, frases curtas. Pode ter sido ditado por voz: ajuste vírgulas, pontos e frases quebradas. Se falar de assuntos diferentes, separe em linhas iniciadas por "- ". Corrija ortografia e clareza, sem inventar fatos, causas ou ações.
- "proximos": de 2 a 4 tópicos curtos para a seção "Recomendações e Próximos Passos". Cruze as métricas, o texto da semana e os pedidos do gestor. Todo pedido do gestor deve aparecer. Cada tópico diz o que fazer e por quê, sem inventar fatos.
- "fechamento": UMA frase motivacional que resume o relatório (o que segurou, o que melhorou, o que vem agora), tom animado e profissional, no máximo um emoji no fim.
- NUNCA sugira criativo novo nem mais verba para campanha marcada como desativada.
- Use só números que estejam no material recebido; nunca crie número, percentual ou meta.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "acesso negado" });
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json(500, { ok: false, erro: "Falta o secret ANTHROPIC_API_KEY." });
  const corpo = await req.json().catch(() => ({}));
  if (corpo?.modo === "recomendar") return await recomendar(corpo);
  if (corpo?.modo === "semana") return await semanaCompleta(corpo);
  const texto = typeof corpo?.texto === "string" ? corpo.texto.trim() : "";
  if (!texto) return json(400, { ok: false, erro: "texto vazio" });
  const contexto = typeof corpo?.contexto === "string" ? corpo.contexto.trim() : "";
  if (contexto.length > 8000) return json(400, { ok: false, erro: "contexto grande demais" });
  if (texto.length > 4000) return json(400, { ok: false, erro: "texto grande demais (máximo 4000 caracteres)" });

  try {
    const r: any = await new Anthropic({ maxRetries: 1, timeout: 60_000 }).messages.create({
      model: Deno.env.get("CLAUDE_MODELO") || "claude-sonnet-5-5",
      max_tokens: 1500,
      system: SISTEMA,
      messages: [{ role: "user", content: contexto ? `CONTEXTO (relatório do cliente):
${contexto}

TEXTO DO GESTOR PARA REESCREVER:
${texto}` : texto }],
    });
    const novo = (r.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
    if (!novo) return json(502, { ok: false, erro: "A IA devolveu um texto vazio." });
    // Trava contra invenção: todo número do resultado precisa existir no original.
    // Com contexto, vale qualquer número do texto ou do relatório; sem contexto, só os do texto, na mesma quantidade.
    const orig = numeros(texto);
    const permitidos = new Set(numeros(`${texto} ${contexto}`));
    const sobra = numeros(novo).filter((n) => {
      if (contexto) return !permitidos.has(n);
      const i = orig.indexOf(n); if (i < 0) return true; orig.splice(i, 1); return false;
    });
    if (sobra.length) return json(422, { ok: false, erro: `A IA acrescentou número que não estava no texto (${sobra.join(", ")}). Descartado.` });
    return json(200, { ok: true, texto: novo });
  } catch (e) {
    console.error("relatorios-ia:", (e as any)?.status, (e as any)?.message);
    return json(502, { ok: false, erro: "Não foi possível falar com o Claude agora." });
  }
});

async function recomendar(c: any): Promise<Response> {
  const relatorio = typeof c.relatorio === "string" ? c.relatorio.trim() : "";
  const semana = typeof c.semana === "string" ? c.semana.trim() : "";
  const pedidos: string[] = Array.isArray(c.pedidos) ? c.pedidos.map((x: unknown) => String(x).trim()).filter(Boolean) : [];
  if (!relatorio) return json(400, { ok: false, erro: "relatório vazio" });
  const lista = pedidos.map((p) => `- ${p}`).join("\n") || "(nenhum)";
  const material = `RELATÓRIO:\n${relatorio}\n\nO QUE O GESTOR CONTOU DA SEMANA:\n${semana || "(nada)"}\n\nPRÓXIMOS PASSOS PEDIDOS PELO GESTOR:\n${lista}`;
  if (material.length > 12000) return json(400, { ok: false, erro: "material grande demais" });
  try {
    const r: any = await new Anthropic({ maxRetries: 1, timeout: 60_000 }).messages.create({
      model: Deno.env.get("CLAUDE_MODELO") || "claude-sonnet-5-5",
      max_tokens: 1200,
      system: SISTEMA_RECOMENDAR,
      messages: [{ role: "user", content: material }],
    });
    const bruto = (r.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    const achado = bruto.match(/\{[\s\S]*\}/);
    const j = achado ? JSON.parse(achado[0]) : null;
    const proximos: string[] = Array.isArray(j?.proximos) ? j.proximos.map((x: unknown) => String(x).trim().replace(/^[-•]\s*/, "")).filter(Boolean) : [];
    const fechamento = typeof j?.fechamento === "string" ? j.fechamento.trim() : "";
    if (!proximos.length || !fechamento) return json(502, { ok: false, erro: "A IA devolveu uma resposta incompleta. Tente de novo." });
    // Trava contra invenção: todo número do resultado precisa existir no material enviado.
    const sobra = numerosNovos(material, [...proximos, fechamento]);
    if (sobra.length) return json(422, { ok: false, erro: `A IA acrescentou número que não estava no relatório (${sobra.join(", ")}). Descartado.` });
    return json(200, { ok: true, proximos, fechamento });
  } catch (e) {
    console.error("relatorios-ia recomendar:", (e as any)?.status, (e as any)?.message);
    return json(502, { ok: false, erro: "Não foi possível falar com o Claude agora." });
  }
}

async function semanaCompleta(c: any): Promise<Response> {
  const relatorio = typeof c.relatorio === "string" ? c.relatorio.trim() : "";
  const texto = typeof c.texto === "string" ? c.texto.trim() : "";
  const pedidos: string[] = Array.isArray(c.pedidos) ? c.pedidos.map((x: unknown) => String(x).trim()).filter(Boolean) : [];
  if (!relatorio || !texto) return json(400, { ok: false, erro: "relatório ou texto vazio" });
  if (texto.length > 4000) return json(400, { ok: false, erro: "texto grande demais (máximo 4000 caracteres)" });
  const lista = pedidos.map((p) => `- ${p}`).join("\n") || "(nenhum)";
  const material = `RELATÓRIO:\n${relatorio}\n\nO QUE O GESTOR CONTOU DA SEMANA:\n${texto}\n\nPRÓXIMOS PASSOS PEDIDOS PELO GESTOR:\n${lista}`;
  if (material.length > 12000) return json(400, { ok: false, erro: "material grande demais" });
  try {
    const r: any = await new Anthropic({ maxRetries: 1, timeout: 60_000 }).messages.create({
      model: Deno.env.get("CLAUDE_MODELO") || "claude-sonnet-5-5",
      max_tokens: 1800,
      system: SISTEMA_SEMANA,
      messages: [{ role: "user", content: material }],
    });
    const bruto = (r.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    const l = lerSemana(bruto, material); // trava de números: todo número do resultado precisa existir no material
    return l.ok ? json(200, l) : json(l.status, { ok: false, erro: l.erro });
  } catch (e) {
    console.error("relatorios-ia semana:", (e as any)?.status, (e as any)?.message);
    return json(502, { ok: false, erro: "Não foi possível falar com o Claude agora." });
  }
}
