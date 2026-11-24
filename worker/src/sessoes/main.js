// Exportador de sessões: lê os cookies do perfil do Chromium (volume do serviço `chromium`, só leitura),
// separa por rede e grava /cookies/<rede>.txt (formato Netscape) de forma atômica.
// Se o cookie de login de uma rede sumiu, NÃO sobrescreve o último arquivo bom e marca a rede como caída.
import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const rodar = promisify(execFile);

// dominios: de quais domínios o yt-dlp/gallery-dl precisa; login: basta UM destes cookies para a sessão valer
export const REDES = {
  youtube: { dominios: ["youtube.com", "google.com"], login: ["LOGIN_INFO", "SAPISID"] },
  instagram: { dominios: ["instagram.com"], login: ["sessionid"] },
  facebook: { dominios: ["facebook.com"], login: ["c_user", "xs"] },
  tiktok: { dominios: ["tiktok.com"], login: ["sessionid"] },
};

const CABECALHO = "# Netscape HTTP Cookie File\n";

/** Linhas de cookie do arquivo Netscape: { dominio, nome, valor, expira, linha }. Ignora comentários. */
export function lerCookies(texto) {
  const saida = [];
  for (const linha of texto.split(/\r?\n/)) {
    const bruta = linha.replace(/^#HttpOnly_/, "");
    if (!bruta || bruta.startsWith("#")) continue;
    const c = bruta.split("\t");
    if (c.length < 7) continue;
    saida.push({ dominio: c[0].replace(/^\./, "").toLowerCase(), expira: Number(c[4]), nome: c[5], valor: c[6], linha });
  }
  return saida;
}

const doDominio = (c, dominios) => dominios.some((d) => c.dominio === d || c.dominio.endsWith("." + d));

/** Cookies de uma rede + se o login está presente e não vencido. `agora` em segundos (para teste). */
export function separar(cookies, rede, agora = Date.now() / 1000) {
  const { dominios, login } = REDES[rede];
  const meus = cookies.filter((c) => doDominio(c, dominios));
  const logado = meus.some((c) => login.includes(c.nome) && c.valor && (c.expira === 0 || c.expira > agora));
  return { logado, texto: CABECALHO + meus.map((c) => c.linha).join("\n") + "\n", total: meus.length };
}

/** Pede ao yt-dlp para exportar todos os cookies do perfil (ele decifra o banco do Chromium). */
async function exportarPerfil(perfil, destino) {
  await rodar("yt-dlp", ["--cookies-from-browser", `chromium:${perfil}`, "--cookies", destino, "--skip-download", "--simulate", "--no-warnings", "https://example.com/"], { timeout: 60_000 }).catch(() => {});
  return readFile(destino, "utf8");
}

async function gravarAtomico(caminho, texto) {
  await writeFile(caminho + ".tmp", texto, { mode: 0o644 });
  await rename(caminho + ".tmp", caminho);
}

/** Mensagens a enviar quando o estado de uma rede muda (só transições; primeira leitura não avisa). */
export function mudancas(previo, atual, link) {
  const msgs = [];
  for (const [rede, e] of Object.entries(atual)) {
    const p = previo?.[rede];
    if (!p) continue;
    if (p.logado && !e.logado) msgs.push(`Sessão do ${rede} CAIU (login sumiu). Entre de novo em ${link}`);
    if (!p.logado && e.logado) msgs.push(`Sessão do ${rede} voltou.`);
    if (p.teste?.ok !== false && e.teste?.ok === false) msgs.push(`Teste diário do ${rede} FALHOU: ${e.teste.erro}. Confira em ${link}`);
    if (p.teste?.ok === false && e.teste?.ok) msgs.push(`Teste diário do ${rede} voltou a passar.`);
  }
  return msgs;
}

/** Teste real: o yt-dlp consegue ler um link público da rede usando o cookie exportado? */
async function testar(rede, url, arquivo) {
  try {
    await rodar("yt-dlp", ["--cookies", arquivo, "--simulate", "--no-warnings", "--js-runtimes", "node", url], { timeout: 90_000 });
    return { ok: true, em: new Date().toISOString() };
  } catch (e) {
    const erro = String(e.stderr || e.message).split(/\r?\n/).filter((l) => /ERROR/.test(l)).pop() || e.message;
    return { ok: false, erro: erro.slice(0, 160), em: new Date().toISOString() };
  }
}

async function avisar(texto) {
  const { EVOLUTION_URL, EVOLUTION_KEY, EVOLUTION_INSTANCE, ALERTA_GRUPO } = process.env;
  if (!EVOLUTION_URL || !EVOLUTION_KEY || !ALERTA_GRUPO) return console.log("alerta (sem Evolution configurada):", texto);
  const r = await fetch(`${EVOLUTION_URL}/message/sendText/${encodeURIComponent(EVOLUTION_INSTANCE)}`, {
    method: "POST",
    headers: { apikey: EVOLUTION_KEY, "content-type": "application/json" },
    body: JSON.stringify({ number: ALERTA_GRUPO, text: `[SESSÕES] ${texto}`, linkPreview: false }),
  });
  if (!r.ok) console.error("alerta falhou:", r.status);
}

export async function ciclo({ perfil, saida, tmp, testes = {}, link = "", enviar = avisar }) {
  const texto = await exportarPerfil(perfil, tmp);
  const cookies = lerCookies(texto);
  const previo = await readFile(`${saida}/estado.json`, "utf8").then(JSON.parse).catch(() => null);
  const estado = {};
  for (const rede of Object.keys(REDES)) {
    const { logado, texto: arquivo, total } = separar(cookies, rede);
    if (logado) await gravarAtomico(`${saida}/${rede}.txt`, arquivo);
    estado[rede] = { logado, cookies: total, em: new Date().toISOString(), teste: previo?.[rede]?.teste };
    // Teste real uma vez a cada 24 h, só para redes com link de teste e sessão válida
    const t = estado[rede].teste;
    if (logado && testes[rede] && (!t || Date.now() - Date.parse(t.em) > 86_400_000)) {
      estado[rede].teste = await testar(rede, testes[rede], `${saida}/${rede}.txt`);
    }
  }
  await gravarAtomico(`${saida}/estado.json`, JSON.stringify(estado, null, 1));
  for (const m of mudancas(previo, estado, link)) await enviar(m).catch((e) => console.error("alerta falhou:", e.message));
  return estado;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const perfil = process.env.PERFIL || "/perfil/.config/chromium";
  const saida = process.env.SAIDA || "/cookies";
  const intervalo = Number(process.env.INTERVALO_MS || 600_000);
  await mkdir(saida, { recursive: true });
  for (;;) {
    try {
      console.log(JSON.stringify(await ciclo({ perfil, saida, tmp: "/tmp/jar.txt", testes: JSON.parse(process.env.TESTES || "{}"), link: process.env.LINK || "" })));
    } catch (e) {
      console.error("ciclo falhou:", e.message);
    }
    await new Promise((r) => setTimeout(r, intervalo));
  }
}
