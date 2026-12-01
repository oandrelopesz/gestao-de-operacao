// Subaba Mensagens: tag "Mensagem agendada: data hora" no cartão de quem já tem mensagem agendada.
// A lista de agendadas é SIMULADA (resposta falsa só nesta página); nada é gravado nem enviado.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const SAIDA = process.argv[2] || "prints/atendimento-tag";
mkdirSync(SAIDA, { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const H1 = "2026-12-05T12:00:00Z", H2 = "2026-12-06T17:30:00Z"; // 09:00 e 14:30 em Brasília

for (const [nome, tela] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const p = await nav.newPage({ viewport: tela });
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  let resolveId; const idCliente = new Promise((r) => { resolveId = r; });
  await p.route("**/rest/v1/relatorios_envio_destinos*", async (r) => {
    const res = await r.fetch();
    try { const j = await res.json(); if (j[0]) resolveId(j[0].cliente_id); await r.fulfill({ response: res, json: j }); } catch { await r.fulfill({ response: res }); }
  });
  await p.route("**/rest/v1/atendimento_sugestoes*estado=eq.agendada*", async (r) => {
    const id = await idCliente;
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ cliente_id: id, agendada_para: H1 }, { cliente_id: id, agendada_para: H2 }]) });
  });
  await abrirEstavel(p, SITE + "/atendimento");
  await p.getByRole("heading", { name: "Atendimento" }).waitFor({ timeout: 30_000 });
  await p.getByRole("button", { name: /^Mensagens/ }).click();
  await p.locator("textarea:not([disabled])").first().waitFor({ timeout: 15_000 });
  await p.waitForTimeout(1200);
  const tags = p.getByText(/Mensagem agendada:/);
  ok(await tags.count() === 1, `${nome}: exatamente 1 cliente com a tag (${await tags.count()})`);
  const txt = (await tags.first().textContent()) ?? "";
  ok(/05\/12\/2026,? 09:00/.test(txt) && /\(\+1\)/.test(txt), `${nome}: mostra o 1º horário e (+1) → "${txt}"`);
  ok(((await tags.first().locator("xpath=ancestor::*[@title][1]").getAttribute("title")) ?? "").includes("06/12/2026"), `${nome}: tooltip lista todos os horários`);
  await tags.first().scrollIntoViewIfNeeded();
  await p.screenshot({ path: `${SAIDA}/${nome}.png` });
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
process.exit(falhou ? 1 : 0);
