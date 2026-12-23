// Subaba Clientes (e etiqueta da subaba Mensagens): alterar horário e cancelar mensagens agendadas.
// Cria 2 mensagens avulsas para o cliente "[TESTE] Entregas" (contato do André) daqui a ~40 dias, muda o horário e cancela pela tela.
// Nada chega a sair: o horário é sempre futuro e tudo é cancelado no fim. Uso: SITE=http://127.0.0.1:5199 node --import ./sessao-teste.mjs testar-atendimento-reagendar.mjs
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";

const env = Object.fromEntries(readFileSync(fileURLToPath(new URL("../../.env", import.meta.url)), "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const SB = env.VITE_SUPABASE_URL, PUB = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const CLIENTE = "[TESTE] Entregas"; // ligado ao contato "André Lopes - API"
const SAIDA = process.argv[2] || "prints/atendimento-reagendar";
mkdirSync(SAIDA, { recursive: true });
const nav = await chromium.launch({ executablePath: CHROME });
let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const dia = (n, h, min = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, min, 0, 0); return d; };
const local = (d) => { const z = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
const T1 = dia(40, 10), T2 = new Date(T1.getTime() + 30_000), NOVO = dia(41, 15);

for (const [nome, tela] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const p = await (await nav.newContext({ viewport: tela })).newPage();
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  await abrirEstavel(p, SITE + "/atendimento", 4000);
  await p.getByRole("heading", { name: "Atendimento" }).waitFor({ timeout: 30_000 });
  // ajudantes dentro da página (usam a sessão do app)
  const api = (corpo) => p.evaluate(async ([c, SB]) => {
    const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
    const tok = JSON.parse(localStorage[k]).access_token;
    const r = await fetch(`${SB}/functions/v1/atendimento`, { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, body: JSON.stringify(c) });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  }, [corpo, SB]);
  const rest = (q) => p.evaluate(async ([q, SB, PUB]) => {
    const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
    const tok = JSON.parse(localStorage[k]).access_token;
    const r = await fetch(`${SB}/rest/v1/${q}`, { headers: { Authorization: `Bearer ${tok}`, apikey: PUB } });
    return r.json();
  }, [q, SB, PUB]);

  let ids = [];
  try {
    const cli = await rest(`clientes?select=id,nome&nome=eq.${encodeURIComponent(CLIENTE)}&arquivado=eq.false`);
    ok(cli.length === 1, `${nome}: cliente de teste existe`);
    const cid = cli[0].id;
    // limpa sobras
    const sobra = await rest(`atendimento_sugestoes?select=id&cliente_id=eq.${cid}&estado=eq.agendada&motivo=eq.Mensagem avulsa`);
    if (sobra.length) await api({ acao: "cancelar", ids: sobra.map((x) => x.id) });
    // 1ª e 2ª mensagem (horários diferentes: a 2ª sai 30 s depois da 1ª)
    const a = await api({ acao: "avulsa", clientes: [cid], texto: "[TESTE] reagendar 1", anexos: [], quando: T1.toISOString() });
    const b = await api({ acao: "avulsa", clientes: [cid], texto: "[TESTE] reagendar 2", anexos: [], quando: T2.toISOString() });
    ok(a.agendadas === 1 && b.agendadas === 1, `${nome}: duas mensagens de teste agendadas (${a.agendadas}, ${b.agendadas})`);
    const lin = await rest(`atendimento_sugestoes?select=id,texto,agendada_para,estado&cliente_id=eq.${cid}&estado=eq.agendada&motivo=eq.Mensagem avulsa&order=agendada_para`);
    ids = lin.map((x) => x.id);
    ok(lin.length === 2, `${nome}: 2 agendadas no banco`);

    // servidor: horário no passado é recusado; sem horário também
    const passado = await api({ acao: "reagendar", ids, quando: new Date(Date.now() - 3600_000).toISOString() });
    ok(passado.status === 400 && /passou/.test(passado.erro ?? ""), `${nome}: servidor recusa horário no passado (${passado.status})`);
    const semData = await api({ acao: "reagendar", ids, quando: null });
    ok(semData.status === 400, `${nome}: servidor recusa sem data (${semData.status})`);
    const igual = await rest(`atendimento_sugestoes?select=agendada_para&id=in.(${ids.join(",")})&order=agendada_para`);
    ok(igual.every((x, i) => new Date(x.agendada_para).getTime() === [T1, T2][i].getTime()), `${nome}: recusa não mexeu em nada`);

    // tela: subaba Clientes, filtro "Com mensagem agendada"
    await p.getByRole("button", { name: /^Clientes/ }).click();
    await p.getByRole("button", { name: /Com mensagem agendada/ }).click();
    await p.getByText(CLIENTE).first().waitFor({ timeout: 20_000 });
    const linha = p.locator("li", { hasText: CLIENTE }).first();
    const badge = linha.getByRole("button", { name: /Agendada:/ });
    ok(await badge.count() === 1, `${nome}: selo "Agendada:" na linha do cliente`);
    ok(/\(\+1\)/.test((await badge.textContent()) ?? ""), `${nome}: selo mostra (+1)`);
    await p.screenshot({ path: `${SAIDA}/${nome}-1-lista.png` });
    await badge.click();
    const dlg = p.getByRole("dialog");
    await dlg.getByText("reagendar 1").waitFor({ timeout: 15_000 });
    ok(await dlg.getByText("[TESTE] reagendar 2").count() === 1, `${nome}: janela lista as duas mensagens`);
    await p.screenshot({ path: `${SAIDA}/${nome}-2-janela.png` });

    // muda só a 2ª: desmarca a 1ª
    await dlg.getByLabel(/Marcar mensagem de/).first().click();
    await dlg.getByLabel("Novo horário de envio").fill(local(NOVO));
    await dlg.getByRole("button", { name: /^Alterar horário \(1\)/ }).click();
    await p.waitForTimeout(2500);
    let r = await rest(`atendimento_sugestoes?select=texto,agendada_para&id=in.(${ids.join(",")})&order=texto`);
    ok(new Date(r[0].agendada_para).getTime() === T1.getTime(), `${nome}: a 1ª não mudou`);
    ok(new Date(r[1].agendada_para).getTime() === NOVO.getTime(), `${nome}: a 2ª foi para o novo horário exato`);

    // muda as duas: a mais cedo (a 1ª, T1) vai para o novo e a outra mantém a distância (NOVO − T1 + ... )
    const NOVO2 = dia(42, 9);
    await dlg.getByLabel("Marcar todas").click();
    await dlg.getByLabel("Novo horário de envio").fill(local(NOVO2));
    await dlg.getByRole("button", { name: /^Alterar horário \(2\)/ }).click();
    await p.waitForTimeout(2500);
    r = await rest(`atendimento_sugestoes?select=texto,agendada_para&id=in.(${ids.join(",")})&order=texto`);
    const d1 = new Date(r[0].agendada_para).getTime(), d2 = new Date(r[1].agendada_para).getTime();
    ok(d1 === NOVO2.getTime() && d2 - d1 === NOVO.getTime() - T1.getTime(), `${nome}: as duas movidas mantendo a distância (${(d2 - d1) / 3600e3} h)`);

    // horário passado na tela: avisa e não grava
    await dlg.getByLabel("Novo horário de envio").fill(local(dia(-1, 9)));
    await dlg.getByRole("button", { name: /^Alterar horário \(2\)/ }).click();
    await p.getByText(/já passou/).first().waitFor({ timeout: 8000 });
    ok(true, `${nome}: tela avisa horário que já passou`);

    // cancelar com confirmação
    await dlg.getByRole("button", { name: /^Cancelar mensagens \(2\)/ }).click();
    await p.screenshot({ path: `${SAIDA}/${nome}-3-confirmar.png` });
    await dlg.getByRole("button", { name: "Voltar" }).click();
    r = await rest(`atendimento_sugestoes?select=estado&id=in.(${ids.join(",")})`);
    ok(r.every((x) => x.estado === "agendada"), `${nome}: "Voltar" não cancela`);
    await dlg.getByRole("button", { name: /^Cancelar mensagens \(2\)/ }).click();
    await dlg.getByRole("button", { name: "Sim, cancelar" }).click();
    await p.waitForTimeout(3000);
    r = await rest(`atendimento_sugestoes?select=estado&id=in.(${ids.join(",")})`);
    ok(r.every((x) => x.estado === "descartada"), `${nome}: as duas canceladas (${r.map((x) => x.estado)})`);
    ok(await p.getByRole("dialog").count() === 0, `${nome}: janela fecha quando não sobra nada`);
    ids = [];

    // etiqueta da subaba Mensagens abre a mesma janela
    const c = await api({ acao: "avulsa", clientes: [cid], texto: "[TESTE] reagendar 3", anexos: [], quando: T1.toISOString() });
    ok(c.agendadas === 1, `${nome}: mensagem 3 agendada`);
    ids = (await rest(`atendimento_sugestoes?select=id&cliente_id=eq.${cid}&estado=eq.agendada&motivo=eq.Mensagem avulsa`)).map((x) => x.id);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.getByRole("button", { name: /^Mensagens/ }).click();
    await p.getByPlaceholder("Buscar cliente, grupo ou contato...").fill("Entregas");
    const tag = p.getByText(/Mensagem agendada:/).first();
    await tag.waitFor({ timeout: 20_000 });
    await tag.click();
    await p.getByRole("dialog").getByText("reagendar 3").waitFor({ timeout: 15_000 });
    ok(true, `${nome}: etiqueta da subaba Mensagens abre a janela`);
    await p.screenshot({ path: `${SAIDA}/${nome}-4-mensagens.png` });
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
    ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  } catch (e) {
    ok(false, `${nome}: ${e.message.split("\n")[0]}`);
    await p.screenshot({ path: `${SAIDA}/${nome}-erro.png` }).catch(() => {});
  } finally {
    if (ids.length) await api({ acao: "cancelar", ids }).catch(() => {});
    await p.context().close();
  }
}
await nav.close();
console.log(falhou ? "COM FALHAS" : "TUDO OK");
process.exit(falhou ? 1 : 0);
