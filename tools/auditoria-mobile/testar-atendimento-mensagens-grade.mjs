// Conferência visual da grade da subaba Mensagens. Só leitura.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/atendimento-mensagens";
mkdirSync(SAIDA, { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
for (const [nome, tela] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const p = await nav.newPage({ viewport: tela });
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  await abrirEstavel(p, SITE + "/atendimento");
  await p.getByRole("heading", { name: "Atendimento" }).waitFor({ timeout: 30_000 });
  await p.getByRole("button", { name: /^Mensagens/ }).click();
  await p.locator("textarea").first().waitFor({ timeout: 15_000 });
  await p.waitForTimeout(1000);
  ok(await p.getByRole("button", { name: /^Ocultos/ }).count() === 1 && await p.getByRole("button", { name: "Ocultar" }).count() > 0, `${nome}: chip Ocultos e botão Ocultar`);
  const colunas = await p.evaluate(() => { const g = document.querySelector("div.grid.grid-cols-1"); return g ? getComputedStyle(g).gridTemplateColumns.split(" ").length : 0; });
  ok(colunas === (nome === "desktop" ? 4 : 1), `${nome}: ${colunas} coluna(s)`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  await p.screenshot({ path: `${SAIDA}/${nome}.png` });
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
