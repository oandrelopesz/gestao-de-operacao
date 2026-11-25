// Monta o texto do relatório (formato do protótipo aprovado em 24/11/2026). Um bloco por campanha em cada plataforma.
import {
  METRICAS, NOME_REDE, RESULTADO, calcular, consolidar, formatar, textoVariacao, variacao, type Base, type Rede,
} from "./relatoriosCalculo.ts";
import { dd } from "./relatoriosPeriodo.ts";

export interface CampanhaRel { nome: string; atual: Base; anterior: Base | null; desativada?: boolean }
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

function linhaMetrica(rede: Rede, nome: string, atual: Base, anterior: Base | null): string {
  const def = METRICAS[rede][nome];
  if (!def) return `${nome}: sem dado`;
  const a = calcular(def, atual);
  if (a.faltando) return `${nome}: sem dado`;
  const b = anterior ? calcular(def, anterior) : null;
  return `${nome}: ${formatar(a.v, def.fmt)}${textoVariacao(variacao(a.v, b && !b.faltando ? b.v : null))}`;
}

const consAnterior = (p: PlataformaRel): Base | null => {
  const ant = [...p.campanhas.map((c) => c.anterior).filter((b): b is Base => !!b), ...(p.anteriorExtra ?? [])];
  return ant.length ? consolidar(ant) : null;
};

function analise(p: PlataformaRel): string | null {
  const atual = consolidar(p.campanhas.map((c) => c.atual));
  const ant = consAnterior(p);
  const chave = RESULTADO[p.rede];
  const res = atual[chave];
  if (res === undefined) return null;
  if (res === 0) return "- Nenhum resultado no período";
  const custo = atual.investimento !== undefined ? atual.investimento / res : null;
  const custoAnt = ant && ant[chave] ? (ant.investimento ?? NaN) / ant[chave] : null;
  const vRes = textoVariacao(variacao(res, ant?.[chave] ?? null));
  const vCusto = custo === null ? "" : textoVariacao(variacao(custo, custoAnt !== null && Number.isFinite(custoAnt) ? custoAnt : null));
  return `- ${num(res)} ${plural(res, "resultado", "resultados")} no período${vRes}${custo === null ? "" : `, com custo por resultado de ${brl(custo)}${vCusto}`}`;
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
    for (const c of p.campanhas) {
      out.push(`🔹 ${c.nome}${c.desativada ? " ⏸️ (desativada)" : ""}`);
      for (const m of p.metricas) out.push(linhaMetrica(p.rede, m, c.atual, c.anterior));
      out.push("");
    }
    const a = analise(p);
    if (a) out.push("📌 Análise", a, "");
    out.push(SEP, "");
  }

  // Resumo: soma só o somável das plataformas; taxas recalculadas a partir das somas
  const inv = e.plataformas.reduce((s, p) => s + (consolidar(p.campanhas.map((c) => c.atual)).investimento ?? 0), 0);
  const antes = e.plataformas.map((p) => consAnterior(p));
  const temAnt = antes.every((b) => b !== null);
  const invAnt = temAnt ? antes.reduce((s, b) => s + (b!.investimento ?? 0), 0) : null;
  const res = e.plataformas.reduce((s, p) => s + (consolidar(p.campanhas.map((c) => c.atual))[RESULTADO[p.rede]] ?? 0), 0);
  const resAnt = temAnt ? e.plataformas.reduce((s, p, i) => s + (antes[i]![RESULTADO[p.rede]] ?? 0), 0) : null;
  const curtos = e.plataformas.map((p) => CURTO[p.rede]);
  out.push("🎯 Resumo Estratégico");
  out.push(`- Investimento total de ${brl(inv)} ${e.plataformas.length > 1 ? "entre" : "em"} ${lista(curtos)}${textoVariacao(variacao(inv, invAnt))}`);
  if (res > 0) {
    const custo = inv / res;
    const custoAnt = resAnt && invAnt !== null ? invAnt / resAnt : null;
    out.push(`- ${num(res)} ${plural(res, "resultado", "resultados")} no total${textoVariacao(variacao(res, resAnt))}, custo médio de ${brl(custo)} por resultado${textoVariacao(variacao(custo, custoAnt))}`);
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
