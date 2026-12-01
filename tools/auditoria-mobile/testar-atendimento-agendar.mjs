// Conferência da subaba Mensagens: agendar (um cliente, mesma mensagem em massa, rascunhos em massa).
// O envio é INTERCEPTADO (nada sai de verdade): confere o que a tela mandaria para a função.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/atendimento-agendar";
mkdirSync(SAIDA, { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };

for (const [nome, tela] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const p = await nav.newPage({ viewport: tela });
  const erros = [], envios = [];
  p.on("pageerror", (e) => erros.push(e.message));
  await p.route("**/functions/v1/atendimento*", async (r) => {
    let corpo = {};
    try { corpo = JSON.parse(r.request().postData() || "{}"); } catch { /* não é JSON */ }
    if (corpo.acao !== "avulsa") return r.continue();
    envios.push(corpo);
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, agendadas: corpo.clientes.length, sem_destino: [] }) });
  });
  await abrirEstavel(p, SITE + "/atendimento");
  await p.getByRole("heading", { name: "Atendimento" }).waitFor({ timeout: 30_000 });
  await p.getByRole("button", { name: /^Mensagens/ }).click();
  await p.locator("textarea:not([disabled])").first().waitFor({ timeout: 15_000 });
  await p.waitForTimeout(1000);
  const caixas = p.locator("textarea:not([disabled])");
  ok(await caixas.count() >= 2, `${nome}: pelo menos 2 clientes com destino`);

  // 1) cartão: Agendar
  await caixas.nth(0).fill("Teste agendar um");
  const cartao = p.locator("div.rounded-lg.border.bg-card:has(textarea:not([disabled]))").first();
  await cartao.getByRole("button", { name: "Agendar" }).click();
  const dlg = p.getByRole("dialog");
  await dlg.waitFor();
  const valor = await dlg.getByLabel("Data e hora do envio").inputValue();
  ok(/T09:00$/.test(valor), `${nome}: Agendar do cartão abre já com amanhã 9h (${valor})`);
  await dlg.getByRole("button", { name: "Amanhã 14h" }).click();
  ok((await dlg.getByLabel("Data e hora do envio").inputValue()).endsWith("T14:00"), `${nome}: atalho Amanhã 14h preenche`);
  await dlg.getByLabel("Texto da mensagem").fill("Texto unico do teste");
  await p.screenshot({ path: `${SAIDA}/${nome}-dialogo.png` });
  await dlg.getByRole("button", { name: "Agendar", exact: true }).click();
  await p.waitForTimeout(800);
  ok(envios.length === 1 && envios[0].clientes.length === 1 && envios[0].texto === "Texto unico do teste" && !!envios[0].quando, `${nome}: cartão mandou 1 agendamento com horário`);
  const q = envios[0] && new Date(envios[0].quando);
  ok(!!q && q.getHours() === 14 && q.getTime() > Date.now(), `${nome}: horário gravado é 14h futuro`);

  // 2) sem horário, Agendar fica desabilitado
  await caixas.nth(0).fill("Outro rascunho");
  await cartao.getByRole("button", { name: "Enviar" }).click();
  await p.getByRole("dialog").waitFor();
  ok(await p.getByRole("dialog").getByRole("button", { name: "Agendar", exact: true }).isDisabled(), `${nome}: sem horário o Agendar fica desabilitado`);
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").waitFor({ state: "hidden" });

  // 3) massa com rascunhos individuais
  envios.length = 0;
  await caixas.nth(0).fill("Rascunho A");
  await caixas.nth(1).fill("Rascunho B");
  const caixasSel = p.locator(`button[role="checkbox"]:not([disabled])`);
  await caixasSel.nth(0).click(); await caixasSel.nth(1).click();
  await p.getByRole("button", { name: /Agendar rascunhos \(2\)/ }).click();
  const d2 = p.getByRole("dialog");
  await d2.waitFor();
  ok(await d2.getByText("Rascunho A").count() === 1 && await d2.getByText("Rascunho B").count() === 1, `${nome}: diálogo lista os 2 rascunhos`);
  await p.screenshot({ path: `${SAIDA}/${nome}-rascunhos.png` });
  await d2.getByRole("button", { name: "Agendar", exact: true }).click();
  await p.waitForTimeout(1200);
  const textos = envios.map((e) => e.texto).sort();
  ok(envios.length === 2 && textos[0] === "Rascunho A" && textos[1] === "Rascunho B" && envios.every((e) => e.quando), `${nome}: 2 agendamentos, cada um com o próprio texto`);

  // 4) massa com a mesma mensagem
  envios.length = 0;
  await p.getByRole("button", { name: /Selecionar todos/ }).first().click();
  await p.getByRole("button", { name: "Agendar mesma mensagem" }).click();
  const d3 = p.getByRole("dialog");
  await d3.waitFor();
  await d3.getByLabel("Texto da mensagem").fill("Mesma para todos");
  await d3.getByRole("button", { name: "Amanhã 8h" }).click();
  await d3.getByRole("button", { name: "Agendar", exact: true }).click();
  await p.waitForTimeout(800);
  ok(envios.length === 1 && envios[0].clientes.length > 2 && envios[0].texto === "Mesma para todos" && !!envios[0].quando, `${nome}: massa agendou ${envios[0]?.clientes.length} clientes de uma vez`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
