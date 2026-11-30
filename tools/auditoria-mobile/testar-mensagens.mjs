// Conferência visual da subaba Mensagens do Atendimento (desktop e celular). Não envia nem agenda nada.
// Uso: SITE=http://127.0.0.1:5199 npm run teste -- testar-mensagens.mjs [pasta-das-capturas]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/atendimento";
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
  await p.waitForTimeout(2000);
  ok(await p.getByRole("button", { name: "Grupos", exact: true }).count() > 0, `${nome}: filtro Grupos`);
  ok(await p.getByRole("button", { name: /^Mensagem$/ }).count() > 0, `${nome}: botão Mensagem por cliente`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  await p.screenshot({ path: `${SAIDA}/${nome}-mensagens.png`, fullPage: true });

  await p.getByRole("checkbox").first().click();
  const barra = p.getByRole("button", { name: /Escrever mensagem/ });
  ok(await barra.isVisible(), `${nome}: barra de seleção`);
  const cobre = await barra.evaluate((b) => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !b.contains(e); });
  ok(!cobre, `${nome}: botão da barra clicável`);
  await p.screenshot({ path: `${SAIDA}/${nome}-mensagens-selecao.png` });
  await barra.click();
  await p.getByLabel("Texto da mensagem").fill("Teste visual, não enviar.");
  ok(await p.getByRole("button", { name: /Melhorar com IA/ }).isEnabled(), `${nome}: Melhorar com IA habilitado`);
  ok(await p.getByRole("button", { name: "Enviar agora" }).isVisible(), `${nome}: botão Enviar agora`);
  await p.screenshot({ path: `${SAIDA}/${nome}-mensagens-dialogo.png` });
  await p.keyboard.press("Escape");
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
