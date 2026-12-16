// Segunda rodada de teste de tela da aba /entregas: copiar, baixar passo, zip, prolongar, apagar passo, busca, editar texto, soltar arquivo.
// Uso: node --import ./sessao-teste.mjs testar-entregas2.mjs   (MOBILE=1 para celular). Nunca envia nada ao cliente.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const MOBILE = !!process.env.MOBILE;
const TITULO = `[TESTE] E2E ${Date.now()}`;
mkdirSync("prints", { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
const ctx = await nav.newContext({ viewport: MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: SITE }).catch(() => {});
const p = await ctx.newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const print = (n) => p.screenshot({ path: `prints/entregas2-${MOBILE ? "cel" : "desk"}-${n}.png` });
const areas = () => p.locator('textarea[aria-label="Texto do passo"]');
const textos = () => areas().evaluateAll((l) => l.map((t) => t.value));

async function apagarTestes() {
  const n = await p.evaluate(() => {
    let c = 0;
    document.querySelectorAll('input[placeholder="Título da entrega"]').forEach((i) => {
      if (!i.value.startsWith("[TESTE] E2E")) return;
      i.closest("[class*='space-y-3']")?.setAttribute("data-apagar-teste", "1"); c++;
    });
    return c;
  });
  for (let i = 0; i < n; i++) {
    const cartao = p.locator("[data-apagar-teste]").first();
    await cartao.getByRole("button", { name: "Apagar entrega" }).click();
    await cartao.getByRole("button", { name: "Apagar de vez" }).click();
    await p.waitForTimeout(1500);
    await p.evaluate(() => document.querySelector("[data-apagar-teste]")?.removeAttribute("data-apagar-teste"));
  }
  return n;
}

try {
  await abrirEstavel(p, SITE + "/entregas", 9000);
  await p.getByRole("button", { name: "Nova entrega" }).waitFor({ timeout: 45_000 });
  await apagarTestes();

  await p.getByRole("button", { name: "Nova entrega" }).click();
  const titulo = p.getByPlaceholder("Título da entrega").first();
  await titulo.waitFor();
  await titulo.fill(TITULO); await titulo.press("Tab");
  await p.waitForTimeout(1500);

  // sem cliente: não pode haver botão de enviar
  ok((await p.getByRole("button", { name: "Agendar", exact: true }).count()) === 0 && (await p.getByRole("button", { name: /Enviar agora/ }).count()) === 0, "sem cliente não mostra Enviar/Agendar");

  for (const t of ["Primeiro", "Segundo", "Terceiro"]) {
    await p.getByRole("button", { name: "Texto ou link" }).click();
    await p.getByPlaceholder("Escreva o texto ou cole um link").fill(t);
    await p.getByRole("button", { name: "Adicionar", exact: true }).click();
    await p.waitForTimeout(1800);
  }
  ok((await textos()).join("|") === "Primeiro|Segundo|Terceiro", "três passos em ordem");

  // texto vazio não pode virar passo
  await p.getByRole("button", { name: "Texto ou link" }).click();
  ok(await p.getByRole("button", { name: "Adicionar", exact: true }).isDisabled(), "Adicionar desabilitado com texto vazio");
  await p.getByRole("button", { name: "Texto ou link" }).click();

  // soltar arquivo (drop) na área
  await p.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(2048)], "solto.bin", { type: "application/octet-stream" }));
    const alvo = document.querySelector('textarea[aria-label="Texto do passo"]').closest("[class*='border-dashed'], div");
    let el = alvo; while (el && !el.hasAttribute("ondrop") && !/Cole com/.test(el.textContent || "")) el = el.parentElement;
    (el || alvo).dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  const t0 = Date.now();
  await p.getByRole("button", { name: "Baixar", exact: true }).nth(3).waitFor({ timeout: 60_000 }).catch(() => {});
  console.log("upload de 2 KB levou " + Math.round((Date.now() - t0) / 1000) + " s");
  ok((await p.getByText("solto.bin").count()) > 0, "arquivo solto virou passo");
  ok((await p.getByText(/\b2 KB\b/).count()) > 0, "tamanho mostrado em KB");
  await print("1-cheio");

  // copiar
  await p.getByRole("button", { name: "Copiar" }).first().click();
  await p.waitForTimeout(500);
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => "?");
  ok(clip === "Primeiro", "Copiar põe o texto na área de transferência (" + clip + ")");

  // baixar passo de arquivo
  const [d1] = await Promise.all([p.waitForEvent("download", { timeout: 30_000 }).catch(() => null), p.getByRole("button", { name: "Baixar", exact: true }).nth(3).click()]);
  ok(!!d1 && d1.suggestedFilename() === "solto.bin", "Baixar passo entrega o arquivo (" + (d1 && d1.suggestedFilename()) + ")");

  // zip
  const [d2] = await Promise.all([p.waitForEvent("download", { timeout: 60_000 }).catch(() => null), p.getByRole("button", { name: "Baixar tudo (.zip)" }).click()]);
  ok(!!d2 && /\.zip$/i.test(d2.suggestedFilename()), "Baixar tudo gera .zip (" + (d2 && d2.suggestedFilename()) + ")");

  // editar texto e persistir
  await areas().nth(1).fill("Segundo editado"); await areas().nth(1).blur();
  await p.waitForTimeout(1500);

  // prolongar
  await p.getByRole("button", { name: /vence em/ }).click();
  await p.getByRole("combobox").last().click();
  await p.getByRole("option", { name: /^5 dias/ }).click();
  await p.getByRole("button", { name: "Aplicar" }).click();
  await p.waitForTimeout(1800);
  await p.getByRole("button", { name: /vence em 5 dias/ }).waitFor({ timeout: 8000 }).catch(() => {});
  const venc = await p.getByRole("button", { name: /vence em/ }).allInnerTexts();
  ok((await p.getByRole("button", { name: /vence em 5 dias/ }).count()) > 0, "prolongar para 5 dias refletiu no botão (" + venc.join(";") + ")");

  // apagar um passo
  const antes = (await textos()).length;
  await p.getByRole("button", { name: "Apagar passo" }).first().click();
  await p.waitForTimeout(2000);
  ok((await textos()).length === antes - 1, "Apagar passo remove só um");

  // recarregar: edição e prolongar persistem
  await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForTimeout(6000);
  if ((await areas().count()) === 0) await p.getByRole("button", { name: "Abrir" }).first().click().catch(() => {});
  await p.waitForTimeout(1500);
  const t = await textos();
  ok(t.includes("Segundo editado"), "texto editado persistiu (" + t.join("|") + ")");
  ok((await p.getByRole("button", { name: /vence em 5 dias/ }).count()) > 0, "validade de 5 dias persistiu");

  // busca
  const busca = p.getByPlaceholder("Buscar entrega ou cliente");
  await busca.fill("zzzinexistentezzz"); await p.waitForTimeout(800);
  ok((await p.getByPlaceholder("Título da entrega").count()) === 0, "busca sem resultado esconde a entrega");
  await busca.fill(TITULO.slice(8, 14)); await p.waitForTimeout(800);
  ok((await p.getByPlaceholder("Título da entrega").count()) > 0, "busca por parte do título acha a entrega");
  await busca.fill("");
  await print("2-final");

  if (MOBILE) {
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(w[0] <= w[1], `celular sem rolagem lateral (${w[0]} <= ${w[1]})`);
  }
} catch (e) {
  ok(false, "exceção: " + e.message);
  await print("erro").catch(() => {});
} finally {
  try { const n = await apagarTestes(); console.log(`limpeza: ${n} entrega(s) apagada(s)`); } catch (e) { console.log("limpeza falhou:", e.message); }
  ok(erros.length === 0, "sem erro de página " + erros.join(" | "));
  await nav.close();
  process.exit(falhou ? 1 : 0);
}
