// Subaba Mensagens: anexos (foto, vídeo, áudio, documento) no envio e no agendamento. TESTE REAL: manda para o grupo de teste e o contato do André.
// Usa dois clientes "[TESTE] Anexos grupo" e "[TESTE] Anexos contato" (ligados ao grupo "teste de relatorios" e ao contato do André) e confere no banco e na Evolution.
// Uso (a partir de tools/auditoria-mobile; o R2 só libera CORS para o domínio de produção, então rode contra o site publicado): npm run teste -- testar-atendimento-anexos.mjs <pastaDeArquivos>
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { CHROME, abrirEstavel } from "./rotas.mjs";
import { conectar } from "../migracao/conexao.mjs";

const SITE = process.env.SITE || "https://gestao.andrelopes.digital";
const PASTA = process.argv[2];
const SAIDA = process.argv[3] || "prints/atendimento-anexos";
mkdirSync(SAIDA, { recursive: true });
const arq = (n) => { const p = join(PASTA, n); if (!existsSync(p)) throw new Error("falta " + p); return p; };
const A = { jpg: arq("foto.jpg"), png: arq("imagem.png"), mp4: arq("video.mp4"), mp3: arq("audio.mp3"), pdf: arq("doc.pdf") };
const env = Object.fromEntries(readFileSync(homedir() + "/.gestao/evolution.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const GRUPO = "120363416123057259@g.us", CONTATO = "556182636628@s.whatsapp.net";

let falhou = false;
const ok = (c, m) => { console.log(c ? "ok   " : "FALHA", m); if (!c) falhou = true; };
const db = await conectar();
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const marca = new Date().toISOString().slice(11, 19);

async function esperarEstado(cliente, alvo, ate = 300_000, trecho = marca) {
  const fim = Date.now() + ate;
  while (Date.now() < fim) {
    const { rows } = await db.query("select estado, erro, anexos from atendimento_sugestoes where cliente=$1 and texto like $2 order by criado_em desc limit 1", [cliente, `%${trecho}%`]);
    if (rows[0] && alvo.includes(rows[0].estado)) return rows[0];
    await dorme(4000);
  }
  return null;
}
async function tiposNaEvolution(jid, desde) {
  const r = await fetch(`${env.EVOLUTION_URL}/chat/findMessages/${env.EVOLUTION_INSTANCE}`, { method: "POST", headers: { apikey: env.EVOLUTION_INSTANCE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ where: { key: { remoteJid: jid, fromMe: true } }, limit: 30 }) });
  const j = await r.json();
  const lista = (j.messages?.records ?? j.records ?? j).filter?.((m) => m.messageTimestamp >= desde) ?? [];
  return lista.map((m) => ({ tipo: m.messageType, ptt: m.message?.audioMessage?.ptt, nome: m.message?.documentMessage?.fileName ?? m.message?.documentWithCaptionMessage?.message?.documentMessage?.fileName, legenda: m.message?.imageMessage?.caption ?? m.message?.videoMessage?.caption ?? m.message?.documentMessage?.caption ?? m.message?.documentWithCaptionMessage?.message?.documentMessage?.caption }));
}

const nav = await chromium.launch({ executablePath: CHROME, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
for (const [nome, tela] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]]) {
  const p = await nav.newPage({ viewport: tela, permissions: ["microphone"] });
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  await abrirEstavel(p, SITE + "/atendimento");
  await p.getByRole("heading", { name: "Atendimento" }).waitFor({ timeout: 60_000 });
  await p.getByRole("button", { name: /^Mensagens/ }).click();
  await p.getByPlaceholder("Buscar cliente, grupo ou contato...").fill("[TESTE] Anexos");
  await p.waitForTimeout(1500);
  const cartao = (n) => p.locator("div.rounded-lg.border").filter({ hasText: n }).first();
  const dlg = p.getByRole("dialog");
  const t0 = Math.floor(Date.now() / 1000) - 5;

  if (nome === "desktop") {
    // ---- grupo: envio imediato com os 5 tipos
    await cartao("[TESTE] Anexos grupo").getByRole("button", { name: "Enviar" }).click();
    await dlg.getByLabel("Texto da mensagem").fill(`Teste de anexos ${marca} (grupo)`);
    await dlg.locator('input[type=file]').setInputFiles([A.jpg, A.png, A.mp4, A.mp3, A.pdf]);
    const linhas = dlg.locator("li");
    ok(await linhas.count() === 5, `${nome}: 5 arquivos na lista`);
    ok(/Foto/.test(await linhas.nth(0).innerText()), `${nome}: jpg sai como Foto`);
    ok(/Vídeo/.test(await linhas.nth(2).innerText()), `${nome}: mp4 sai como Vídeo`);
    ok(/Áudio gravado na hora/.test(await linhas.nth(3).innerText()), `${nome}: mp3 sai como áudio gravado`);
    ok(/Documento/.test(await linhas.nth(4).innerText()) && await linhas.nth(4).getByRole("checkbox").count() === 0, `${nome}: pdf é Documento, sem opção de trocar`);
    await linhas.nth(1).getByRole("checkbox").click(); // png como documento
    ok(/Documento/.test(await linhas.nth(1).innerText()), `${nome}: png marcado como documento`);
    await p.screenshot({ path: `${SAIDA}/${nome}-dialogo.png` });
    await dlg.getByRole("button", { name: "Enviar agora" }).click();
    const r = await esperarEstado("[TESTE] Anexos grupo", ["enviada", "falhou"]);
    ok(r?.estado === "enviada", `${nome}: grupo enviada (${r?.estado} ${r?.erro ?? ""})`);
    await dorme(3000);
    const msgs = await tiposNaEvolution(GRUPO, t0);
    console.log("     grupo na Evolution:", JSON.stringify(msgs));
    const tipos = msgs.map((m) => m.tipo);
    ok(tipos.includes("imageMessage") && tipos.includes("videoMessage") && tipos.includes("audioMessage") && tipos.filter((t) => t === "documentMessage" || t === "documentWithCaptionMessage").length >= 2, `${nome}: chegaram foto, vídeo, áudio e 2 documentos`);
    ok(msgs.some((m) => m.tipo === "audioMessage" && m.ptt === true), `${nome}: áudio chegou como mensagem de voz`);
    ok(msgs.some((m) => (m.legenda ?? "").includes(`Teste de anexos ${marca}`)), `${nome}: texto foi de legenda`);
    const { rows } = await db.query("select count(*) n from atendimento_sugestoes where estado in ('pendente','agendada','enviando','falhou') and anexos <> '[]'::jsonb and cliente like '[TESTE]%'");
    ok(Number(rows[0].n) === 0, `${nome}: nada pendente com anexo`);

    // ---- clipe do cartão do contato: imagem escolhida pelo menu, envio imediato com o rascunho do cartão
    const t1 = Math.floor(Date.now() / 1000) - 5;
    await cartao("[TESTE] Anexos contato").getByLabel("Mensagem para [TESTE] Anexos contato").fill(`Clipe ${marca}`);
    await cartao("[TESTE] Anexos contato").getByRole("button", { name: /Anexar arquivo para/ }).click();
    for (const item of ["Áudio", "Gravar áudio", "Imagem", "Vídeo", "Arquivo"]) ok(await p.getByRole("menuitem", { name: item, exact: true }).count() === 1, `${nome}: menu do clipe tem ${item}`);
    await p.screenshot({ path: `${SAIDA}/${nome}-menu-clipe.png` });
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.getByRole("menuitem", { name: "Imagem" }).click()]);
    ok(await fc.element().evaluate((e) => e.accept) === "image/*", `${nome}: seletor abre só com imagens`);
    await fc.setFiles(A.jpg);
    await dlg.getByLabel("Texto da mensagem").waitFor();
    ok(await dlg.getByLabel("Texto da mensagem").inputValue() === `Clipe ${marca}`, `${nome}: rascunho do cartão foi para o diálogo`);
    ok(await dlg.locator("li").count() === 1 && /Foto/.test(await dlg.locator("li").first().innerText()), `${nome}: diálogo abriu com a foto escolhida`);
    await dlg.getByRole("button", { name: "Enviar agora" }).click();
    const rc = await esperarEstado("[TESTE] Anexos contato", ["enviada", "falhou"], 300_000, `Clipe ${marca}`);
    ok(rc?.estado === "enviada", `${nome}: clipe enviou imediato (${rc?.estado} ${rc?.erro ?? ""})`);
    await dorme(3000);
    const m1 = await tiposNaEvolution(CONTATO, t1);
    console.log("     clipe na Evolution:", JSON.stringify(m1));
    ok(m1.some((m) => m.tipo === "imageMessage" && (m.legenda ?? "").includes(`Clipe ${marca}`)), `${nome}: chegou foto com o texto do cartão`);

    // ---- gravar áudio pelo clipe: grava 2 s, o envio fica travado enquanto grava
    const t2 = Math.floor(Date.now() / 1000) - 5;
    await cartao("[TESTE] Anexos contato").getByRole("button", { name: /Anexar arquivo para/ }).click();
    await p.getByRole("menuitem", { name: "Gravar áudio" }).click();
    await p.getByRole("status", { name: "Gravando áudio" }).waitFor({ timeout: 15_000 });
    ok(true, `${nome}: começou a gravar sozinho ao abrir`);
    ok(await dlg.getByRole("button", { name: "Enviar agora" }).isDisabled(), `${nome}: envio travado enquanto grava`);
    await p.waitForTimeout(2200);
    await p.screenshot({ path: `${SAIDA}/${nome}-gravando.png` });
    await dlg.getByRole("button", { name: "Parar" }).click();
    await dlg.locator("li").first().waitFor();
    ok(/audio-gravado/.test(await dlg.locator("li").first().innerText()) && /Áudio gravado na hora/.test(await dlg.locator("li").first().innerText()), `${nome}: gravação virou anexo de áudio`);
    await dlg.getByLabel("Texto da mensagem").fill(`Gravado ${marca}`);
    await dlg.getByRole("button", { name: "Enviar agora" }).click();
    const rg = await esperarEstado("[TESTE] Anexos contato", ["enviada", "falhou"], 300_000, `Gravado ${marca}`);
    ok(rg?.estado === "enviada" && rg.anexos?.[0]?.mime?.startsWith("audio/"), `${nome}: áudio gravado enviado (${rg?.estado} ${rg?.erro ?? ""})`);
    await dorme(3000);
    const m2 = await tiposNaEvolution(CONTATO, t2);
    console.log("     gravação na Evolution:", JSON.stringify(m2));
    ok(m2.some((m) => m.tipo === "audioMessage" && m.ptt === true), `${nome}: chegou como mensagem de voz`);
  } else {
    // ---- contato: agendar para daqui a 3 min, só áudio + foto como documento (sem texto)
    await cartao("[TESTE] Anexos contato").getByRole("button", { name: "Agendar" }).click();
    await dlg.getByLabel("Texto da mensagem").fill(`Teste agendado ${marca} (contato)`);
    await dlg.locator('input[type=file]').setInputFiles([A.mp3, A.jpg, A.mp4]);
    await dlg.locator("li").nth(1).getByRole("checkbox").click();
    await dlg.getByLabel("Mensagem de audio.mp3").fill(`Ouça ${marca}`);
    await dlg.getByLabel("Mensagem de foto.jpg").fill(`Foto doc ${marca}`);
    await dlg.getByLabel("Mensagem de video.mp4").fill(`Vídeo ${marca}`);
    const d = new Date(Date.now() + 3 * 60_000), z = (n) => String(n).padStart(2, "0");
    await dlg.getByLabel("Data e hora do envio").fill(`${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`);
    await p.screenshot({ path: `${SAIDA}/${nome}-dialogo.png` });
    await dlg.getByRole("button", { name: "Agendar", exact: true }).click();
    await p.getByText(/1 agendada/).waitFor({ timeout: 90_000 });
    ok(true, `${nome}: agendou com anexos`);
    const { rows } = await db.query("select estado, anexos from atendimento_sugestoes where cliente=$1 and texto like $2", ["[TESTE] Anexos contato", `%Teste agendado ${marca}%`]);
    ok(rows[0]?.estado === "agendada" && rows[0].anexos.length === 3 && rows[0].anexos[1].documento === true && rows[0].anexos[2].legenda === `Vídeo ${marca}`, `${nome}: gravou agendada com 3 anexos, jpg como documento e mensagem por arquivo`);
    const r = await esperarEstado("[TESTE] Anexos contato", ["enviada", "falhou"], 420_000, `Teste agendado ${marca}`);
    ok(r?.estado === "enviada", `${nome}: contato enviada no horário (${r?.estado} ${r?.erro ?? ""})`);
    await dorme(3000);
    const msgs = await tiposNaEvolution(CONTATO, t0);
    console.log("     contato na Evolution:", JSON.stringify(msgs));
    ok(msgs.some((m) => m.tipo === "audioMessage" && m.ptt === true) && msgs.some((m) => m.tipo.startsWith("document")), `${nome}: chegou áudio de voz e foto como documento`);
    ok(msgs.some((m) => m.tipo === "audioMessage" && m.ptt === true) && msgs.some((m) => m.tipo === "videoMessage" && m.legenda === `Vídeo ${marca}`) && msgs.some((m) => m.tipo.startsWith("document") && m.legenda === `Foto doc ${marca}`), `${nome}: cada arquivo chegou com a sua mensagem`);
    ok(msgs.some((m) => m.tipo === "conversation" || m.tipo === "extendedTextMessage"), `${nome}: mensagem do áudio chegou como texto logo depois`);
    ok(!msgs.some((m) => (m.legenda ?? "").includes(`Teste agendado ${marca}`)), `${nome}: com legenda própria, o texto principal não vira legenda`);
  }
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= tela.width, `${nome}: sem rolagem lateral`);
  ok(erros.length === 0, `${nome}: sem erro de página ${erros.join(" | ")}`);
  await p.close();
}
await nav.close();
await db.end();
process.exit(falhou ? 1 : 0);
