// Teste de tela da aba /prompts (Prompts para edição): regra do churn, criar, copiar, buscar, editar e apagar.
// Uso: node --import ./sessao-teste.mjs testar-prompts.mjs   (SITE=... para outro endereço; MOBILE=1 para celular)
// A regra do churn usa resposta simulada do banco (nenhum cliente real muda de status). O resto grava de verdade
// um prompt "[TESTE]" e o apaga no fim, inclusive se o teste cair no meio.
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const MOBILE = !!process.env.MOBILE;
const TITULO = `[TESTE] Prompt ${Date.now()}`;
const TEXTO = "Você é editor de vídeo.\n\n  - Fonte: Inter, com \"aspas\" e acentuação\n  - Motion: zoom leve\n\nLimite: 30 s  ";
mkdirSync("prints", { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
const ctx = await nav.newContext({ viewport: MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: SITE });
const p = await ctx.newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const print = (n) => p.screenshot({ path: `prints/prompts-${MOBILE ? "cel" : "desk"}-${n}.png` });
const tem = (t) => p.getByText(t, { exact: true }).first().isVisible();
const REST = /\/rest\/v1\/prompts_edicao/;

// dia em Brasília, como o sistema (AAAA-MM-DD)
const dia = (delta) => new Date(Date.now() + delta * 864e5).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const cli = (extra) => ({ nome: "Cliente simulado", agencia: "x", arquivado: false, status_operacional: "ativo", churn_efeito_imediato: false, contrato_ate: null, ...extra });
const CASOS = [
  ["Ativo", true, cli({})],
  ["Pausado", true, cli({ status_operacional: "pausado" })],
  ["Churn programado", true, cli({ status_operacional: "churn", contrato_ate: dia(10) })],
  ["Churn no ultimo dia", true, cli({ status_operacional: "churn", contrato_ate: dia(0) })],
  ["Churn vencido ontem", false, cli({ status_operacional: "churn", contrato_ate: dia(-1) })],
  ["Churn imediato", false, cli({ status_operacional: "churn", churn_efeito_imediato: true, contrato_ate: dia(10) })],
  ["Churn sem data", false, cli({ status_operacional: "churn" })],
  ["Arquivado", false, cli({ arquivado: true })],
];

try {
  // 1) churn, com resposta simulada
  await p.route(REST, (r) => r.fulfill({ json: CASOS.map(([titulo, , clientes], i) => ({ id: `s${i}`, cliente_id: `c${i}`, titulo, conteudo: "texto", criado_em: new Date().toISOString(), clientes })) }));
  await abrirEstavel(p, SITE + "/prompts", 5000);
  await p.getByRole("heading", { name: "Prompts para edição" }).waitFor({ timeout: 30_000 });
  await p.getByText("Ativo", { exact: true }).first().waitFor({ timeout: 15_000 });
  for (const [titulo, aparece] of CASOS) ok((await tem(titulo)) === aparece, `${titulo}: ${aparece ? "aparece" : "some"}`);
  await print("1-churn-simulado");
  await p.unroute(REST);

  // 2) criar de verdade
  await abrirEstavel(p, SITE + "/prompts", 4000);
  await p.getByRole("button", { name: "Novo prompt" }).click();
  const janela = p.getByRole("dialog");
  await janela.getByLabel("Título").fill(TITULO);
  await janela.getByLabel("Prompt", { exact: true }).fill(TEXTO);
  await janela.getByRole("button", { name: "Salvar" }).click();
  await p.waitForTimeout(500);
  ok(await janela.isVisible(), "sem cliente não salva e a janela continua aberta");
  await janela.getByRole("combobox").click();
  await p.getByRole("option").first().click();
  await p.keyboard.press("Escape");
  await p.waitForTimeout(400);
  ok(await janela.isVisible() && (await janela.getByLabel("Prompt", { exact: true }).inputValue()) === TEXTO, "Esc com texto escrito não fecha a janela");
  await print("2-janela");
  await janela.getByRole("button", { name: "Salvar" }).click();
  await janela.waitFor({ state: "hidden", timeout: 15_000 });
  const cartao = p.locator("[data-prompt]").filter({ hasText: TITULO });
  await cartao.waitFor({ timeout: 15_000 });
  ok(true, "prompt criado aparece na lista");

  // 3) copiar com um clique, texto idêntico
  await cartao.getByRole("button", { name: "Copiar" }).click();
  await cartao.getByText("Copiado").waitFor({ timeout: 5000 });
  const copiado = (await p.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
  ok(copiado === TEXTO, "copiou o texto inteiro, com quebras de linha e espaços");
  await print("3-lista");

  // 4) busca
  const busca = p.getByPlaceholder("Buscar por título, cliente ou texto...");
  await busca.fill(TITULO);
  await p.waitForTimeout(400);
  ok(await cartao.isVisible(), "busca pelo título acha o prompt");
  await busca.fill("");

  // 5) editar
  await cartao.getByRole("button", { name: "Editar" }).click();
  ok((await janela.getByLabel("Prompt", { exact: true }).inputValue()) === TEXTO, "editar abre com o texto salvo, sem alteração");
  await janela.getByLabel("Título").fill(TITULO + " v2");
  await janela.getByRole("button", { name: "Salvar" }).click();
  await janela.waitFor({ state: "hidden", timeout: 15_000 });
  await p.getByText(TITULO + " v2").first().waitFor({ timeout: 10_000 });
  ok(true, "edição salva");

  // 6) largura e menu
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "sem rolagem lateral");
  if (!MOBILE) {
    const ordem = await p.locator('a[href="/central"], a[href="/prompts"]').evaluateAll((l) => l.map((a) => a.getAttribute("href")));
    ok(ordem.join() === "/central,/prompts", "menu: Prompts logo abaixo da Central (" + ordem.join() + ")");
  }

  // 7) apagar
  await cartao.getByRole("button", { name: "Apagar" }).click();
  await p.getByRole("alertdialog").getByRole("button", { name: "Apagar" }).click();
  await cartao.waitFor({ state: "detached", timeout: 10_000 });
  ok(true, "prompt apagado");
  ok(erros.length === 0, "sem erro de página " + erros.join(" | "));
} catch (e) {
  falhou = true;
  console.log("FALHA", e.message.split("\n").slice(0, 3).join(" "));
  await print("erro");
} finally {
  // sobra de teste interrompido: apaga só o prompt criado aqui
  const env = Object.fromEntries(readFileSync(new URL("../../.env", import.meta.url), "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
  const chave = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const r = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/prompts_edicao?titulo=like.${encodeURIComponent(TITULO)}*`, { method: "DELETE", headers: { apikey: chave, Authorization: "Bearer " + chave, Prefer: "return=representation" } });
  console.log("limpeza:", r.status, (await r.json()).length, "sobra(s)");
  await nav.close();
}
process.exit(falhou ? 1 : 0);
