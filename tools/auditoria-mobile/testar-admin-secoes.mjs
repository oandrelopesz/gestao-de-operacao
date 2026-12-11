// Admin: Checklist, Taxas, Fluxogramas, Relatórios (atalhos) e Atendimento. Dado de teste "(teste)" criado e apagado.
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
import { conectar } from "../migracao/conexao.mjs";
const SITE = process.env.SITE || "http://127.0.0.1:5199";
const db = await conectar();
await db.query("delete from taxas_templates where nome like '%(teste)'");
await db.query("insert into taxas_templates (nome, taxa, metodo) values ('Modelo admin (teste)', 5, 'fora')");
const nav = await chromium.launch({ executablePath: CHROME });
const p = await (await nav.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const erros = [];
p.on("pageerror", (e) => erros.push(e.message));
let falhas = 0;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhas++; };
const ve = (loc, t = 8000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false);
try {
  await abrirEstavel(p, `${SITE}/admin?secao=checklist`);
  ok(await ve(p.getByText("Passos padrão", { exact: true })) && await ve(p.getByText("Templates", { exact: true })), "Checklist: templates e passos padrão");
  await abrirEstavel(p, `${SITE}/admin?secao=taxas`);
  const nome = p.getByLabel("Nome do template").filter({ has: p.locator("xpath=.") });
  const campo = p.locator('input[aria-label="Nome do template"]').filter({ hasText: "" });
  const alvo = p.locator('input[aria-label="Nome do template"]');
  let idx = -1; const n = await alvo.count();
  for (let i = 0; i < n; i++) if ((await alvo.nth(i).inputValue()) === "Modelo admin (teste)") idx = i;
  ok(idx >= 0, "Taxas: modelo de teste listado");
  await p.locator('input[aria-label="Taxa em porcentagem"]').nth(idx).fill("7,5");
  await p.getByRole("button", { name: "Salvar" }).nth(idx).click();
  ok(await ve(p.getByText("Template atualizado")), "Taxas: edição salva");
  const [r] = (await db.query("select taxa from taxas_templates where nome='Modelo admin (teste)'")).rows;
  ok(Number(r?.taxa) === 7.5, "Taxas: banco com 7,5");
  await abrirEstavel(p, `${SITE}/admin?secao=fluxogramas`);
  ok(await ve(p.getByText("Temas dos quadros")), "Fluxogramas: temas");
  await abrirEstavel(p, `${SITE}/admin?secao=relatorios`);
  await p.getByRole("link", { name: "Abrir métricas" }).click();
  ok(await ve(p.getByRole("dialog"), 15000), "Relatórios: atalho abre o diálogo de métricas");
  ok(!/config=/.test(p.url()), "Relatórios: URL limpa");
  await abrirEstavel(p, `${SITE}/admin?secao=relatorios`);
  await p.getByRole("link", { name: "Abrir visibilidade" }).click();
  ok(await ve(p.getByRole("dialog"), 15000), "Relatórios: atalho abre o diálogo de visibilidade");
  await abrirEstavel(p, `${SITE}/admin?secao=atendimento`);
  await p.getByRole("link", { name: /Abrir clientes do Atendimento/ }).click();
  await p.waitForTimeout(3000);
  ok(/\/atendimento/.test(p.url()) && !/config=/.test(p.url()), "Atendimento: foi para a aba e limpou a URL");
  ok(erros.length === 0, "sem erro de página " + erros.join("|"));
} finally {
  await db.query("delete from taxas_templates where nome like '%(teste)'");
  await db.end(); await nav.close();
}
process.exit(falhas ? 1 : 0);
