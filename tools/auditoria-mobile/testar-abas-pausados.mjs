// Confere as abas Ativos / Pausados / Em churn da Central de arquivos e do Saldo (só leitura, não grava nada).
// Uso: SITE=http://127.0.0.1:5199 node --import ./sessao-teste.mjs testar-abas-pausados.mjs
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok  " : "FALHA", m); if (!c) falhou = true; };
try {
  const p = await (await nav.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on("pageerror", (e) => { console.log("  pageerror:", e.message.slice(0, 200)); falhou = true; });

  await abrirEstavel(p, `${SITE}/central`, 3000);
  await p.getByRole("tab", { name: /^Ativos/ }).waitFor({ timeout: 30000 });
  await p.waitForTimeout(4000);
  const rot = async (re) => (await p.getByRole("tab", { name: re }).innerText()).replace(/\s+/g, " ");
  console.log("central:", await rot(/^Ativos/), "|", await rot(/Pausados/), "|", await rot(/Em churn/));
  await p.screenshot({ path: process.env.TEMP + "/central-ativos.png" });
  await p.getByRole("tab", { name: /Pausados/ }).click();
  await p.waitForURL(/aba=pausados/);
  await p.waitForTimeout(1500);
  ok(true, "central: aba Pausados abre e vai para a URL");
  const pasta = p.locator("button:has(svg.lucide-folder)").first();
  if (await pasta.count()) {
    const nome = (await pasta.locator("span.font-medium").innerText()).trim();
    await pasta.click();
    await p.waitForURL(/cliente=/);
    await p.getByText(nome, { exact: false }).first().waitFor({ timeout: 15000 });
    ok(await p.getByRole("button", { name: /Todas as pastas/ }).count() > 0, `central: pasta do pausado "${nome}" abre com o nome certo`);
    await p.getByRole("button", { name: /Todas as pastas/ }).click();
    await p.waitForURL((u) => u.search.includes("aba=pausados") && !u.search.includes("cliente="));
    ok(true, "central: voltar mantém a aba Pausados");
  } else console.log("  (sem pastas pausadas)");
  await p.getByRole("tab", { name: /Em churn/ }).click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: process.env.TEMP + "/central-churn.png" });

  for (const aba of ["pausados", "churn"]) {
    await abrirEstavel(p, `${SITE}/saldo?aba=${aba}`, 3000);
    await p.getByRole("tab", { name: /^Ativos/ }).waitFor({ timeout: 30000 });
    await p.waitForTimeout(2500);
    const cards = await p.locator("ul > li").count();
    console.log(`saldo ${aba}: ${cards} conta(s)`);
    ok(await p.getByText(/Monitor de Saldo de Mídia/).count() === 0, `saldo ${aba}: monitor de alertas não aparece`);
    await p.screenshot({ path: process.env.TEMP + `/saldo-${aba}.png` });
  }
  await abrirEstavel(p, `${SITE}/saldo`, 3000);
  ok(await p.getByText("Monitor de Saldo de Mídia").first().waitFor({ timeout: 30000 }).then(() => true), "saldo: aba Ativos segue com o monitor");
} finally {
  await nav.close();
}
process.exit(falhou ? 1 : 0);
