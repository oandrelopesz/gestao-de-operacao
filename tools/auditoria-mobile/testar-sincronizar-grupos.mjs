// Clica em "Sincronizar grupos" na aba Atendimento (produção) e confere que o cache de grupos foi regravado
// e que a tela avisou "Grupos sincronizados." Tira print no desktop e no celular.
// Uso: npm run teste -- testar-sincronizar-grupos.mjs
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const env = Object.fromEntries(readFileSync("../../.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = true;
try {
  const p = await (await nav.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await abrirEstavel(p, "https://gestao.andrelopes.digital/atendimento", 5000);
  const H = { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + env.VITE_SUPABASE_PUBLISHABLE_KEY };
  const ultima = async () => (await (await fetch(env.VITE_SUPABASE_URL + "/rest/v1/relatorios_envio_grupos?select=atualizado_em&order=atualizado_em.desc&limit=1", { headers: H })).json())[0]?.atualizado_em;
  const antes = await ultima();
  await p.screenshot({ path: "sinc-desktop.png" });
  await p.getByRole("button", { name: "Sincronizar grupos" }).click();
  await p.getByText("Sincronizando…").first().waitFor({ timeout: 5000 });
  await p.getByText("Grupos sincronizados.").waitFor({ timeout: 200_000 });
  const depois = await ultima();
  console.log("cache antes:", antes, "depois:", depois);
  falhou = !depois || depois === antes;
  console.log(falhou ? "FALHA: cache não foi regravado" : "OK: grupos sincronizados pela tela");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: "sinc-celular.png" });
} finally { await nav.close(); }
process.exit(falhou ? 1 : 0);
