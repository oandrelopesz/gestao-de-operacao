// Confere o topo da aba Relatórios: só Sincronizar + Configurações (menu com Nova conta, Conectar conta, Métricas, Ocultar),
// sem interruptores na lista, e o período num dropdown (atalhos + Personalizado com calendário) com o "Compara com" visível.
// Só leitura: não clica em Sincronizar nem salva nada nos diálogos. O período fica só no sessionStorage (F5).
// Uso: SITE=http://127.0.0.1:5199 node --import ./sessao-teste.mjs testar-relatorios-topo.mjs   (MOBILE=1 para celular)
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
const print = (n) => p.screenshot({ path: `prints/rel-topo-${MOBILE ? "cel" : "desk"}-${n}.png` });
const periodo = () => p.getByRole("button", { name: "Período do relatório" }).innerText();
const comparando = () => p.locator("[data-pagina] p", { hasText: "comparando com" }).innerText().catch(() => "");
// O painel do cliente também tem um "Configurações" (do cliente); o do topo é o que abre menu.
const config = () => p.locator("[data-pagina] button[aria-haspopup=menu]", { hasText: "Configurações" });
const travado = () => p.evaluate(() => getComputedStyle(document.body).pointerEvents === "none");

await abrirEstavel(p, SITE + "/relatorios", 9000);
await p.evaluate(() => sessionStorage.clear());
await abrirEstavel(p, SITE + "/relatorios", 9000);
await print("1-inicio");

// Topo
for (const n of ["Nova conta", "Conectar conta", "Métricas", "Ocultar"]) {
  ok(!(await p.locator("[data-pagina] button:visible").filter({ hasText: new RegExp("^" + n + "( \\d+)?$") }).count()), `"${n}" saiu do topo`);
}
ok(await p.getByRole("button", { name: /Sincronizar/ }).isVisible(), "Sincronizar visível");
ok(await config().isVisible(), "Configurações visível");
ok((await p.locator("[data-pagina] [role=switch]").count()) === 0, "sem interruptores na lista");

// Faixa do período: acima da grade, fina, com o período e o "Compara com" no canto direito (desktop)
const faixa = await p.evaluate(() => {
  const b = document.querySelector('[aria-label="Período do relatório"]');
  const f = b?.closest(".rounded-lg");
  if (!b || !f) return null;
  const rf = f.getBoundingClientRect(), rb = b.getBoundingClientRect(), rs = document.querySelector('[aria-label="Compara com"]').getBoundingClientRect();
  return { h: Math.round(rf.height), dir: Math.round(rf.right - rs.right), esq: Math.round(rb.left - rf.left), larg: Math.round(rf.width), tela: innerWidth };
});
ok(faixa && faixa.larg <= faixa.tela, `faixa cabe na tela: ${JSON.stringify(faixa)}`);
if (!MOBILE) ok(faixa && faixa.h <= 60 && faixa.dir <= 16, `faixa fina (${faixa?.h}px) e controles à direita`);

// Menu Configurações: 4 itens, e cada diálogo abre e fecha sem travar a página
for (const item of ["Métricas", "Ocultar", "Conectar conta", "Nova conta"]) {
  await config().click();
  const menu = p.getByRole("menu");
  await menu.waitFor();
  if (item === "Métricas") { ok((await menu.getByRole("menuitem").count()) === 4, "menu com 4 itens"); await print("2-menu"); }
  await menu.getByRole("menuitem", { name: new RegExp("^" + item) }).click();
  ok(await p.getByRole("dialog").first().waitFor({ timeout: 5000 }).then(() => true, () => false), `${item}: diálogo abriu`);
  await p.waitForTimeout(600);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(800);
  ok((await p.getByRole("dialog").count()) === 0, `${item}: diálogo fechou`);
  ok(!(await travado()), `${item}: página não ficou travada`);
}

// Período: padrão, atalho, personalizado com calendário, F5
const t0 = await periodo();
ok(/Últimos 7 dias/.test(t0) && /20\/11 a 26\/11/.test(t0), `padrão: ${t0.replace(/\n/g, " ")}`);
ok(/13\/11 a 19\/11/.test(await comparando()), `comparação padrão: ${await comparando()}`);
await p.getByRole("button", { name: "Período do relatório" }).click();
const pop = p.getByRole("dialog");
await pop.waitFor();
ok((await pop.getByRole("button").count()) === 8, "7 atalhos + Personalizado");
await print("3-periodos");
await pop.getByRole("button", { name: "Últimos 30 dias" }).click();
await p.waitForTimeout(500);
ok(/Últimos 30 dias/.test(await periodo()) && /28\/10 a 26\/11/.test(await periodo()), `atalho: ${(await periodo()).replace(/\n/g, " ")}`);

await p.getByRole("button", { name: "Período do relatório" }).click();
await p.getByRole("dialog").getByRole("button", { name: "Personalizado" }).click();
const cal = p.locator("[data-slot=calendar]");
await cal.waitFor();
ok((await cal.locator(".rdp-month").count()) === (MOBILE ? 1 : 2), `${MOBILE ? 1 : 2} mês(es) no calendário`);
const dia = (n) => p.locator("[data-slot=calendar] .rdp-month").last().locator("td:not(.rdp-outside) button").filter({ hasText: new RegExp("^" + n + "$") });
ok(await dia(28).isDisabled(), "dia futuro (28/11) desabilitado");
await dia(10).click();
await dia(15).click();
await print("4-calendario");
await p.getByRole("button", { name: "Aplicar" }).click();
await p.waitForTimeout(500);
ok(/Personalizado/.test(await periodo()) && /10\/11 a 15\/11/.test(await periodo()), `personalizado: ${(await periodo()).replace(/\n/g, " ")}`);
ok(/04\/11 a 09\/11/.test(await comparando()), `comparação do personalizado: ${await comparando()}`);

// Compara com: Escolher datas abre o calendário da comparação
await p.getByLabel("Compara com").selectOption("Escolher datas");
await p.waitForTimeout(400);
await p.getByRole("button", { name: "Datas da comparação" }).click();
await cal.waitFor();
await dia(3).click();
await dia(8).click();
await p.getByRole("button", { name: "Aplicar" }).click();
await p.waitForTimeout(500);
ok(/03\/11 a 08\/11/.test(await p.getByRole("button", { name: "Datas da comparação" }).innerText()), "comparação escolhida: 03/11 a 08/11");
await print("5-comparacao");

await p.reload({ waitUntil: "domcontentloaded" });
await p.waitForTimeout(9000);
ok(/Personalizado/.test(await periodo()) && /10\/11 a 15\/11/.test(await periodo()), `F5 manteve o personalizado: ${(await periodo()).replace(/\n/g, " ")}`);
ok(/03\/11 a 08\/11/.test(await p.getByRole("button", { name: "Datas da comparação" }).innerText().catch(() => "")), "F5 manteve a comparação escolhida");

// Volta ao padrão e confere de novo
await p.getByLabel("Compara com").selectOption("Período anterior equivalente");
await p.getByRole("button", { name: "Período do relatório" }).click();
await p.getByRole("dialog").getByRole("button", { name: "Últimos 7 dias" }).click();
await p.waitForTimeout(500);
ok(/20\/11 a 26\/11/.test(await periodo()) && /13\/11 a 19\/11/.test(await comparando()), "de volta aos últimos 7 dias");
await print("6-final");

ok(erros.length === 0, `sem erro de JavaScript${erros.length ? ": " + erros.join(" | ") : ""}`);
await nav.close();
process.exit(falhou ? 1 : 0);
