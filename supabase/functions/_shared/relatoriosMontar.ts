// src/lib/relatoriosMontar.ts
// Junta linhas do banco, template e ajustes na entrada do gerador de texto. Pura (sem banco).
import { NOME_REDE, RESULTADO, agregar, aplicarAjuste, type Base, type Linha, type Rede } from "./relatoriosCalculo.ts";
import type { CampanhaRel, Criativo, EntradaRelatorio } from "./relatoriosFormato.ts";
import { dd } from "./relatoriosPeriodo.ts";

export interface AnuncioDia { campanha: string; anuncio_id: string; anuncio: string; data: string; investimento: number; leads: number }

/** Até 3 anúncios da campanha com mais leads no período (empate: menor investimento). Sem lead não entra. */
export function topCriativos(anuncios: AnuncioDia[] | undefined, campanha: string, ini: string, fim: string): Criativo[] {
  const por = new Map<string, Criativo>();
  for (const x of anuncios ?? []) {
    if (x.campanha !== campanha || x.data < ini || x.data > fim) continue;
    const k = por.get(x.anuncio) ?? { nome: x.anuncio, investimento: 0, leads: 0 }; // mesmo nome na campanha = mesmo criativo (anúncios duplicados somam)
    k.investimento += Number(x.investimento) || 0; k.leads += Number(x.leads) || 0;
    por.set(x.anuncio, k);
  }
  return [...por.values()].filter((k) => k.leads > 0).sort((a, b) => b.leads - a.leads || a.investimento - b.investimento).slice(0, 3);
}

export interface ArgsMontar {
  cliente: { nome: string };
  ini: string; fim: string; compIni: string; compFim: string;
  plataformas: { rede: Rede; metricas: string[] | null; linhas: (Linha & { campanha: string })[]; anuncios?: AnuncioDia[] }[];
  semana: { descricao: string; acoes: string[]; ajustes: { rede: Rede; valor: number }[]; recomendacoes?: string[]; fechamento?: string };
}

export function montarEntrada(a: ArgsMontar): EntradaRelatorio | { erro: string } {
  const plataformas: EntradaRelatorio["plataformas"] = [];
  let semDados: string | null = null;
  for (const p of a.plataformas) {
    const nomes = [...new Set(p.linhas.map((l) => l.campanha))];
    let atuais: Record<string, Base> = {};
    for (const n of nomes) {
      const b = agregar(p.linhas.filter((l) => l.campanha === n), a.ini, a.fim);
      // campanha desativada só entra se teve gasto ou impressão no período
      if (b.desativada === 1 && !(b.investimento! > 0) && !(b.impressoes! > 0)) continue;
      if (Object.keys(b).length) atuais[n] = b;
    }
    if (!Object.keys(atuais).length) {
      // plataforma conectada mas sem dados no período: não é citada (só vira erro se nenhuma tiver dados)
      semDados ??= `${a.cliente.nome}: ${NOME_REDE[p.rede]} sem dados entre ${dd(a.ini)} e ${dd(a.fim)}.`;
      continue;
    }
    if (!p.metricas?.length) return { erro: `${a.cliente.nome}: ${NOME_REDE[p.rede]} sem template de métricas.` };
    // campanhas do maior para o menor investimento (a primeira recebe tudo num ajuste sobre total zerado)
    atuais = Object.fromEntries(Object.entries(atuais).sort((x, y) => (y[1].investimento ?? 0) - (x[1].investimento ?? 0)));
    const ajuste = a.semana.ajustes.find((x) => x.rede === p.rede && Number.isFinite(x.valor));
    if (ajuste) atuais = aplicarAjuste(atuais, RESULTADO[p.rede], ajuste.valor);
    const campanhas: CampanhaRel[] = Object.entries(atuais).map(([nome, atual]) => {
      const ant = agregar(p.linhas.filter((l) => l.campanha === nome), a.compIni, a.compFim);
      const criativos = topCriativos(p.anuncios, nome, a.ini, a.fim);
      return { nome, atual, anterior: Object.keys(ant).length ? ant : null, desativada: atual.desativada === 1, ...(criativos.length ? { criativos } : {}) };
    });
    // campanha sem bloco agora (desativada sem gasto ou sem dado) mas com dado no período anterior entra só no total anterior
    const anteriorExtra = nomes.filter((n) => !(n in atuais))
      .map((n) => agregar(p.linhas.filter((l) => l.campanha === n), a.compIni, a.compFim))
      .filter((b) => Object.keys(b).length);
    plataformas.push({ rede: p.rede, metricas: p.metricas, campanhas, anteriorExtra });
  }
  if (!plataformas.length) return { erro: semDados ?? `${a.cliente.nome}: sem plataformas.` };
  return { cliente: a.cliente.nome, ini: a.ini, fim: a.fim, compIni: a.compIni, compFim: a.compFim, plataformas, semana: a.semana.descricao, acoes: a.semana.acoes, recomendacoes: a.semana.recomendacoes, fechamento: a.semana.fechamento };
}
