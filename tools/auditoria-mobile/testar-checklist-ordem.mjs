// Checklist: prazo dd/mm sem ano, ordem por data, arrastar e soltar, concluído no topo, "Salvar como template". SEM envio no WhatsApp.
// Cria o cliente "(teste)" e o template "(teste)" e apaga os dois no fim.
// Uso (de tools/auditoria-mobile): SITE=http://127.0.0.1:5199 PRINTS=<pasta> npm run teste -- testar-checklist-ordem.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
import { conectar } from "../migracao/conexao.mjs";

const SITE = process.env.SITE || "http://127.0.0.1:5199";
const PRINTS = process.env.PRINTS || "prints/checklist-ordem";
const MOBILE = !!process.env.MOBILE;
mkdirSync(PRINTS, { recursive: true });
const NOME = "Teste Ordem (teste)", TEMPLATE = "Template ordem (teste)";
const db = await conectar();
const q = async (s, a) => (await db.query(s, a)).rows;
const limpar = async () => { await q("delete from clientes where nome=$1", [NOME]); await q("delete from checklist_templates where nome=$1", [TEMPLATE]); };
await limpar();
const [{ user_id }] = await q("select user_id from clientes limit 1");
const [{ id }] = await q("insert into clientes (user_id, nome, agencia, em_onboarding) values ($1,$2,'effect',true) returning id", [user_id, NOME]);

const nav = await chromium.launch({ executablePath: CHROME });
const ctx = await nav.newContext({ viewport: MOBILE ? { width: 390, height: 800 } : { width: 1366, height: 900 }, hasTouch: MOBILE });
const p = await ctx.newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
p.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource|WebSocket/.test(m.text())) erros.push("console: " + m.text().slice(0, 200)); });
let falhas = 0;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhas++; };
const dorme = (ms) => p.waitForTimeout(ms);
const tas = () => p.getByLabel("Passo", { exact: true });
const ordem = async () => { const r = []; for (let i = 0; i < await tas().count(); i++) r.push(await tas().nth(i).inputValue()); return r.join(","); };
const bloco = (i) => tas().nth(i).locator("xpath=ancestor::div[contains(@class,'border p-2')][1]");
const previa = () => p.locator("pre").innerText();
async function arrastar(de, para) {
  const alca = p.getByRole("button", { name: "Arrastar para mudar a ordem" });
  const a = await alca.nth(de).boundingBox(), b = await alca.nth(para).boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + (para > de ? 10 : -10), { steps: 4 });
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + (para > de ? 12 : -12), { steps: 12 });
  await p.mouse.up(); await dorme(500);
}

try {
  await abrirEstavel(p, `${SITE}/checklist?cliente=${id}`, 9000);
  await p.locator("#t-cliente").waitFor({ timeout: 60_000 });
  const add = p.getByRole("button", { name: "Adicionar passo" }).first();
  for (const t of ["Passo A", "Passo B", "Passo C"]) { await add.click(); await tas().last().fill(t).catch(() => {}); }
  // o "último" textarea pode ser da seção do cliente: preenche pela ordem de criação da seção nossa
  await dorme(300);
  if ((await ordem()) !== "Passo A,Passo B,Passo C") { console.log("ordem inicial:", await ordem()); }
  ok((await ordem()) === "Passo A,Passo B,Passo C", "3 passos criados na ordem A,B,C");

  const prazo = (i) => bloco(i).getByLabel("Prazo", { exact: true });
  ok(await bloco(0).locator('input[type="date"]').count() === 0, "campo de prazo não é mais o calendário com ano");
  await prazo(0).fill("20/12"); await dorme(300);
  await prazo(2).fill("15/12"); await dorme(500);
  ok((await ordem()) === "Passo A,Passo B,Passo C", `datas não mexem na ordem: ${await ordem()}`);
  ok((await prazo(0).inputValue()) === "20/12" && (await prazo(2).inputValue()) === "15/12", "campo mostra só dd/mm");

  await arrastar(2, 0);
  ok((await ordem()) === "Passo C,Passo A,Passo B", `arrastar C para o topo: ${await ordem()}`);
  await arrastar(0, 2);
  ok((await ordem()) === "Passo A,Passo B,Passo C", `arrastar C de volta para o fim: ${await ordem()}`);

  await prazo(1).fill("31/02"); await dorme(200);
  ok((await prazo(1).getAttribute("aria-invalid")) === "true", "31/02 marca inválido");
  await p.locator("#t-nossa").click(); await dorme(200);
  ok((await prazo(1).inputValue()) === "", "inválido volta ao valor anterior ao sair do campo");

  await bloco(1).getByRole("button", { name: "Concluir" }).click(); await dorme(300);
  await p.screenshot({ path: `${PRINTS}/01-editor.png`, fullPage: true });
  const pv = await previa();
  ok(pv.includes("- *Prazo*: _até 15/12_") && pv.includes("- *Prazo*: _até 20/12_"), "mensagem: '- *Prazo*: _até dd/mm_'");
  ok(!/\d{2}\/\d{2}\/\d{4}/.test(pv), "mensagem sem ano");
  const linhas = pv.split("\n\n");
  ok(linhas[2].startsWith("🔵 *Passo B*\n- _Concluído_ ✅\n"), "concluído vem primeiro, como '- _Concluído_ ✅'");
  ok(linhas[2].indexOf("Passo A") < linhas[2].indexOf("Passo C") && !linhas[2].includes("\n\n"), "demais na ordem arrastada; passos sem linha em branco entre si");
  console.log("--- prévia ---\n" + pv);

  // Salvar como template
  await p.getByRole("button", { name: "Salvar como template" }).click();
  await p.getByLabel("Nome do template").fill(TEMPLATE);
  await p.getByRole("button", { name: "Salvar template" }).click(); await dorme(1200);
  const [t] = await q("select passos from checklist_templates where nome=$1", [TEMPLATE]);
  ok(!!t && t.passos.length === 3, "template salvo com 3 passos");
  ok(!!t && t.passos.every((x) => !("prazo" in x) && !("concluido" in x)), "template sem datas nem concluídos");
  await p.getByRole("combobox").filter({ hasText: /template/i }).click();
  ok(await p.getByRole("option", { name: TEMPLATE }).isVisible(), "template aparece na lista de templates");
  await p.keyboard.press("Escape");
  await p.screenshot({ path: `${PRINTS}/02-template.png`, fullPage: true });
  ok(erros.length === 0, "sem erros no console" + (erros.length ? ": " + erros.join(" | ") : ""));
} catch (e) { console.log("ERRO", e.message); falhas++; await p.screenshot({ path: `${PRINTS}/erro.png`, fullPage: true }).catch(() => {}); }
finally { await limpar(); await db.end(); await nav.close(); }
console.log(falhas ? `${falhas} FALHA(S)` : "TUDO OK");
process.exit(falhas ? 1 : 0);
