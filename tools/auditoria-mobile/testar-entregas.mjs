// Teste de tela da aba /entregas: criar entrega, texto, arquivo, colar, reordenar, largura no celular e (opcional) envio agendado.
// Uso: node --import ./sessao-teste.mjs testar-entregas.mjs   (SITE=... para outro endereço; MOBILE=1 para celular)
// ENVIO REAL: desligado por padrão. Só roda com ENVIO_REAL=1 E se existir o cliente "[TESTE] Entregas" (criado à mão na
// aba Atendimento > Clientes, ligado ao grupo/contato de teste do André, que é o único liberado em ENVIO_TESTE_JIDS).
// Nunca usa cliente real: se o cliente de teste não existir, o trecho de envio é pulado.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const MOBILE = !!process.env.MOBILE;
const ENVIO_REAL = process.env.ENVIO_REAL === "1";
const CLIENTE_TESTE = "[TESTE] Entregas";
const TITULO = `[TESTE] E2E ${Date.now()}`;
mkdirSync("prints", { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
const p = await (await nav.newContext({ viewport: MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } })).newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const print = (n) => p.screenshot({ path: `prints/entregas-${MOBILE ? "cel" : "desk"}-${n}.png` });
const textosDosPassos = () => p.locator('textarea[aria-label="Texto do passo"]').evaluateAll((l) => l.map((t) => t.value));

async function apagarTestes() {
  // marca o cartão de cada entrega de teste e apaga (Apagar entrega > Apagar de vez)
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
  await p.getByRole("button", { name: "Nova entrega" }).waitFor({ timeout: 30_000 });
  ok(erros.length === 0, "abriu /entregas sem erro de página " + erros.join(" | "));
  await print("1-lista");
  await apagarTestes(); // sobras de execução anterior

  // nova entrega + título
  await p.getByRole("button", { name: "Nova entrega" }).click();
  const titulo = p.getByPlaceholder("Título da entrega").first();
  await titulo.waitFor();
  await titulo.fill(TITULO);
  await titulo.press("Tab");
  await p.waitForTimeout(1500);
  ok((await titulo.inputValue()) === TITULO, "entrega criada com título");

  // texto
  const adicionarTexto = async (t) => {
    await p.getByRole("button", { name: "Texto ou link" }).click();
    await p.getByPlaceholder("Escreva o texto ou cole um link").fill(t);
    await p.getByRole("button", { name: "Adicionar", exact: true }).click();
    await p.waitForTimeout(2000);
  };
  await adicionarTexto("Passo texto A");
  await adicionarTexto("Passo texto B");
  ok((await textosDosPassos()).join("|") === "Passo texto A|Passo texto B", "dois passos de texto adicionados em ordem");

  // arquivo pequeno
  await p.locator('input[type=file]:not([webkitdirectory])').setInputFiles({ name: "teste-entregas.txt", mimeType: "text/plain", buffer: Buffer.from("arquivo de teste") });
  await p.getByRole("button", { name: "Baixar", exact: true }).nth(2).waitFor({ timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1500);
  ok(await p.getByRole("button", { name: "Baixar", exact: true }).count() >= 3, "arquivo subiu e virou passo");
  await print("2-passos");

  // colar texto (só desktop: no celular o aviso de colar fica oculto)
  if (!MOBILE) {
    const antes = (await textosDosPassos()).length;
    await p.evaluate(() => {
      const dt = new DataTransfer(); dt.setData("text/plain", "Texto colado pelo teste");
      window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await p.waitForTimeout(2500);
    ok((await textosDosPassos()).includes("Texto colado pelo teste") && (await textosDosPassos()).length === antes + 1, "colar texto criou passo");
  }

  // reordenar: arrasta a alça do 2º passo para cima do 1º; se não pegar, tenta o teclado do dnd-kit (Espaço, seta, Espaço)
  const alcas = p.getByRole("button", { name: "Arrastar para mudar a ordem" });
  const ordemAntes = (await textosDosPassos()).join("|");
  const b1 = await alcas.nth(0).boundingBox(), b2 = await alcas.nth(1).boundingBox();
  await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
  await p.mouse.down();
  await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2 - 12, { steps: 4 });
  await p.mouse.move(b1.x + b1.width / 2, b1.y - 4, { steps: 12 });
  await p.mouse.up();
  await p.waitForTimeout(2000);
  let reordenou = (await textosDosPassos()).join("|") !== ordemAntes;
  let via = "arrastar";
  if (!reordenou) { // ponytail: plano B pelo teclado, registrado na saída
    await alcas.nth(1).focus();
    await p.keyboard.press("Space"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("Space");
    await p.waitForTimeout(2000);
    reordenou = (await textosDosPassos()).join("|") !== ordemAntes; via = "teclado (arrastar com mouse não pegou)";
  }
  ok(reordenou, `reordenou dois passos via ${via}`);
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6000);
  if (await p.locator('textarea[aria-label="Texto do passo"]').count() === 0) await p.getByRole("button", { name: "Abrir" }).first().click().catch(() => {});
  await p.waitForTimeout(1500);
  ok(reordenou && (await textosDosPassos()).join("|") !== ordemAntes, "nova ordem persistiu após recarregar");
  await print("3-reordenado");

  if (MOBILE) {
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(w[0] <= w[1], `celular sem rolagem lateral (scrollWidth ${w[0]} <= ${w[1]})`);
  }

  // envio agendado: só com ENVIO_REAL=1 e cliente de teste existente
  if (!ENVIO_REAL) {
    console.log("pulado: envio agendado (ENVIO_REAL=1 para ligar; exige o cliente " + CLIENTE_TESTE + ")");
  } else {
    const cartao = p.locator("[class*='space-y-3']").filter({ has: p.getByPlaceholder("Título da entrega") }).first();
    await cartao.getByRole("combobox").click();
    await p.getByPlaceholder("Buscar cliente…").fill(CLIENTE_TESTE);
    await p.waitForTimeout(600);
    const op = p.getByRole("option", { name: CLIENTE_TESTE, exact: true });
    if (!(await op.count())) {
      console.log("pulado: cliente " + CLIENTE_TESTE + " não existe; nada foi enviado");
      await p.keyboard.press("Escape");
    } else {
      await op.click();
      await p.waitForTimeout(1500);
      const d = new Date(Date.now() + 2 * 60_000 + 15_000), z = (n) => String(n).padStart(2, "0");
      await p.getByLabel("Data e hora do envio (Brasília)").fill(`${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`);
      await p.getByRole("button", { name: "Agendar", exact: true }).click();
      await p.waitForTimeout(2500);
      ok(await p.getByText(/passos? agendados?/).first().isVisible(), "passos agendados");
      await print("4-agendado");
      // espera a entrega sair e sumir (o disparo roda por cron; folga de 6 min)
      let sumiu = false;
      for (let i = 0; i < 24 && !sumiu; i++) {
        await p.waitForTimeout(15_000);
        await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForTimeout(4000);
        sumiu = (await p.getByPlaceholder("Título da entrega").evaluateAll((l, t) => l.every((i) => i.value !== t), TITULO));
      }
      ok(sumiu, "entrega sumiu depois do envio");
      await print("5-depois-envio");
    }
  }
} catch (e) {
  ok(false, "exceção: " + e.message);
  await print("erro").catch(() => {});
} finally {
  try { const n = await apagarTestes(); console.log(`limpeza: ${n} entrega(s) de teste apagada(s)`); } catch (e) { console.log("limpeza falhou:", e.message); }
  ok(erros.length === 0, "sem erro de página no fim " + erros.join(" | "));
  await nav.close();
  process.exit(falhou ? 1 : 0);
}
