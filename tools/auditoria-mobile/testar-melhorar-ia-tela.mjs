// Clica "Melhorar com IA" nas 3 subabas do Atendimento em produção e confere o aviso na tela.
// Uso: npm run teste -- testar-melhorar-ia-tela.mjs   (Sugestões usa Desfazer no fim; Alertas regrava a sugestão do alerta)
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const nav = await chromium.launch({ executablePath: CHROME });
const AVISO = /Texto melhorado|não achou o que mudar/;
const limpar = (p) => p.evaluate(() => document.querySelectorAll("[data-sonner-toast]").forEach((e) => e.remove()));
const aguardarAviso = async (p, nome) => {
  try { const t = await p.locator("[data-sonner-toast]").filter({ hasText: AVISO }).first().innerText({ timeout: 25_000 }); console.log(`OK   ${nome}: "${t.replace(/\s+/g, " ")}"`); return true; }
  catch { const e = await p.locator("[data-sonner-toast]").allInnerTexts(); console.log(`FALHA ${nome}: sem aviso de sucesso. Avisos na tela: ${JSON.stringify(e)}`); return false; }
};
let falhas = 0;
try {
  const p = await (await nav.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await abrirEstavel(p, "https://gestao.andrelopes.digital/atendimento", 5000);
  const aba = (n) => p.locator("button", { hasText: new RegExp("^" + n) }).first();

  // Sugestões
  await aba("Sugestões").click(); await p.waitForTimeout(1500);
  const sug = p.getByRole("button", { name: /Melhorar com IA/ }).first();
  if (await sug.count()) {
    await limpar(p); await sug.click(); await p.waitForTimeout(500);
    await p.getByRole("button", { name: /^Melhorar$/ }).first().click();
    if (!(await aguardarAviso(p, "Sugestões"))) falhas++;
    const desf = p.getByRole("button", { name: /Desfazer/ }).first(); if (await desf.count()) { await desf.click(); await p.waitForTimeout(1200); }
  } else console.log("PULOU Sugestões: nenhuma pendente");

  // Alertas
  await aba("Alertas").click(); await p.waitForTimeout(1500);
  const al = p.getByRole("button", { name: /Melhorar com IA/ }).and(p.locator(":enabled")).first();
  if (await al.count()) { await limpar(p); await al.click(); if (!(await aguardarAviso(p, "Alertas"))) falhas++; } else console.log("PULOU Alertas: nenhum com texto");

  // Mensagens
  await aba("Mensagens").click(); await p.waitForTimeout(1500);
  await p.locator("button[role=checkbox]:not([disabled])").first().click();
  await p.getByRole("button", { name: /Escrever mensagem/ }).first().click();
  const d = p.locator("[role=dialog]");
  const ta = p.locator("textarea[aria-label=\"Texto da mensagem\"]");
  await ta.fill("oi tudo bem? to passando pra avisar q o saldo ta acabando, faz a recarga ate sexta pq senao as campanhas param");
  await limpar(p); await d.getByRole("button", { name: /Melhorar com IA/ }).click();
  if (!(await aguardarAviso(p, "Mensagens"))) falhas++;
  console.log("texto depois:", await ta.inputValue());
} finally { await nav.close(); }
console.log(falhas ? `\n${falhas} FALHA(S)` : "\ntudo certo");
process.exit(falhas ? 1 : 0);
