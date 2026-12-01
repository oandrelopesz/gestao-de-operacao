// Conferência visual da subaba Clientes do Atendimento (desktop e celular). Só leitura: não liga, não oculta, não arquiva.
// Uso: SITE=http://127.0.0.1:5199 npm run teste -- testar-atendimento-clientes.mjs [pasta-das-capturas]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/atendimento-clientes";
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
  await p.getByRole("button", { name: /^Clientes/ }).click();
  await p.getByText("Sem destino ·").waitFor({ timeout: 15_000 });
  await p.waitForTimeout(1500);
  ok(await p.getByRole("button", { name: /^Ligar grupo ou contato|^Trocar/ }).count() > 0, `${nome}: botões de ligar grupo`);
  ok(await p.getByLabel("Ocultar").count() > 0, `${nome}: botão ocultar`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  await p.screenshot({ path: `${SAIDA}/${nome}-lista.png`, fullPage: true });
  await p.getByRole("button", { name: /^Ligar grupo ou contato|^Trocar/ }).first().click();
  await p.getByPlaceholder("Ou um contato: (61) 99999-9999").waitFor({ timeout: 5000 });
  await p.screenshot({ path: `${SAIDA}/${nome}-escolher.png` });
  await p.getByRole("button", { name: /Ocultos ·/ }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${SAIDA}/${nome}-ocultos.png` });
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
