// Conferência visual da previsão do mês seguinte no Financeiro. Só leitura.
// Uso: SITE=http://localhost:5188 npm run teste -- testar-financeiro-previsao.mjs [pasta]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/financeiro-previsao";
mkdirSync(SAIDA, { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };

for (const [nome, tela] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const p = await nav.newPage({ viewport: tela });
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  await abrirEstavel(p, SITE + "/financeiro");
  await p.getByLabel("Próximo mês").waitFor({ timeout: 30_000 });
  await p.waitForTimeout(1500);
  const prox = p.getByLabel("Próximo mês");
  ok(await prox.isEnabled(), `${nome}: botão próximo mês ativo no mês atual`);
  await prox.click();
  await p.waitForTimeout(1200);
  const rotulo = await p.locator("[aria-live=polite]").first().innerText();
  console.log(nome, "mês:", rotulo);
  ok(await prox.isDisabled(), `${nome}: trava no mês seguinte (só 1 de previsão)`);
  ok(await p.getByText("Atrasado").count() > 0, `${nome}: cards presentes`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  await p.screenshot({ path: `${SAIDA}/${nome}-proximo.png`, fullPage: true });
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
