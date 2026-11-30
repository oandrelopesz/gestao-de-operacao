// Conferência visual da aba Atendimento (desktop e celular). Só leitura: não envia, não agenda, não descarta.
// Uso: SITE=http://127.0.0.1:5199 npm run teste -- testar-atendimento.mjs [pasta-das-capturas]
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
  await p.waitForTimeout(2000);
  const larguraPagina = await p.evaluate(() => document.documentElement.scrollWidth);
  ok(larguraPagina <= tela.width, `${nome}: sem rolagem lateral (${larguraPagina} px)`);
  ok(await p.getByText("Effect ·").count() > 0, `${nome}: seção Effect`);
  ok(await p.getByText("Chat não encontrado").count() > 0, `${nome}: aviso de chat não encontrado`);
  await p.screenshot({ path: `${SAIDA}/${nome}-sugestoes.png`, fullPage: true });

  await p.getByRole("button", { name: "Selecionar", exact: true }).click();
  await p.getByRole("checkbox").first().click();
  await p.waitForTimeout(500);
  const barra = p.getByRole("button", { name: /Enviar selecionadas/ });
  ok(await barra.isVisible(), `${nome}: barra de seleção visível`);
  // a barra não pode ficar atrás do menu de baixo do celular
  const cobre = await barra.evaluate((b) => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !b.contains(e); });
  ok(!cobre, `${nome}: botão da barra clicável (nada por cima)`);
  await p.screenshot({ path: `${SAIDA}/${nome}-selecao.png` });
  await p.keyboard.press("Escape");

  await p.getByRole("button", { name: /^Alertas/ }).click();
  await p.waitForTimeout(800);
  ok(await p.getByText("Conseguem me mandar").count() > 0, `${nome}: alerta aparece`);
  await p.screenshot({ path: `${SAIDA}/${nome}-alertas.png`, fullPage: true });
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
