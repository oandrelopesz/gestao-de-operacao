// Conferência visual das alças de arrastar do menu no Admin. Só leitura (não arrasta, para não gravar).
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/admin-menu";
mkdirSync(SAIDA, { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
for (const [nome, tela] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const p = await nav.newPage({ viewport: tela });
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  await abrirEstavel(p, SITE + "/admin");
  const alcas = p.getByRole("button", { name: "Arrastar para mudar a posição" });
  await alcas.first().waitFor({ timeout: 30_000 });
  ok(await alcas.count() >= 20, `${nome}: ${await alcas.count()} alças`);
  const setasNoMenu = await alcas.first().locator("xpath=ancestor::div[contains(@class,'rounded')][1]").getByTitle("Subir").count();
  ok(setasNoMenu === 0, `${nome}: setas antigas removidas do menu (${setasNoMenu})`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  await alcas.first().scrollIntoViewIfNeeded();
  await p.screenshot({ path: `${SAIDA}/${nome}.png` });
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
