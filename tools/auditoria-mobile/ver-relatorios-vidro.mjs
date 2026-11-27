// Prints do /relatorios em cada aparência e tema. Uso: SITE=http://127.0.0.1:5199 node --import ./sessao-teste.mjs ver-relatorios-vidro.mjs
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const SITE = process.env.SITE || "http://127.0.0.1:5199";
const APAR = (process.env.APAR || "painel").split(",");
const nav = await chromium.launch({ executablePath: CHROME });
for (const ap of APAR) for (const tema of ["light", "dark"]) for (const [nome, tela] of [["desk", { width: 1440, height: 900 }], ["cel", { width: 390, height: 844 }]]) {
  const ctx = await nav.newContext({ viewport: tela });
  await ctx.addInitScript(`localStorage.setItem("aparencia","${ap}");localStorage.setItem("theme","${tema}");localStorage.setItem("tema","${tema}")`);
  const p = await ctx.newPage();
  await abrirEstavel(p, SITE + "/relatorios", 9000);
  await p.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), tema);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${process.env.TEMP}/rel-${ap}-${tema}-${nome}.png` });
  // abre o 1º cliente
  const linha = p.locator("[data-pagina] tbody tr, [data-pagina] [role=row]").nth(1);
  if (await linha.count()) { await linha.click().catch(() => {}); await p.waitForTimeout(2500); await p.screenshot({ path: `${process.env.TEMP}/rel-${ap}-${tema}-${nome}-detalhe.png` }); }
  await ctx.close();
}
await nav.close();
