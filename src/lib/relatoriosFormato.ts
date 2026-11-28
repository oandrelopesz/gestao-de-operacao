// Monta o texto do relatório (formato do protótipo aprovado em 24/11/2026). Um bloco por campanha em cada plataforma.
import {
  ALCANCE, METRICAS, NOME_REDE, RESULTADO, calcular, nomeTipo, consolidar, formatar, textoVariacao, variacao, type Base, type Rede,
} from "./relatoriosCalculo.ts";
import { dd } from "./relatoriosPeriodo.ts";

/** Melhores anúncios da campanha por número de leads (só clientes com top_criativos). */
export interface Criativo { nome: string; investimento: number; leads: number }
export interface CampanhaRel { nome: string; atual: Base; anterior: Base | null; desativada?: boolean; criativos?: Criativo[] }
// anteriorExtra: campanhas sem bloco no período atual (sem dado ou desativada sem gasto) que contam no total do período anterior
export interface PlataformaRel { rede: Rede; metricas: string[]; campanhas: CampanhaRel[]; anteriorExtra?: Base[] }
export interface EntradaRelatorio {
  cliente: string; ini: string; fim: string; compIni: string; compFim: string;
  plataformas: PlataformaRel[]; semana: string; acoes: string[]; recomendacoes?: string[]; fechamento?: string;
}

const ICONE: Record<Rede, string> = { google: "🟢", meta: "🔵", tiktok: "⚫" };
const CURTO: Record<Rede, string> = { google: "Google", meta: "Meta", tiktok: "TikTok" };
const SEP = "——————————";

const lista = (itens: string[]) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`);
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);
const num = (n: number) => formatar(n, "int");
const brl = (n: number) => formatar(n, "brl");
const bullets = (t: string) =>
  t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((s) => `- ${s.replace(/^[-•]\s*/, "")}`);

function linhaMetrica(rede: Rede, nome: string, atual: Base, anterior: Base | null, misto: boolean): string {
  const def = METRICAS[rede][nome];
  if (!def) return `${nome}: sem dado`;
  const a = calcular(def, atual);
  if (a.faltando) return `${nome}: sem dado`;
  // Objetivo trocado entre os períodos: resultado e custo por resultado não são a mesma coisa, então sem variação.
  const mudou = atual.resultado_tipo !== undefined && anterior?.resultado_tipo !== undefined && atual.resultado_tipo !== anterior.resultado_tipo;
  const ant = anterior && atual.resultado_tipo !== undefined ? { ...anterior, resultado_tipo: atual.resultado_tipo } : anterior;
  const b = ant && !(mudou && (nome === "Resultado" || nome === "Custo por resultado")) ? calcular(def, ant) : null;
  let rotulo = nome;
  if (nome === "Resultado" && misto && atual.resultado_tipo !== undefined) rotulo = `Resultado (${nomeTipo(atual.resultado_tipo)})`;
  if (nome === "Custo por resultado" && atual.resultado_tipo === ALCANCE) rotulo = "Custo por 1.000 contas alcançadas";
  return `${rotulo}: ${formatar(a.v, def.fmt)}${textoVariacao(variacao(a.v, b && !b.faltando ? b.v : null))}`;
}

// Resultados de tipos diferentes (compra, alcance, clique no link...) não se somam: cada plataforma é repartida por tipo.
interface Grupo { rede: Rede; tipo?: number; atual: Base; anterior: Base | null }
const entra = (m: Map<number | undefined, Base[]>, b: Base) => m.set(b.resultado_tipo, [...(m.get(b.resultado_tipo) ?? []), b]);
function gruposDe(p: PlataformaRel): Grupo[] {
  const at = new Map<number | undefined, Base[]>(), an = new Map<number | undefined, Base[]>();
  for (const c of p.campanhas) { entra(at, c.atual); if (c.anterior) entra(an, c.anterior); }
  for (const b of p.anteriorExtra ?? []) entra(an, b);
  return [...at].map(([tipo, bs]) => ({ rede: p.rede, tipo, atual: consolidar(bs), anterior: an.has(tipo) ? consolidar(an.get(tipo)!) : null }));
}
const mistura = (gs: Grupo[]) => gs.length > 1 || gs.some((g) => g.tipo === ALCANCE);
const nomeGrupo = (g: Grupo) => (g.rede === "google" ? "conversões" : nomeTipo(g.tipo));
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Linha de resultado de um grupo: texto antigo quando não há mistura; com tipo no nome quando há. */
function linhaGrupo(g: Grupo, rotulo: boolean, prefixo = ""): string | null {
  const chave = RESULTADO[g.rede];
  const res = g.atual[chave];
  if (res === undefined) return null;
  const porMil = g.tipo === ALCANCE ? 1000 : 1;
  const cabeca = rotulo ? `${prefixo}${maiuscula(nomeGrupo(g))}: ${num(res)} no período` : `${num(res)} ${plural(res, "resultado", "resultados")} no período`;
  if (res === 0) return rotulo ? `- ${cabeca}` : "- Nenhum resultado no período";
  const custo = g.atual.investimento !== undefined ? (g.atual.investimento / res) * porMil : null;
  const ant = g.anterior;
  const custoAnt = ant && ant[chave] && ant.investimento !== undefined ? (ant.investimento / ant[chave]) * porMil : null;
  const vRes = textoVariacao(variacao(res, ant?.[chave] ?? null));
  const vCusto = custo === null ? "" : textoVariacao(variacao(custo, custoAnt));
  const nomeCusto = g.tipo === ALCANCE ? "custo por 1.000 contas alcançadas" : "custo por resultado";
  return `- ${cabeca}${vRes}${custo === null ? "" : `, ${rotulo || g.tipo === ALCANCE ? nomeCusto : "com custo por resultado"} de ${brl(custo)}${vCusto}`}`;
}

const consAnterior = (p: PlataformaRel): Base | null => {
  const ant = [...p.campanhas.map((c) => c.anterior).filter((b): b is Base => !!b), ...(p.anteriorExtra ?? [])];
  return ant.length ? consolidar(ant) : null;
};

function analise(p: PlataformaRel): string[] {
  const gs = gruposDe(p);
  const rotulo = mistura(gs);
  return gs.map((g) => linhaGrupo(g, rotulo)).filter((l): l is string => !!l);
}

export function gerarRelatorio(e: EntradaRelatorio): string {
  const nomes = e.plataformas.map((p) => NOME_REDE[p.rede]);
  const out: string[] = [
    `📊 ${e.cliente} – Relatório Semanal`,
    `📆 ${dd(e.ini)} a ${dd(e.fim)}`,
    `📍 ${lista(nomes)}`,
    `🔁 Comparativo com ${dd(e.compIni)} a ${dd(e.compFim)}`,
    "",
    SEP,
    "",
  ];

  for (const p of e.plataformas) {
    out.push(`${ICONE[p.rede]} ${NOME_REDE[p.rede].toUpperCase()}`, "");
    const misto = new Set(p.campanhas.map((c) => c.atual.resultado_tipo).filter((t) => t !== undefined)).size > 1;
    for (const c of p.campanhas) {
      out.push(`🔹 ${c.nome}${c.desativada ? " ⏸️ (desativada)" : ""}`);
      for (const m of p.metricas) out.push(linhaMetrica(p.rede, m, c.atual, c.anterior, misto));
      if (c.criativos?.length) {
        out.push("🏆 Melhores criativos");
        c.criativos.forEach((k, i) => out.push(`${i + 1}. ${k.nome} – ${brl(k.investimento)} investidos, CPL ${brl(k.investimento / k.leads)}, ${num(k.leads)} ${plural(k.leads, "lead", "leads")}`));
      }
      out.push("");
    }
    const a = analise(p);
    if (a.length) out.push("📌 Análise", ...a, "");
    out.push(SEP, "");
  }

  // Resumo: soma só o somável das plataformas; taxas recalculadas a partir das somas
  const inv = e.plataformas.reduce((s, p) => s + (consolidar(p.campanhas.map((c) => c.atual)).investimento ?? 0), 0);
  const antes = e.plataformas.map((p) => consAnterior(p));
  const temAnt = antes.every((b) => b !== null);
  const invAnt = temAnt ? antes.reduce((s, b) => s + (b!.investimento ?? 0), 0) : null;
  const curtos = e.plataformas.map((p) => CURTO[p.rede]);
  out.push("🎯 Resumo Estratégico");
  out.push(`- Investimento total de ${brl(inv)} ${e.plataformas.length > 1 ? "entre" : "em"} ${lista(curtos)}${textoVariacao(variacao(inv, invAnt))}`);
  const gs = e.plataformas.map(gruposDe);
  if (gs.every((g) => !mistura(g))) {
    // Cada plataforma tem um só tipo de resultado: o total soma e o custo médio vale (texto aprovado).
    const res = e.plataformas.reduce((s, p) => s + (consolidar(p.campanhas.map((c) => c.atual))[RESULTADO[p.rede]] ?? 0), 0);
    const resAnt = temAnt ? e.plataformas.reduce((s, p, i) => s + (antes[i]![RESULTADO[p.rede]] ?? 0), 0) : null;
    if (res > 0) {
      const custo = inv / res;
      const custoAnt = resAnt && invAnt !== null ? invAnt / resAnt : null;
      out.push(`- ${num(res)} ${plural(res, "resultado", "resultados")} no total${textoVariacao(variacao(res, resAnt))}, custo médio de ${brl(custo)} por resultado${textoVariacao(variacao(custo, custoAnt))}`);
    }
  } else {
    // Resultados de tipos diferentes não se somam: uma linha por tipo, com o custo só do investimento daquele tipo.
    for (const g of gs.flat()) {
      const l = linhaGrupo(g, true, e.plataformas.length > 1 ? `${CURTO[g.rede]} · ` : "");
      if (l) out.push(l);
    }
  }

  const contexto = bullets(e.semana);
  if (contexto.length) out.push("", "🗒️ Contexto da semana", ...contexto);
  // Regra do André: os próximos passos nunca sugerem criativo novo nem mais verba para campanha desativada.
  // Hoje o texto vem só do que ele escreve; quando houver IA, o prompt precisa carregar esta regra.
  // Recomendações aprovadas da IA substituem as ações digitadas (ela já as incorporou).
  const acoes = (e.recomendacoes?.length ? e.recomendacoes : e.acoes).map((a) => a.trim()).filter(Boolean).map((a) => `- ${a}`);
  if (acoes.length) out.push("", "🧭 Recomendações e Próximos Passos", ...acoes);
  if (acoes.length && e.fechamento?.trim()) out.push("", e.fechamento.trim());
  return out.join("\n");
}

/**
 * Marca dos números do relatório: o texto sem contexto da semana, ações e recomendações, resumido (FNV-1a).
 * Muda quando um sync, um ajuste, o template de métricas ou o período mudam os números.
 * Guardada junto das recomendações da IA: se a marca atual for outra, elas citam números velhos.
 */
export function marcaNumeros(e: EntradaRelatorio): string {
  const t = gerarRelatorio({ ...e, semana: "", acoes: [], recomendacoes: undefined, fechamento: undefined });
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
