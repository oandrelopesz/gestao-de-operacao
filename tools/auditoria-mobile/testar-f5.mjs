// Confere que filtro, busca, aba interna e rolagem voltam iguais no F5, e que trocar de aba e voltar começa do padrão.
// Só leitura: muda filtros na tela, não grava nada no banco.
// Uso: SITE=http://127.0.0.1:5199 node --import ./sessao-teste.mjs testar-f5.mjs   (ABAS=/clientes,/saldo para escolher)
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const ABAS = (process.env.ABAS || "/,/clientes,/saldo,/financeiro,/crm,/relatorios,/links,/swipe,/notas").split(",");
const ESPERA = Number(process.env.ESPERA_MS || 7000);
// FILTROS=0 não mexe nos combobox (em abas não conferidas, o 1º combobox pode ser o status de uma linha, que grava no banco)
const FILTROS = process.env.FILTROS !== "0";
// CRM (filtro, busca e visão) e Dados internos (última aba) já lembravam sempre, no localStorage, antes do F5: fora da conferência da troca de aba
const LEMBRA_SEMPRE = ["/crm", "/dados-internos"];
const TELA = process.env.MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };

// Tudo que a tela mostra de estado: busca, filtros (combobox), abas ativas, botões ligados e rolagens
const estado = (p) => p.evaluate(() => {
  const raiz = document.querySelector("[data-pagina]");
  const visivel = (e) => e.offsetParent !== null;
  return {
    janela: Math.round(window.scrollY),
    rolagens: [...raiz.querySelectorAll("*")].filter((e) => e.scrollTop > 0 || e.scrollLeft > 0).map((e) => `${Math.round(e.scrollTop)},${Math.round(e.scrollLeft)}`).sort().join(" "),
    buscas: [...raiz.querySelectorAll("input")].filter((i) => visivel(i) && /busc|pesquis/i.test(i.placeholder)).map((i) => i.value).join("|"),
    filtros: [...raiz.querySelectorAll("[role=combobox]")].filter(visivel).map((c) => c.innerText.trim()).join("|"),
    abas: [...raiz.querySelectorAll("[role=tab][data-state=active],[role=radio][data-state=on],[aria-pressed=true]")].filter(visivel).map((t) => t.innerText.trim()).join("|"),
  };
});

// Muda o que der na tela: 1º filtro para outra opção, uma aba interna não ativa e a busca
async function mexerFiltros(p) {
  const feito = [];
  const combo = p.locator("[data-pagina] [role=combobox]:visible").first();
  if (FILTROS && (await combo.count())) {
    await combo.click();
    const opcoes = p.locator("[role=listbox] [role=option]");
    await opcoes.first().waitFor({ timeout: 5000 }).catch(() => {});
    const n = await opcoes.count();
    if (n > 1) { await opcoes.nth(n - 1).click(); feito.push("filtro"); } else await p.keyboard.press("Escape");
    await p.waitForTimeout(500);
  }
  const aba = p.locator("[data-pagina] [role=tab][data-state=inactive]:visible").first();
  if (await aba.count()) { await aba.click(); feito.push("aba"); await p.waitForTimeout(1500); }
  const busca = p.locator('[data-pagina] input[placeholder*="busc" i]:visible, [data-pagina] input[placeholder*="pesquis" i]:visible').first();
  if (await busca.count()) { await busca.fill("a"); feito.push("busca"); await p.waitForTimeout(800); }
  return feito;
}

// Rola a página e tudo que rola dentro dela até a metade
async function rolar(p) {
  const rolou = await p.evaluate(() => {
    const raiz = document.querySelector("[data-pagina]");
    const r = [];
    for (const e of raiz.querySelectorAll("*")) {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 40) { e.scrollTop = Math.round((e.scrollHeight - e.clientHeight) / 2); r.push("dentro-y"); }
      if (/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 40) { e.scrollLeft = Math.round((e.scrollWidth - e.clientWidth) / 2); r.push("dentro-x"); }
    }
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max > 40) { window.scrollTo(0, Math.round(max / 2)); r.push("pagina"); }
    return [...new Set(r)];
  });
  await p.waitForTimeout(600); // a rolagem é gravada 150 ms depois de parar
  return rolou;
}

async function conferirF5(p, rota, rotulo) {
  const antes = await estado(p);
  console.log(`  ${rotulo} antes do F5:`, JSON.stringify(antes));
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForTimeout(ESPERA + 3000);
  const depois = await estado(p);
  for (const k of Object.keys(antes)) ok(antes[k] === depois[k], `${rota} F5 ${rotulo} ${k}: ${JSON.stringify(antes[k])} -> ${JSON.stringify(depois[k])}`);
}

try {
  const p = await (await nav.newContext({ viewport: TELA, isMobile: !!process.env.MOBILE, hasTouch: !!process.env.MOBILE })).newPage();
  p.on("pageerror", (e) => { console.log("  pageerror:", e.message.slice(0, 200)); falhou = true; });

  for (const rota of ABAS) {
    console.log(`\n== ${rota}`);
    await abrirEstavel(p, SITE + rota, ESPERA);
    const padrao = await estado(p);
    console.log("  rolei:", (await rolar(p)).join(", ") || "(nada rola)");
    await conferirF5(p, rota, "rolagem");
    await abrirEstavel(p, SITE + rota, ESPERA); // visita nova: começa do padrão
    const novo = await estado(p);
    ok(novo.janela === 0 && novo.rolagens === padrao.rolagens, `${rota} visita nova começa do topo: ${novo.janela} ${JSON.stringify(novo.rolagens)}`);
    const feito = [...(await mexerFiltros(p)), ...(await rolar(p))];
    console.log("  mexi em:", feito.join(", ") || "(nada)");
    await conferirF5(p, rota, "filtros");

    // Troca de aba pelo menu e volta: tem que começar do padrão
    if (LEMBRA_SEMPRE.includes(rota) || process.env.MOBILE) continue; // no celular o menu é outro; a regra é a mesma
    const outra = rota === "/links" ? "/notas" : "/links";
    if (!(await p.locator(`a[href="${rota}"]:visible`).count())) { console.log("  (aba fora do menu: sem conferência da troca)"); continue; }
    await p.locator(`a[href="${outra}"]:visible`).first().click();
    await p.waitForURL((u) => u.pathname === outra);
    await p.waitForTimeout(2500);
    await p.locator(`a[href="${rota}"]:visible`).first().click();
    await p.waitForURL((u) => u.pathname === rota);
    await p.waitForTimeout(ESPERA);
    const voltou = await estado(p);
    for (const k of ["buscas", "filtros", "abas", "janela"]) ok(voltou[k] === padrao[k], `${rota} troca de aba ${k}: ${JSON.stringify(voltou[k])} (padrão ${JSON.stringify(padrao[k])})`);
  }
} finally {
  await nav.close();
}
console.log(falhou ? "\nRESULTADO: FALHOU" : "\nRESULTADO: tudo certo");
process.exit(falhou ? 1 : 0);
