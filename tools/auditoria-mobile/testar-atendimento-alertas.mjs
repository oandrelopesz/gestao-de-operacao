// Conferência visual da subaba Alertas (resposta sugerida). Só leitura.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/atendimento-alertas";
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
  await p.getByRole("button", { name: /^Alertas/ }).click();
  await p.getByText("[TESTE] Visual").first().waitFor({ timeout: 15_000 });
  await p.waitForTimeout(1000);
  ok(await p.locator("textarea").count() > 0, `${nome}: campo da resposta sugerida`);
  ok(await p.getByText("Tudo certo, já te respondo", { exact: false }).count() + await p.locator("textarea").evaluateAll((l) => l.filter((t) => t.value.includes("já te respondo")).length) > 0, `${nome}: texto sugerido preenchido`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  await p.screenshot({ path: `${SAIDA}/${nome}.png`, fullPage: true });
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
