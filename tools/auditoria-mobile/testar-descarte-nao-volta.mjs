// Reproduz a corrida do descarte em produção: uma recarga "velha" (respondida antes do descarte e entregue depois)
// não pode trazer a sugestão descartada de volta. Cria uma sugestão [TESTE], descarta pela tela e apaga no fim.
// Uso: npm run teste -- testar-descarte-nao-volta.mjs
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const env = Object.fromEntries(readFileSync("../../.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const H = { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + env.VITE_SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json", Prefer: "return=representation" };
const api = (path, init) => fetch(env.VITE_SUPABASE_URL + "/rest/v1/" + path, { headers: H, ...init }).then((r) => r.json());
const NOME = "[TESTE] descarte corrida";
const [s] = await api("atendimento_sugestoes", { method: "POST", body: JSON.stringify({ rodada: "teste", cliente: NOME, agencia: "pessoal", etiqueta: "pessoal", chat_nome: NOME, chat_tipo: "grupo", texto: "teste", texto_original: "teste", motivo: "teste da corrida do descarte", estado: "pendente" }) });
if (!s?.id) throw new Error("não criou: " + JSON.stringify(s));
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
try {
  const p = await (await nav.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await abrirEstavel(p, "https://gestao.andrelopes.digital/atendimento", 5000);
  const card = () => p.locator("div", { hasText: NOME }).filter({ has: p.getByRole("button", { name: /Descartar/ }) }).last();
  if (!(await card().count())) throw new Error("sugestão de teste não apareceu");
  // segura a PRÓXIMA leitura da lista: o servidor responde já (foto com a sugestão pendente), a tela só recebe 4 s depois
  let segurou = false;
  await p.route(/atendimento_sugestoes\?select/, async (rota) => {
    if (segurou || rota.request().method() !== "GET") return rota.continue();
    segurou = true; const r = await rota.fetch(); await new Promise((ok) => setTimeout(ok, 4000)); await rota.fulfill({ response: r });
  });
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); // recarga "velha"
  await p.waitForTimeout(800);
  await card().getByRole("button", { name: /Descartar/ }).click();
  await p.waitForTimeout(6000); // a recarga velha já chegou
  const volta = await p.locator("text=" + NOME).count();
  console.log(volta ? "FALHA: a descartada voltou para a tela" : "OK: a descartada não voltou");
  falhou = !!volta;
} finally {
  await nav.close();
  const [fim] = await api(`atendimento_sugestoes?id=eq.${s.id}&select=estado`);
  console.log("estado no banco:", fim?.estado);
  await fetch(env.VITE_SUPABASE_URL + `/rest/v1/atendimento_sugestoes?id=eq.${s.id}`, { method: "DELETE", headers: H });
}
process.exit(falhou ? 1 : 0);
