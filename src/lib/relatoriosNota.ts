// Nota do relatório para o vault do Obsidian (formato de "99 Sistema/Regras.md", seção Relatórios semanais). Pura: sem banco, sem arquivo.
// O agente local (tools/vault-agent) troca os marcadores {{CLIENTE}} (nome da pasta no vault), {{ANTERIOR}} e {{ANTERIOR_LINHA}} (relatório anterior).
import { ALCANCE, METRICAS, NOME_REDE, RESULTADO, calcular, consolidar, formatar, nomeTipo, variacao, type Base, type Rede } from "./relatoriosCalculo.ts";
import type { EntradaRelatorio, PlataformaRel } from "./relatoriosFormato.ts";

export interface NotaVault { plataforma: Rede; nome: string; inicio: string; fim: string; conteudo: string; totais: Record<string, number | null> }

const pct = (p: number | null) => (p === null ? "-" : Math.round(Math.abs(p)) === 0 ? "0%" : `${p < 0 ? "-" : "+"}${Math.round(Math.abs(p))}%`);
const soma = (bs: Base[], k: string) => bs.reduce((s, b) => s + (b[k] ?? 0), 0);
const tem = (bs: Base[], k: string) => bs.some((b) => b[k] !== undefined);

/** Linha [métrica, valor, variação] ou null quando a campanha não tem o dado. */
function linha(rede: Rede, nome: string, atual: Base, anterior: Base | null): string[] | null {
  const def = METRICAS[rede][nome];
  if (!def) return null;
  const a = calcular(def, atual);
  if (a.faltando) return null;
  const mudou = atual.resultado_tipo !== undefined && anterior?.resultado_tipo !== undefined && atual.resultado_tipo !== anterior.resultado_tipo;
  const ant = anterior && atual.resultado_tipo !== undefined ? { ...anterior, resultado_tipo: atual.resultado_tipo } : anterior;
  const b = ant && !(mudou && (nome === "Resultado" || nome === "Custo por resultado")) ? calcular(def, ant) : null;
  let rotulo = nome;
  if (nome === "Resultado" && atual.resultado_tipo !== undefined) rotulo = `Resultado (${nomeTipo(atual.resultado_tipo)})`;
  if (nome === "Custo por resultado" && atual.resultado_tipo === ALCANCE) rotulo = "Custo por 1.000 contas alcançadas";
  return [rotulo, formatar(a.v, def.fmt), pct(variacao(a.v, b && !b.faltando ? b.v : null))];
}
const tabela = (linhas: (string[] | null)[]) => ["| Métrica | Valor | Var. |", "|---|---|---|", ...linhas.filter((l): l is string[] => !!l).map((l) => `| ${l.join(" | ")} |`)];

/** Totais: só o que soma. Alcance e frequência não somam entre campanhas; resultado vira uma linha por tipo (compra, conversa, alcance...). */
function totais(p: PlataformaRel): string[] {
  const at = p.campanhas.map((c) => c.atual);
  const an = [...p.campanhas.map((c) => c.anterior).filter((b): b is Base => !!b), ...(p.anteriorExtra ?? [])];
  const temAnt = an.length > 0;
  const ls: (string[] | null)[] = [];
  for (const m of p.metricas) {
    const def = METRICAS[p.rede][m];
    if (!def || def.chave === "alcance" || def.chave === "frequencia" || def.chave === "orcamento" || def.chave === "parcela_impressoes") continue;
    if ([def.chave, def.num, def.den].includes("resultados")) continue; // por tipo, abaixo
    ls.push(linha(p.rede, m, consolidar(at), temAnt ? consolidar(an) : null));
  }
  const tipos = [...new Set(at.map((b) => b.resultado_tipo))];
  for (const t of tipos) {
    const doTipo = at.filter((b) => b.resultado_tipo === t), antTipo = an.filter((b) => b.resultado_tipo === t);
    const rotulo = tipos.length > 1 || t === ALCANCE ? ` (${nomeTipo(t)})` : "";
    for (const m of ["Resultado", "Custo por resultado"]) {
      if (!p.metricas.includes(m)) continue;
      const l = linha(p.rede, m, consolidar(doTipo), antTipo.length ? consolidar(antTipo) : null);
      if (l) ls.push(rotulo && !l[0].startsWith("Custo por 1.000") ? [`${m}${rotulo}`, l[1], l[2]] : l); // com mais de um tipo, o custo também diz de qual resultado é
    }
  }
  return tabela(ls);
}

const num = (v: number | null) => (v === null ? "" : String(Math.round(v * 100) / 100));
function totaisFront(p: PlataformaRel): Record<string, number | null> {
  const at = p.campanhas.map((c) => c.atual);
  const res = (tipo: number) => { const x = at.filter((b) => b.resultado_tipo === tipo); return x.length ? soma(x, RESULTADO[p.rede]) : null; };
  const s = (k: string) => (tem(at, k) ? soma(at, k) : null);
  return {
    investimento: s("investimento"), impressoes: s("impressoes"), alcance: null, cliques: s("cliques"), leads: s("leads"),
    conversas: p.rede === "meta" ? res(4) : null, compras: p.rede === "meta" ? res(3) : null, valor_conversao: s("valor_conversao"),
    conversoes: p.rede === "google" ? s("conversoes") : null, visitas_perfil: s("visitas_perfil"), seguidores: s("seguidores"),
  };
}

const semAspas = (t: string) => t.replace(/"/g, "'");
const bullets = (t: string) => t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((s) => `- ${s.replace(/^[-•]\s*/, "")}`);
const iso = (d: string) => d.slice(0, 10);

/** Uma nota por plataforma. `texto` é o relatório enviado ao cliente (o salvo, com as edições e a IA); `hoje` vira enviado_em. */
export function montarNotas(e: EntradaRelatorio, texto: string, hoje: string): NotaVault[] {
  return e.plataformas.map((p) => {
    const nomeRede = NOME_REDE[p.rede];
    const t = totaisFront(p);
    const front = [
      "---", "tipo: relatorio", 'cliente: "[[{{CLIENTE}}]]"', `plataforma: "${nomeRede}"`, `periodo_inicio: ${iso(e.ini)}`, `periodo_fim: ${iso(e.fim)}`,
      `enviado_em: ${hoje}`, 'relatorio_anterior: "{{ANTERIOR}}"', ...Object.entries(t).map(([k, v]) => `${k}: ${num(v)}`), "node_size: 6", "---",
    ];
    const corpo = [
      "", `[[{{CLIENTE}}]] | ${nomeRede} | ${iso(e.ini)} a ${iso(e.fim)}`, "{{ANTERIOR_LINHA}}", "",
      "## Totais da semana", ...totais(p), "", "## Campanhas",
    ];
    for (const c of p.campanhas) {
      corpo.push(`### ${semAspas(c.nome)}${c.desativada ? " (desativada)" : ""}`, ...tabela(p.metricas.map((m) => linha(p.rede, m, c.atual, c.anterior))), "");
    }
    const ctx = bullets(e.semana);
    corpo.push("## Contexto da semana", ...(ctx.length ? ctx : ["- Sem contexto registrado"]), "");
    const passos = (e.recomendacoes?.length ? e.recomendacoes : e.acoes).map((a) => a.trim()).filter(Boolean);
    if (passos.length) corpo.push("## Próximos passos", ...passos.map((a) => `- ${a}`), ...(e.fechamento?.trim() ? ["", e.fechamento.trim()] : []), "");
    const cerca = texto.includes("```") ? "````" : "```";
    corpo.push("## Relatório enviado", `${cerca}text`, texto, cerca, "");
    return {
      plataforma: p.rede, nome: `${iso(e.ini)} Relatório ${nomeRede} ({{CLIENTE}})`, inicio: iso(e.ini), fim: iso(e.fim),
      conteudo: [...front, ...corpo].join("\n"), totais: t,
    };
  });
}
