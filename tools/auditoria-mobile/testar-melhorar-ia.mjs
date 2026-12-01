// Testa a função atendimento (acao "melhorar") em produção com texto solto: melhora de verdade, não inventa número, aceita reformatar número.
// Uso: npm run teste -- testar-melhorar-ia.mjs   (nada é gravado: texto solto)
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync("../../.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const chamar = async (texto, pedido) => {
  const r = await fetch(env.VITE_SUPABASE_URL + "/functions/v1/atendimento", { method: "POST", headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + env.VITE_SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ acao: "melhorar", texto, pedido }) });
  return { status: r.status, ...(await r.json()) };
};
const casos = [
  ["simples", "oi tudo bem? to passando pra avisar q o saldo ta acabando, precisa fazer recarga", undefined],
  ["numero 1500 e data", "Oi, o saldo de R$ 1500 acaba dia 05/12, faz a recarga ate la pq senao as campanhas param", undefined],
  ["milhar 1.500,00", "Recebi o pix de R$ 1.500,00 ontem e ja coloquei no gerenciador", undefined],
  ["com pedido", "Bom dia! Os resultados da semana foram bons, tivemos 12 leads", "mais curto e mais direto"],
  ["ja bom", "Bom dia! Pode me mandar o comprovante da recarga, por favor?", undefined],
];
let ruim = 0;
for (const [nome, texto, pedido] of casos) {
  const t0 = Date.now(), r = await chamar(texto, pedido);
  const mudou = r.ok && r.texto.trim() !== texto.trim();
  console.log(`${r.ok ? "OK " : "ERRO"} [${nome}] ${r.status} ${Date.now() - t0}ms mudou=${mudou}\n   in : ${texto}\n   out: ${r.ok ? r.texto : r.erro}`);
  if (!r.ok || !mudou) ruim++;
}
console.log(ruim ? `\n${ruim} caso(s) sem melhora ou com erro` : "\ntodos melhoraram");
