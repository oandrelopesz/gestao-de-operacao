// Botão "Gravar no Obsidian" de ponta a ponta com o Dr Rogério Morale (cliente sem semana preenchida, então nada real é tocado).
// Prepara semana + gerado de teste, clica no botão, roda o agente, confere a nota no vault e desfaz tudo.
// Uso (vite em 5178): npm run teste -- testar-gravar-obsidian.mjs
import { chromium } from "playwright-core";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { CHROME, abrirEstavel } from "./rotas.mjs";
import { conectar } from "../migracao/conexao.mjs";

const ID = process.env.CLI_ID || "3b9fb0fb-9211-4a7d-a962-c4c9b375cb2b", NOME = process.env.CLI_NOME || "Dr Rogério Morale";
const REL = `C:/Users/Andre/06. Obsidian/Clientes/01 Clientes/${NOME}/Relatorios`;
const CENTRAL = `C:/Users/Andre/06. Obsidian/Clientes/01 Clientes/${NOME}/${NOME}.md`;
const antes = new Set(existsSync(REL) ? readdirSync(REL) : []);
const centralAntes = readFileSync(CENTRAL, "utf8");
const db = await conectar();
const nav = await chromium.launch({ executablePath: CHROME });
let ok = false;
try {
  for (const seg of ["2026-11-16", "2026-11-23"]) await db.query("insert into relatorios_semana(cliente_id, semana, descricao) values($1,$2,'[TESTE] semana de teste') on conflict do nothing", [ID, seg]);
  await db.query("insert into relatorios_gerados(cliente_id, texto, ini, fim, plataformas) values($1,'[TESTE] texto do relatório','2026-11-18','2026-11-24','{google}') on conflict (cliente_id) do update set criado_em=now()", [ID]);
  const p = await (await nav.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await abrirEstavel(p, "http://localhost:5178/relatorios", 6000);
  const botao = p.getByRole("button", { name: /Gravar no Obsidian/ });
  await botao.waitFor({ timeout: 30000 });
  console.log("botão habilitado:", await botao.isEnabled());
  await botao.click();
  await p.waitForTimeout(4000);
  console.log("toast:", (await p.locator("[data-sonner-toast]").allInnerTexts()).join(" | "));
  const fila = (await db.query("select cliente_nome, plataforma, nome, status from relatorios_gravacoes where cliente_id=$1", [ID])).rows;
  console.log("fila:", JSON.stringify(fila));
  await p.screenshot({ path: "prints/gravar-obsidian.png" });
  execFileSync(process.execPath, ["../vault-agent/vault-agent.mjs"], { stdio: "inherit" });
  console.log("após agente:", JSON.stringify((await db.query("select plataforma, status, erro from relatorios_gravacoes where cliente_id=$1", [ID])).rows));
  for (const f of readdirSync(REL).filter((f) => !antes.has(f))) console.log("NOTA NOVA:", f, "\n" + readFileSync(join(REL, f), "utf8").slice(0, 1400));
  ok = true;
} finally {
  for (const f of readdirSync(REL).filter((f) => !antes.has(f))) rmSync(join(REL, f));
  (await import("node:fs")).writeFileSync(CENTRAL, centralAntes);
  await db.query("delete from relatorios_gravacoes where cliente_id=$1", [ID]);
  await db.query("delete from relatorios_gerados where cliente_id=$1", [ID]);
  await db.query("delete from relatorios_semana where cliente_id=$1 and descricao='[TESTE] semana de teste'", [ID]);
  await db.end(); await nav.close();
  console.log(ok ? "limpo" : "limpo (com falha)");
}
