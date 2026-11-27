// Agente local: grava no vault do Obsidian as notas de relatório enfileiradas em relatorios_gravacoes.
// Uso: node vault-agent.mjs         (uma rodada: grava tudo que está pendente e sai; a tarefa agendada chama a cada 1 min)
//      node vault-agent.mjs doctor  (confere caminho, escrita, banco e fila)
// Config opcional: %USERPROFILE%\.gestao\vault-agent.json { "vault": "C:\\Users\\Andre\\06. Obsidian\\Clientes" }
// Banco: mesma conexão de tools/migracao (db.json). ponytail: conexão direta no banco, só o Windows; o Mac precisaria de função na nuvem.
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { conectar, PASTA_SEGREDOS } from "../migracao/conexao.mjs";

const nfc = (s) => String(s).normalize("NFC").toLowerCase().trim();
const hoje = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());

export function lerVault() {
  const f = join(PASTA_SEGREDOS, "vault-agent.json");
  const cfg = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
  return cfg.vault || join(process.env.USERPROFILE || process.env.HOME, "06. Obsidian", "Clientes");
}

const campo = (txt, k) => (txt.match(new RegExp(`^${k}:[ \\t]*(.*)$`, "m")) ?? [])[1]?.trim().replace(/^"|"$/g, "") ?? "";

/** Pasta do cliente: nome exato ou alias da nota central. "CIOP (Yule Caminha)" também tenta "CIOP". */
export function acharPasta(vault, nome) {
  const base = join(vault, "01 Clientes");
  const dirs = readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const alvos = [...new Set([nfc(nome), nfc(String(nome).replace(/\s*\([^)]*\)\s*$/, ""))])];
  const exata = dirs.find((d) => alvos.includes(nfc(d)));
  if (exata) return exata;
  for (const d of dirs) {
    const central = join(base, d, `${d}.md`);
    if (!existsSync(central)) continue;
    // aliases vem com ou sem aspas: [CIOP, Yule] ou ["Idelson", "Dr Gadioli"]
    const al = campo(readFileSync(central, "utf8"), "aliases").replace(/^\[|\]$/g, "").split(",").map((s) => nfc(s.trim().replace(/^["']|["']$/g, "")));
    if (alvos.some((a) => al.includes(a))) return d;
  }
  return null;
}

/** Relatório anterior: mesma plataforma, maior periodo_fim antes do início. */
export function acharAnterior(pastaRel, plataforma, inicio) {
  let melhor = null;
  if (!existsSync(pastaRel)) return null;
  for (const f of readdirSync(pastaRel)) {
    if (!f.endsWith(".md")) continue;
    const t = readFileSync(join(pastaRel, f), "utf8");
    if (campo(t, "tipo") !== "relatorio" || nfc(campo(t, "plataforma")) !== nfc(plataforma)) continue;
    const fim = campo(t, "periodo_fim");
    if (fim && fim < inicio && (!melhor || fim > melhor.fim)) melhor = { fim, nome: f.slice(0, -3) };
  }
  return melhor?.nome ?? null;
}

/** Acrescenta o link na seção "### Relatórios" da nota central e atualiza atualizado_em. */
export function atualizarCentral(arquivo, nomeNota, data) {
  if (!existsSync(arquivo)) return false;
  let t = readFileSync(arquivo, "utf8");
  const link = `- [[${nomeNota}]]`;
  if (!t.includes(link)) {
    t = t.replace(/^- Nenhum relatório registrado\r?\n?/m, "");
    if (/^### Relatórios[ \t]*$/m.test(t)) {
      t = t.replace(/^(### Relatórios[ \t]*\r?\n)((?:- .*\r?\n?)*)/m, (_, h, itens) => `${h}${itens && !itens.endsWith("\n") ? itens + "\n" : itens}${link}\n`);
    } else t = `${t.replace(/\s*$/, "\n")}\n### Relatórios\n${link}\n`;
  }
  if (/^atualizado_em:/m.test(t)) t = t.replace(/^atualizado_em:.*$/m, `atualizado_em: ${data}`);
  writeFileSync(arquivo, t);
  return true;
}

/** Grava uma nota. Devolve "gravado" ou "ja_existia"; lança Error com a causa. */
export function gravar(vault, g) {
  const pasta = acharPasta(vault, g.cliente_nome);
  if (!pasta) throw new Error(`Cliente "${g.cliente_nome}" não existe no vault (01 Clientes). Crie a pasta antes.`);
  const rel = join(vault, "01 Clientes", pasta, "Relatorios");
  mkdirSync(rel, { recursive: true });
  const nome = g.nome.replaceAll("{{CLIENTE}}", pasta).replace(/[\\/:*?"<>|]/g, "-"); // nunca sai da pasta Relatorios
  const destino = join(rel, `${nome}.md`);
  if (existsSync(destino)) return "ja_existia";
  const ant = acharAnterior(rel, g.plataforma, g.inicio);
  const conteudo = g.conteudo
    .replaceAll("{{CLIENTE}}", pasta)
    .replace(/^\{\{ANTERIOR_LINHA\}\}\r?\n/m, ant ? `Anterior: [[${ant}]]\n` : "")
    .replaceAll("{{ANTERIOR}}", ant ? `[[${ant}]]` : "");
  const tmp = join(rel, `.${nome}.tmp`);
  writeFileSync(tmp, conteudo);
  renameSync(tmp, destino);
  if (readFileSync(destino, "utf8") !== conteudo) { rmSync(destino); throw new Error("Conferência falhou: o arquivo gravado difere do esperado."); }
  atualizarCentral(join(vault, "01 Clientes", pasta, `${pasta}.md`), nome, hoje());
  return "gravado";
}

const CLAIM = `update public.relatorios_gravacoes set status='gravando', lease_ate=now()+interval '10 minutes'
  where id=(select id from public.relatorios_gravacoes where status='pendente' or (status='gravando' and lease_ate<now())
            order by criado_em limit 1 for update skip locked) returning *`;

async function rodada() {
  const vault = lerVault();
  const db = await conectar();
  let n = 0;
  try {
    for (;;) {
      const { rows } = await db.query(CLAIM);
      if (!rows.length) break;
      const g = rows[0];
      const dia = (d) => (d instanceof Date ? new Intl.DateTimeFormat("sv-SE", { timeZone: "UTC" }).format(d) : String(d).slice(0, 10));
      try {
        const st = gravar(vault, { ...g, inicio: dia(g.inicio) });
        await db.query("update public.relatorios_gravacoes set status=$2, erro=null, gravado_em=now(), lease_ate=null where id=$1", [g.id, st]);
      } catch (e) {
        await db.query("update public.relatorios_gravacoes set status='erro', erro=$2, lease_ate=null where id=$1", [g.id, String(e.message).slice(0, 500)]);
      }
      n++;
    }
  } finally { await db.end(); }
  if (n) console.log(`${new Date().toISOString()} processadas: ${n}`);
}

async function doctor() {
  const vault = lerVault();
  const ok = (c, m) => console.log(`${c ? "OK   " : "FALHA"} ${m}`);
  ok(true, `Node ${process.version}`);
  ok(existsSync(join(vault, "01 Clientes")), `vault: ${vault}`);
  try { const p = join(vault, ".vault-agent-teste"); writeFileSync(p, "x"); rmSync(p); ok(true, "escrita no vault"); } catch (e) { ok(false, `escrita: ${e.message}`); }
  try {
    const db = await conectar();
    const { rows } = await db.query("select status, count(*)::int n from public.relatorios_gravacoes group by 1");
    await db.end();
    ok(true, `banco; fila: ${rows.map((r) => `${r.status}=${r.n}`).join(", ") || "vazia"}`);
  } catch (e) { ok(false, `banco: ${e.message}`); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  (process.argv[2] === "doctor" ? doctor() : rodada()).catch((e) => { console.error(e.message); process.exit(1); });
}
