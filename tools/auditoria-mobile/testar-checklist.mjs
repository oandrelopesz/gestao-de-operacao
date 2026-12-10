// Aba /checklist de ponta a ponta. TESTE REAL no desktop: cria o checklist do cliente "[TESTE] Checklist" e MANDA 2 mensagens
// (envio e atualização) para o contato do André, o único destino do cliente de teste (o script confere o jid no banco antes de enviar).
// No celular (MOBILE=1) só olha: abre o checklist já salvo pelo desktop e confere overflow, passos empilhados e prévia abaixo.
// Antes: criar no banco o cliente "[TESTE] Checklist" (agencia effect, em_onboarding) com destino contato do André; depois apagar (cascata).
// Uso (de tools/auditoria-mobile): SITE=http://127.0.0.1:5199 PRINTS=<pasta> npm run teste -- testar-checklist.mjs   (MOBILE=1 para celular; SEM_ENVIO=1 para parar antes do envio)
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
import { conectar } from "../migracao/conexao.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const MOBILE = !!process.env.MOBILE;
const PRINTS = process.env.PRINTS || "prints/checklist";
const CONTATO = "556182636628@s.whatsapp.net", NOME_DESTINO = "André (teste)";
mkdirSync(PRINTS, { recursive: true });
const db = await conectar();
const nav = await chromium.launch({ executablePath: CHROME });
const ctx = await nav.newContext({ viewport: MOBILE ? { width: 390, height: 844 } : { width: 1366, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
const p = await ctx.newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const print = (n) => p.screenshot({ path: `${PRINTS}/${MOBILE ? "cel" : "desk"}-${n}.png`, fullPage: true });
const sem_overflow = async (m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${m}: sem rolagem lateral`);
const dorme = (ms) => p.waitForTimeout(ms);

const { rows: [cli] } = await db.query("select id from clientes where nome='[TESTE] Checklist'");
if (!cli) throw new Error("cliente [TESTE] Checklist não existe: crie antes (ver cabeçalho)");
const ID = cli.id;

async function esperarFila(texto, ate = 240_000) {
  const fim = Date.now() + ate;
  while (Date.now() < fim) {
    const { rows } = await db.query("select estado, erro, jid from atendimento_sugestoes where cliente_id=$1 and texto=$2 order by criado_em desc limit 1", [ID, texto]);
    if (rows[0] && ["enviada", "falhou"].includes(rows[0].estado)) return rows[0];
    await new Promise((r) => setTimeout(r, 4000));
  }
  return null;
}
const previa = () => p.locator("pre").innerText();
const tas = () => p.getByLabel("Passo", { exact: true });
const bloco = (ta) => ta.locator("xpath=ancestor::div[contains(@class,'border p-2')][1]");

await abrirEstavel(p, SITE + "/checklist", 9000);

if (MOBILE) {
  await print("1-abas");
  await sem_overflow("lista");
  await p.goto(`${SITE}/checklist?cliente=${ID}`); await dorme(7000);
  await print("2-editor");
  await sem_overflow("editor");
  const n = await tas().count();
  ok(n >= 12, `editor tem os passos (${n})`);
  const eb = await tas().first().boundingBox(), pv = await p.locator("pre").boundingBox();
  ok(pv.y > eb.y + eb.height, "prévia fica abaixo dos passos");
  const l1 = await tas().nth(0).boundingBox(), d1 = await bloco(tas().nth(0)).getByLabel("Prazo").boundingBox();
  ok(d1.y > l1.y, "passo empilha: campo em cima, prazo e botões embaixo");
  await p.getByRole("button", { name: "Voltar" }).click(); await dorme(800);
  for (const [aba, rotulo] of [["enviados", /Enviados/], ["templates", /^Templates/], ["padroes", /Passos padrão/]]) {
    await p.getByRole("tab", { name: rotulo }).click(); await dorme(900);
    await print("3-" + aba); await sem_overflow(aba);
  }
  const abas = await p.getByRole("tab").evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)));
  ok(new Set(abas).size >= 2, "abas quebram linha no celular (" + abas.join(",") + ")");
  ok(!erros.length, "sem erro de página " + erros.join(" | "));
  await nav.close(); await db.end(); process.exit(falhou ? 1 : 0);
}

// ---------- desktop ----------
ok(await p.getByRole("tab", { name: /Em onboarding/ }).isVisible(), "aba Em onboarding aparece");
const cartao = p.getByRole("button", { name: /\[TESTE\] Checklist/ });
ok(await cartao.isVisible(), "[TESTE] Checklist na lista de onboarding");
await print("1-lista");
await cartao.click(); await dorme(1500);

// Em branco (sem passos: troca direto) e passos padrão
const trigger = () => p.getByRole("combobox").filter({ hasText: /template/i });
await trigger().click(); await p.getByRole("option", { name: "Em branco" }).click(); await dorme(400);
ok((await tas().count()) === 0, "Em branco: sem passos");
const adicionar = p.getByRole("button", { name: "Adicionar passo" });
await adicionar.nth(0).click();
await tas().nth(0).click(); await dorme(300);
ok((await p.getByRole("option").count()) >= 8, "campo vazio abre a lista com todos os padrões da nossa parte (" + (await p.getByRole("option").count()) + ")");
await print("2-lista-padroes");
await tas().nth(0).pressSequentially("planejamneto", { delay: 40 }); await dorme(400);
const opts = p.getByRole("option");
ok((await opts.count()) >= 1 && /planejamento/i.test(await opts.first().innerText()), "digitar 'planejamneto' afunila para o planejamento");
await print("3-padrao-afunilado");
await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("Enter"); await dorme(300);
ok(/planejamento estratégico/i.test(await tas().nth(0).inputValue()), "seta + Enter escolhe o padrão");
// cliente: materiais, mouse
await adicionar.nth(1).click();
await tas().nth(1).click(); await tas().nth(1).pressSequentially("materiaisdisponiveis", { delay: 40 }); await dorme(400);
await p.getByRole("option", { name: /materiais disponíveis/i }).first().click(); await dorme(300);
ok(/materiais disponíveis/i.test(await tas().nth(1).inputValue()), "mouse escolhe o passo do cliente");
ok((await bloco(tas().nth(1)).getByRole("button", { name: "Link do Drive" }).getAttribute("aria-pressed")) === "true", "Drive liga sozinho no passo de materiais");
// passo novo + salvar como padrão
await adicionar.nth(0).click();
await tas().nth(1).fill("Passo de teste do checklist");
await bloco(tas().nth(1)).getByRole("button", { name: "Salvar como passo padrão" }).click(); await dorme(1500);
ok(await bloco(tas().nth(1)).getByLabel("Já é um passo padrão").isVisible(), "ícone vira 'já é padrão' depois de salvar");
await print("4-passos-padrao-usados");

// trocar para Meta + Google: primeiro Cancelar, depois Trocar
await trigger().click(); await p.getByRole("option", { name: "Meta + Google", exact: true }).click(); await dorme(300);
ok(await p.getByText("Isso apaga os passos atuais.").isVisible(), "trocar com passos pede confirmação");
await p.getByRole("button", { name: "Cancelar" }).click(); await dorme(300);
ok((await tas().count()) === 3, "Cancelar mantém os 3 passos");
await trigger().click(); await p.getByRole("option", { name: "Meta + Google", exact: true }).click(); await dorme(300);
await p.getByRole("alert").getByRole("button", { name: "Trocar" }).click(); await dorme(500);
ok((await tas().count()) === 12, "Meta + Google traz 12 passos (" + (await tas().count()) + ")");

// prazos, concluir, drive+link, águia
await tas().nth(0).locator("xpath=ancestor::div[contains(@class,'border p-2')][1]").getByLabel("Prazo").fill("2026-12-20");
await bloco(tas().nth(1)).getByLabel("Prazo").fill("2026-12-22");
await bloco(tas().nth(3)).getByRole("button", { name: "Concluir" }).click();
const ultimo = bloco(tas().nth(11));
const driveBtn = ultimo.getByRole("button", { name: "Link do Drive" });
if ((await driveBtn.getAttribute("aria-pressed")) === "true") await driveBtn.click(); // desliga
await driveBtn.click(); await dorme(300);                                                  // liga
await ultimo.getByPlaceholder("Cole o link do Google Drive").fill("https://drive.google.com/drive/folders/TESTE-CHECKLIST");
const aguia = p.getByRole("switch");
await aguia.click(); await dorme(200);
const semAguia = await previa();
ok(semAguia.startsWith("*CHECKLIST DE PRÓXIMOS PASSOS - [TESTE] CHECKLIST*"), "águia desligada: título sem 🦅");
await aguia.click(); await dorme(200);
const txt = await previa();
ok(txt.startsWith("🦅 *CHECKLIST DE PRÓXIMOS PASSOS - [TESTE] CHECKLIST*"), "águia ligada: título com 🦅 em caixa alta");
const linhas = txt.split("\n");
const iNossa = linhas.findIndex((l) => /^\*Da parte da /.test(l));
ok(iNossa > 0 && linhas[iNossa + 2].startsWith("🔵 *Documento de otimização") && linhas[iNossa + 3] === "_Concluído_ ✅", "concluído vem primeiro com _Concluído_ ✅");
ok(linhas.filter((l) => l === "_Prazo: até 20/12_").length === 1 && linhas.filter((l) => l === "_Prazo: até 22/12_").length === 1, "prazo em itálico (_Prazo: até dd/mm_)");
ok(linhas.filter((l) => l.startsWith("https://")).length === 1 && txt.indexOf("TESTE-CHECKLIST") > txt.indexOf("Enviar os materiais"), "link só no passo com Drive");
ok(/^\*Da parte (do|da) .*:\*$/m.test(txt), "título da parte do cliente em negrito");
console.log("---- prévia ----\n" + txt + "\n----------------");
await print("5-editor-completo");

await p.getByRole("button", { name: "Copiar" }).click(); await dorme(1500);
// ponytail: readText falha no Chrome headless; o aviso só sai se writeText não deu erro. Conferir a colagem real à mão.
ok(await p.getByText("Copiado e salvo").isVisible(), "Copiar: aviso 'Copiado e salvo'");
if (process.env.SEM_ENVIO) { ok(!erros.length, "sem erro de página " + erros.join(" | ")); await nav.close(); await db.end(); process.exit(falhou ? 1 : 0); }

// ---- ENVIO 1 ----
const { rows: dest } = await db.query("select jid from relatorios_envio_destinos where cliente_id=$1", [ID]);
ok(dest.length === 1 && dest[0].jid === CONTATO, "SQL: único destino do cliente de teste é o contato do André");
if (!(dest.length === 1 && dest[0].jid === CONTATO)) { console.log("ABORTA: destino inesperado"); await nav.close(); await db.end(); process.exit(2); }
const botao = p.getByRole("button", { name: "Enviar no grupo" });
await botao.click(); await dorme(300);
const conf = p.getByRole("button", { name: `Confirmar envio para ${NOME_DESTINO}` });
ok(await conf.isVisible(), "1º clique pede 'Confirmar envio para André (teste)'");
await print("6-confirmar-envio");
if (!(await conf.isVisible())) { await nav.close(); await db.end(); process.exit(2); }
await conf.click();
await p.getByText(/Na fila: sai em/).waitFor({ timeout: 20_000 }); await dorme(500);
ok(true, "toast 'Na fila' apareceu");
const r1 = await esperarFila(txt);
ok(!!r1 && r1.jid === CONTATO, "fila: linha criada para o contato do André");
console.log("envio 1:", r1 && r1.estado, r1 && r1.erro);

// ---- Enviados ----
await p.getByRole("button", { name: "Voltar" }).click(); await dorme(500);
await p.getByRole("tab", { name: /Enviados/ }).click(); await dorme(1200);
const linhaEnv = await p.getByText("[TESTE] Checklist").first().locator("xpath=ancestor::button[1]").innerText();
ok(/1 de 12 concluídos/.test(linhaEnv) && /sai em 30 dias/.test(linhaEnv) && /enviado/.test(linhaEnv), "Enviados: '1 de 12 concluídos', enviado, 'sai em 30 dias' (" + linhaEnv.replace(/\n/g, " ") + ")");
await print("7-enviados");
await p.getByText("[TESTE] Checklist").first().click(); await dorme(1500);
ok((await tas().count()) === 12 && /Último envio/.test(await p.locator("body").innerText()), "reabre com os 12 passos e 'Último envio'");
await bloco(tas().nth(0)).getByRole("button", { name: "Concluir" }).click(); await dorme(300);
const txt2 = await previa();
ok(txt2 !== txt && txt2.includes("_Concluído_ ✅"), "prévia atualizada com mais um concluído");
await print("8-reaberto");

// ---- ENVIO 2 ----
await botao.click(); await dorme(300);
const conf2 = p.getByRole("button", { name: `Confirmar envio para ${NOME_DESTINO}` });
ok(await conf2.isVisible(), "reenvio: confirma 'André (teste)'");
if (!(await conf2.isVisible())) { await nav.close(); await db.end(); process.exit(2); }
await conf2.click();
await p.getByText(/Na fila: sai em/).waitFor({ timeout: 20_000 });
const r2 = await esperarFila(txt2);
ok(!!r2 && r2.jid === CONTATO, "fila: 2ª linha para o contato do André");
console.log("envio 2:", r2 && r2.estado, r2 && r2.erro);

// ---- Templates ----
await p.getByRole("button", { name: "Voltar" }).click(); await dorme(500);
await p.getByRole("tab", { name: /^Templates/ }).click(); await dorme(800);
await p.getByRole("button", { name: "Novo template" }).click();
await p.getByLabel("Nome do template").fill("Teste");
await p.getByRole("button", { name: "Adicionar passo" }).first().click();
await tas().first().fill("Passo do template de teste");
await print("9-template-novo");
await p.getByRole("button", { name: "Salvar template" }).click(); await dorme(1500);
ok(await p.getByRole("button", { name: /^Teste/ }).isVisible(), "template 'Teste' aparece na lista");
await p.getByRole("button", { name: /^Teste/ }).click(); await dorme(500);
await p.getByRole("button", { name: "Excluir", exact: true }).click(); await dorme(300);
await p.getByRole("button", { name: "Confirmar exclusão" }).click(); await dorme(1500);
ok((await p.getByRole("button", { name: /^Teste\d* passos?/ }).count()) === 0, "template 'Teste' excluído (2 cliques)");

// ---- Passos padrão ----
await p.getByRole("tab", { name: /Passos padrão/ }).click(); await dorme(800);
await p.getByLabel("Buscar passo padrão").fill("pixl meta"); await dorme(800);
ok(/Pixel da Meta/i.test(await p.locator("main").innerText()), "busca 'pixl meta' acha o passo do Pixel");
await print("10-padroes-busca");
await p.getByLabel("Buscar passo padrão").fill("Passo de teste do checklist"); await dorme(800);
await p.getByRole("button", { name: /Excluir Passo de teste do checklist/ }).click(); await dorme(300);
await p.getByRole("button", { name: "Confirmar exclusão" }).click(); await dorme(1500);
const { rows: sobra } = await db.query("select count(*) n from checklist_passos_padrao where texto like 'Passo de teste do checklist%'");
ok(+sobra[0].n === 0, "passo padrão do teste excluído (2 cliques)");
ok(!erros.length, "sem erro de página " + erros.join(" | "));
await nav.close(); await db.end();
process.exit(falhou ? 1 : 0);
