// Confere na aba Relatórios > Envio: cada cartão mostra o modo de mensagens do cliente e o diálogo do relatório
// tem "Mensagens do envio" (Da agência / Própria / Só o relatório) com prévia e editor. Só leitura: não salva nem envia.
// Uso: SITE=http://127.0.0.1:5199 node --import ./sessao-teste.mjs testar-envio-sequencia-cliente.mjs   (MOBILE=1 para celular)
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const MOBILE = !!process.env.MOBILE;
const nav = await chromium.launch({ executablePath: CHROME });
const p = await (await nav.newContext({ viewport: MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } })).newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const print = (n) => p.screenshot({ path: `prints/envio-seq-${MOBILE ? "cel" : "desk"}-${n}.png` });

await abrirEstavel(p, SITE + "/relatorios", 9000);
await p.getByRole("button", { name: "Envio", exact: true }).first().click();
await p.waitForTimeout(2500);
const cartoes = p.locator("[role=button]", { hasText: "gerado" });
const n = await cartoes.count();
console.log("cartões:", n);
if (!n) { console.log("sem relatórios gerados nas últimas 24 h: nada a conferir"); await nav.close(); process.exit(0); }
ok(/mensagens da agência|mensagens próprias|só o relatório/.test(await cartoes.first().innerText()), "cartão mostra o modo de mensagens");
await print("1-cartoes");

await cartoes.first().click();
const dlg = p.getByRole("dialog");
await dlg.waitFor();
ok(await dlg.getByText("Mensagens do envio").isVisible(), "diálogo tem Mensagens do envio");
await p.waitForTimeout(1500);
await print("2-dialogo");
for (const m of ["Da agência", "Própria", "Só o relatório"]) {
  await dlg.getByRole("button", { name: m, exact: true }).click();
  await p.waitForTimeout(500);
  await print(`3-${m.replace(/\W+/g, "")}`);
}
ok(await dlg.getByRole("button", { name: "Adicionar texto" }).count() === 0, "Só o relatório: sem editor");
await dlg.getByRole("button", { name: "Própria", exact: true }).click();
ok(await dlg.getByRole("button", { name: "Adicionar texto" }).isVisible(), "Própria: editor aparece");
const cabe = await p.evaluate(() => { const d = document.querySelector("[role=dialog]").getBoundingClientRect(); return d.right <= innerWidth + 1 && d.left >= -1; });
ok(cabe, "diálogo cabe na largura da tela");
// rolando o diálogo até o fim, Salvar e Enviar ficam dentro da tela (não cortados)
await dlg.evaluate((d) => { d.scrollTop = d.scrollHeight; });
await p.waitForTimeout(400);
await print("4-fim");
for (const b of ["Salvar para este cliente", "Enviar por WhatsApp"]) {
  const r = await dlg.getByRole("button", { name: b }).boundingBox();
  const d = await dlg.boundingBox();
  ok(r && d && r.y >= d.y && r.y + r.height <= d.y + d.height + 1 && r.y + r.height <= (MOBILE ? 844 : 900), `"${b}" inteiro na tela`);
}
await p.keyboard.press("Escape");
await p.waitForTimeout(800);
ok((await p.getByRole("dialog").count()) === 0, "diálogo fechou sem salvar");
ok(!erros.length, "sem erro de página " + erros.join(" | "));
await nav.close();
process.exit(falhou ? 1 : 0);
