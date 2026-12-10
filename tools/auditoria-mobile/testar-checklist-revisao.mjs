// Revisão da aba /checklist com clientes fictícios, SEM envio no WhatsApp: gerar, editar, concluir, gerar de novo,
// copiar (texto copiado = prévia = formato esperado), F5, Enviados, em branco, template novo, "Da parte do/da" por nome.
// Cria os clientes "(teste)" no começo e apaga tudo no fim (checklists caem em cascata; template e passo padrão de teste também).
// Uso (de tools/auditoria-mobile): SITE=http://127.0.0.1:5199 PRINTS=<pasta> npm run teste -- testar-checklist-revisao.mjs
// MANTER=1 deixa os clientes e o checklist da Fernanda para a varredura de aparências (apagar depois com LIMPAR=1).
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
import { conectar } from "../migracao/conexao.mjs";

const SITE = process.env.SITE || "http://127.0.0.1:5199";
const PRINTS = process.env.PRINTS || "prints/checklist-revisao";
mkdirSync(PRINTS, { recursive: true });
const db = await conectar();
const q = async (s, a) => (await db.query(s, a)).rows;

// nome, agência, em onboarding, títulos esperados (nossa, cliente)
const FICTICIOS = [
  ["Dra. Fernanda Lima (teste)", "effect", true, "Da parte da Effect:", "Da parte da Dra. Fernanda:"],
  ["Dr. Marcos Vieira (teste)", "spike", true, "Da parte da Spike:", "Da parte do Dr. Marcos:"],
  ["Clínica Sorriso Leve (teste)", "pessoais", true, "Da nossa parte:", "Da parte da Clínica Sorriso Leve (teste):"],
  ["Restaurante Sabor da Serra (teste)", "alt", true, "Da parte da Alt:", "Da parte do Restaurante Sabor da Serra (teste):"],
  ["Beatriz Andrade (teste)", "azo", true, "Da parte da AZO:", "Da parte da Beatriz Andrade (teste):"],
  ["Rafael Mendes (teste)", "effect", true, "Da parte da Effect:", "Da parte do Rafael Mendes (teste):"],
  ["Lucas Prado (teste)", "effect", false, null, null],
];
const TEMPLATE = "Template revisão (teste)", PADRAO = "Passo padrão revisão (teste)";
async function limpar() {
  await q("delete from clientes where nome = any($1)", [FICTICIOS.map((f) => f[0])]);
  await q("delete from checklist_templates where nome=$1", [TEMPLATE]);
  await q("delete from checklist_passos_padrao where texto=$1", [PADRAO]);
}
if (process.env.LIMPAR) { await limpar(); console.log("limpo"); await db.end(); process.exit(0); }

await limpar();
const [{ user_id }] = await q("select user_id from clientes limit 1");
const ID = {};
for (const [nome, agencia, onb] of FICTICIOS)
  ID[nome] = (await q("insert into clientes (user_id, nome, agencia, em_onboarding) values ($1,$2,$3,$4) returning id", [user_id, nome, agencia, onb]))[0].id;

const nav = await chromium.launch({ executablePath: CHROME });
const ctx = await nav.newContext({ viewport: { width: 1366, height: 900 } });
// Guarda o que o app manda para a área de transferência (readText não funciona no Chrome headless)
await ctx.addInitScript(() => {
  const orig = navigator.clipboard?.writeText?.bind(navigator.clipboard);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copiado = t; try { await orig?.(t); } catch { /* headless */ } } } });
});
const p = await ctx.newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
p.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource|WebSocket/.test(m.text())) erros.push("console: " + m.text().slice(0, 200)); });
let falhas = 0;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhas++; };
const print = (n) => p.screenshot({ path: `${PRINTS}/${n}.png`, fullPage: true });
const dorme = (ms) => p.waitForTimeout(ms);
const previa = () => p.locator("pre").innerText();
const tas = () => p.getByLabel("Passo", { exact: true });
const bloco = (ta) => ta.locator("xpath=ancestor::div[contains(@class,'border p-2')][1]");
const toast = async (re) => { try { await p.getByText(re).first().waitFor({ timeout: 8000 }); return true; } catch { return false; } };

// Formato esperado, montado a partir do que está na tela (independente do código do app)
async function esperado(cliente) {
  const aguia = (await p.getByRole("switch").getAttribute("aria-checked")) === "true";
  const tit = { nossa: await p.locator("#t-nossa").inputValue(), cliente: await p.locator("#t-cliente").inputValue() };
  const secoes = { nossa: [], cliente: [] };
  // ordem na tela: seção nossa e depois cliente (cada EditorPassos tem seus passos em sequência)
  const n = await tas().count();
  const nNossa = await p.locator("text=Adicionar passo").first().evaluate((b) => b.parentElement.querySelectorAll('[aria-label="Passo"]').length);
  for (let i = 0; i < n; i++) {
    const b = bloco(tas().nth(i));
    const texto = (await tas().nth(i).inputValue()).replace(/\*/g, "").replace(/\s+/g, " ").trim();
    if (!texto) continue;
    const feito = (await b.getByRole("button", { name: /^Conclu/ }).getAttribute("aria-pressed")) === "true";
    const prazo = await b.getByLabel("Prazo").inputValue();
    const drive = (await b.getByRole("button", { name: "Link do Drive" }).getAttribute("aria-pressed")) === "true";
    const link = drive && !feito ? (await b.getByPlaceholder("Cole o link do Google Drive").inputValue()).trim() : "";
    secoes[i < nNossa ? "nossa" : "cliente"].push({ texto, feito, prazo, link });
  }
  const out = [`${aguia ? "🦅 " : ""}*CHECKLIST DE PRÓXIMOS PASSOS - ${cliente.toLocaleUpperCase("pt-BR")}*`];
  for (const [pt, bola] of [["nossa", "🔵"], ["cliente", "⚪"]]) {
    const l = [...secoes[pt].filter((x) => x.feito), ...secoes[pt].filter((x) => !x.feito)];
    if (!l.length) continue;
    out.push(`*${tit[pt]}*`);
    for (const x of l) out.push([`${bola} *${x.texto}*`, ...(x.feito ? ["_Concluído_ ✅"] : [...(x.prazo ? [`_Prazo: até ${x.prazo.slice(8, 10)}/${x.prazo.slice(5, 7)}_`] : []), ...(x.link ? [x.link] : [])])].join("\n"));
  }
  return out.join("\n\n");
}
// Regras do WhatsApp que valem para qualquer checklist
function formatoWhatsapp(txt, m) {
  const linhas = txt.split("\n");
  ok(/^(🦅 )?\*CHECKLIST DE PRÓXIMOS PASSOS - [^*]+\*$/.test(linhas[0]), `${m}: título em negrito`);
  ok(!txt.includes("**") && linhas.every((l) => { const s = l.replace(/^(🦅 |🔵 |⚪ )/u, ""); return !s.startsWith("*") || /^\*\S([^*]*\S)?\*$/.test(s); }), `${m}: nenhum negrito quebrado (espaço colado no *)`);
  ok(linhas.filter((l) => /^(🔵|⚪) /.test(l)).every((l) => /^(🔵|⚪) \*[^*\n]+\*$/.test(l)), `${m}: todo passo em negrito ao lado da bolinha`);
  ok(linhas.filter((l) => /Prazo/.test(l)).every((l) => /^_Prazo: até \d\d\/\d\d_$/.test(l)), `${m}: prazo em itálico dd/mm`);
  ok(!/\n\n\n/.test(txt), `${m}: sem linha em branco dupla`);
}
async function conferirCopia(cliente, m) {
  await p.evaluate(() => { window.__copiado = null; });
  await p.getByRole("button", { name: "Copiar" }).click();
  ok(await toast("Copiado e salvo"), `${m}: aviso 'Copiado e salvo'`);
  const copiado = await p.evaluate(() => window.__copiado), pv = await previa(), esp = await esperado(cliente);
  ok(copiado === pv, `${m}: texto copiado = prévia`);
  ok(pv === esp, `${m}: prévia = formato esperado`);
  if (pv !== esp) console.log("---- prévia ----\n" + pv + "\n---- esperado ----\n" + esp + "\n----");
  formatoWhatsapp(pv, m);
  return pv;
}
const abrirCliente = async (nome) => { await p.goto(`${SITE}/checklist?cliente=${ID[nome]}`, { waitUntil: "domcontentloaded" }); await p.locator("#t-cliente").waitFor({ timeout: 60_000 }); await dorme(800); };

try {
  // ---------- lista e espelho do onboarding ----------
  await abrirEstavel(p, SITE + "/checklist", 9000);
  for (const [nome, , onb] of FICTICIOS)
    ok((await p.getByRole("button", { name: new RegExp(nome.replace(/[.()]/g, "\\$&")) }).count()) === (onb ? 1 : 0), `${nome}: ${onb ? "aparece" : "não aparece"} em Em onboarding`);
  await print("01-lista");
  await q("update clientes set em_onboarding=true where id=$1", [ID["Lucas Prado (teste)"]]);
  await abrirEstavel(p, SITE + "/checklist", 5000);
  ok(await p.getByRole("button", { name: /Lucas Prado \(teste\)/ }).isVisible(), "marcar em onboarding espelha o cliente na lista (Lucas Prado)");

  // ---------- títulos "Da parte do/da" ----------
  for (const [nome, , , tN, tC] of FICTICIOS.filter((f) => f[3])) {
    await abrirCliente(nome);
    const n = await p.locator("#t-nossa").inputValue(), c = await p.locator("#t-cliente").inputValue();
    ok(n === tN && c === tC, `${nome}: "${n}" / "${c}"`);
  }

  // ---------- geração com template (Fernanda) ----------
  const F = "Dra. Fernanda Lima (teste)";
  await abrirCliente(F);
  ok(await p.getByRole("button", { name: "Copiar" }).isDisabled(), "sem passos: Copiar desligado");
  ok(await p.getByRole("button", { name: "Enviar no grupo" }).isDisabled(), "sem passos: Enviar desligado");
  await print("02-editor-vazio");
  const trigger = () => p.getByRole("combobox").filter({ hasText: /template/i });
  await trigger().click(); await p.getByRole("option", { name: "Meta + Google + TikTok", exact: true }).click(); await dorme(500);
  ok((await tas().count()) === 15, `template Meta + Google + TikTok: 15 passos (${await tas().count()})`);
  await bloco(tas().nth(0)).getByLabel("Prazo").fill("2026-12-15");
  await bloco(tas().nth(1)).getByLabel("Prazo").fill("2026-12-18");
  await bloco(tas().nth(2)).getByLabel("Prazo").fill("2026-12-22");
  await bloco(tas().nth(4)).getByRole("button", { name: "Concluir" }).click();
  // passo próprio com asterisco (não pode quebrar o negrito) e quebra de linha
  await p.getByRole("button", { name: "Adicionar passo" }).first().click();
  const nNossa = async () => p.locator("text=Adicionar passo").first().evaluate((b) => b.parentElement.querySelectorAll('[aria-label="Passo"]').length);
  const iNovo = (await nNossa()) - 1;
  await tas().nth(iNovo).fill("Revisar a *copy* dos anúncios\ncom o time");
  await p.keyboard.press("Escape");
  await bloco(tas().nth(iNovo)).getByLabel("Prazo").fill("2026-12-30");
  // Drive no passo de materiais do cliente
  const iMat = await tas().evaluateAll((l) => l.findIndex((t) => /materiais/i.test(t.value)));
  const mat = bloco(tas().nth(iMat));
  if ((await mat.getByRole("button", { name: "Link do Drive" }).getAttribute("aria-pressed")) !== "true") await mat.getByRole("button", { name: "Link do Drive" }).click();
  await mat.getByPlaceholder("Cole o link do Google Drive").fill("https://drive.google.com/drive/folders/PASTA-FICTICIA?usp=sharing");
  // um passo do cliente concluído
  await bloco(tas().nth((await nNossa()))).getByRole("button", { name: "Concluir" }).click(); await dorme(300);
  ok(await bloco(tas().nth(4)).getByLabel("Prazo").isDisabled(), "passo concluído: prazo travado");
  const v1 = await conferirCopia(F, "1ª geração");
  ok(!v1.includes("copy*") && v1.includes("*Revisar a copy dos anúncios com o time*"), "asterisco e quebra de linha do passo saem limpos");
  ok(v1.includes("PASTA-FICTICIA"), "link do Drive sai no passo de materiais");
  console.log("---- 1ª geração ----\n" + v1 + "\n----");
  await print("03-gerado");

  // ---------- F5 mantém tudo ----------
  await p.reload({ waitUntil: "domcontentloaded" }); await p.locator("#t-cliente").waitFor({ timeout: 60_000 }); await dorme(1200);
  ok((await previa()) === v1, "F5: checklist salvo volta igual");

  // ---------- novo check, nova geração ----------
  await bloco(tas().nth(0)).getByRole("button", { name: "Concluir" }).click();
  await bloco(tas().nth(1)).getByRole("button", { name: "Concluir" }).click(); await dorme(300);
  const v2 = await conferirCopia(F, "2ª geração (mais 2 concluídos)");
  const sec = v2.split("\n\n");
  const iN = sec.findIndex((b) => b === "*Da parte da Effect:*");
  ok(sec.slice(iN + 1, iN + 4).every((b) => b.endsWith("_Concluído_ ✅")), "nossa parte: os 3 concluídos vêm primeiro");
  ok(!/Prazo: até 15\/12|Prazo: até 18\/12/.test(v2), "concluídos perdem o prazo");
  // desfazer um check devolve o prazo
  await bloco(tas().nth(1)).getByRole("button", { name: "Concluído" }).click(); await dorme(200);
  ok((await previa()).includes("_Prazo: até 18/12_"), "desfazer o check devolve o prazo de antes");
  // subir/descer e remover
  const antes = await tas().nth(2).inputValue();
  await bloco(tas().nth(2)).getByRole("button", { name: "Subir" }).click(); await dorme(200);
  ok((await tas().nth(1).inputValue()) === antes, "Subir troca o passo de lugar");
  const total = await tas().count();
  await bloco(tas().nth(total - 1)).getByRole("button", { name: "Remover passo" }).click(); await dorme(200);
  ok((await tas().count()) === total - 1, "Remover passo tira o passo");
  // títulos editáveis e águia
  await p.locator("#t-cliente").fill("Da parte da Fernanda:");
  await p.getByRole("switch").click(); await dorme(200);
  const v3 = await conferirCopia(F, "3ª geração (sem águia, título trocado)");
  ok(v3.startsWith("*CHECKLIST") && v3.includes("*Da parte da Fernanda:*"), "sem 🦅 e com o título digitado");
  await p.getByRole("switch").click(); await dorme(200);
  await p.getByRole("button", { name: "Salvar", exact: true }).click();
  ok(await toast("Checklist salvo"), "Salvar: aviso 'Checklist salvo'");
  await print("04-editado");

  // ---------- Enviados ----------
  await p.getByRole("button", { name: "Voltar" }).click(); await dorme(600);
  await p.getByRole("tab", { name: /Enviados/ }).click(); await dorme(1200);
  const linha = await p.getByText(F).first().locator("xpath=ancestor::button[1]").innerText();
  ok(/\d+ de \d+ concluídos/.test(linha) && /não enviado/.test(linha) && /sai em 30 dias/.test(linha), "Enviados: " + linha.replace(/\n/g, " "));
  await print("05-enviados");
  await p.getByText(F).first().click(); await p.locator("#t-cliente").waitFor(); await dorme(800);
  ok((await p.locator("#t-cliente").inputValue()) === "Da parte da Fernanda:", "reabrir pelo Enviados traz o título editado");

  // ---------- checklist em branco, sem template (Dr. Marcos) ----------
  const M = "Dr. Marcos Vieira (teste)";
  await abrirCliente(M);
  await p.getByRole("button", { name: "Adicionar passo" }).first().click();
  await tas().nth(0).click(); await dorme(300);
  ok((await p.getByRole("option").count()) >= 8, `campo vazio abre os passos padrão (${await p.getByRole("option").count()})`);
  await tas().nth(0).pressSequentially("landng page", { delay: 30 }); await dorme(300);
  ok(/landing page/i.test(await p.getByRole("option").first().innerText()), "digitar 'landng page' acha o passo da landing page");
  await p.keyboard.press("Enter"); await dorme(200);
  await p.keyboard.press("Escape");
  await bloco(tas().nth(0)).getByLabel("Prazo").fill("2027-01-05");
  await p.getByRole("button", { name: "Adicionar passo" }).nth(1).click();
  await tas().nth(1).fill(PADRAO);
  await p.keyboard.press("Escape");
  await bloco(tas().nth(1)).getByRole("button", { name: "Salvar como passo padrão" }).click();
  ok(await toast("Salvo nos passos padrão"), "Salvar como passo padrão");
  await dorme(800);
  ok(await bloco(tas().nth(1)).getByLabel("Já é um passo padrão").isVisible(), "ícone vira 'já é padrão'");
  const vM = await conferirCopia(M, "em branco");
  ok(vM.includes("*Da parte do Dr. Marcos:*") && vM.includes("_Prazo: até 05/01_"), "em branco: título masculino e prazo de janeiro");
  await print("06-em-branco");

  // ---------- template novo e uso (Clínica) ----------
  await p.goto(`${SITE}/checklist?aba=templates`, { waitUntil: "domcontentloaded" });
  await p.getByRole("button", { name: "Novo template" }).waitFor({ timeout: 60_000 }); await dorme(600);
  await p.getByRole("button", { name: "Novo template" }).click();
  await p.getByLabel("Nome do template").fill(TEMPLATE);
  await p.getByRole("button", { name: "Adicionar passo" }).first().click();
  await tas().nth(0).fill("Criar o calendário de posts"); await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "Adicionar passo" }).nth(1).click();
  await tas().nth(1).fill("Enviar as fotos da equipe"); await p.keyboard.press("Escape");
  await bloco(tas().nth(1)).getByRole("button", { name: "Link do Drive" }).click();
  await print("07-template-novo");
  await p.getByRole("button", { name: "Salvar template" }).click();
  ok(await toast("Template salvo"), "template salvo");
  const C = "Clínica Sorriso Leve (teste)";
  await abrirCliente(C);
  await trigger().click(); await p.getByRole("option", { name: TEMPLATE, exact: true }).click(); await dorme(400);
  ok((await tas().count()) === 2, "template novo aparece no seletor e traz os 2 passos");
  await bloco(tas().nth(1)).getByPlaceholder("Cole o link do Google Drive").fill("https://drive.google.com/drive/folders/FOTOS");
  const vC = await conferirCopia(C, "template novo");
  ok(vC.includes("*Da nossa parte:*") && vC.includes("*Da parte da Clínica Sorriso Leve (teste):*"), "agência Pessoais: 'Da nossa parte' e empresa feminina");
  console.log("---- clínica ----\n" + vC + "\n----");

  // ---------- celular ----------
  await p.setViewportSize({ width: 390, height: 844 });
  await abrirCliente(F);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "celular: editor sem rolagem lateral");
  await print("08-celular-editor");
  await p.goto(`${SITE}/checklist?aba=enviados`, { waitUntil: "domcontentloaded" }); await dorme(3000);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "celular: Enviados sem rolagem lateral");
  await print("09-celular-enviados");

  ok(!erros.length, "sem erro de página/console " + erros.join(" | "));
} finally {
  await nav.close();
  if (!process.env.MANTER) { await limpar(); console.log("dados de teste apagados"); }
  await db.end();
}
console.log(falhas ? `${falhas} FALHA(S)` : "tudo ok");
process.exit(falhas ? 1 : 0);
