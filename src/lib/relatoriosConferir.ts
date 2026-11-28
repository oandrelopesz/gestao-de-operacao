// Conferência do botão Sincronizar: o que a Meta devolve agora (ação `conferir`, só leitura) x soma do banco, por campanha e período.
// Mesma regra de tools/relatorios-conferencia/comparar.mjs (que roda em script); aqui só devolve as divergências REAIS.
const SOMAVEIS = ["investimento", "impressoes", "cliques", "cliques_link", "resultados", "leads", "visitas_perfil", "seguidores", "valor_conversao"];
const DINHEIRO = new Set(["investimento", "valor_conversao"]);
type M = Record<string, number>;
export interface LinhaBanco { campanha: string; data: string; data_fim?: string | null; m: object }
export interface Divergencia { campanha: string; metrica: string; banco: number; api: number }

const dia = (d: string) => String(d).slice(0, 10);

export function somarBanco(linhas: LinhaBanco[], ini: string, fim: string): Record<string, M> {
  const out: Record<string, M> = {};
  for (const l of linhas) {
    const o = (out[l.campanha] ??= {}), lm = l.m as M, fimDia = dia(l.data_fim ?? l.data);
    if (dia(l.data) === ini && fimDia === fim && ini !== fim) { // linha fechada do período
      for (const k of ["alcance", "frequencia", "resultados_periodo"]) if (lm[k] !== undefined) o[k] = lm[k];
      continue;
    }
    if (dia(l.data) !== fimDia || dia(l.data) < ini || dia(l.data) > fim) continue;
    for (const k of SOMAVEIS) if (lm[k] !== undefined) o[k] = (o[k] ?? 0) + lm[k];
  }
  return out;
}

/** Só diferenças que não são arredondamento nem explicadas: dinheiro > 5 centavos; contagem acima de 1 (ou 0,1% a partir de 1.000). */
export function divergencias(banco: Record<string, M>, api: Record<string, M>, indicadores: Record<string, string>): Divergencia[] {
  const out: Divergencia[] = [];
  for (const nome of new Set([...Object.keys(banco), ...Object.keys(api)])) {
    const b = banco[nome] ?? {}, a = api[nome] ?? {};
    for (const k of [...SOMAVEIS, "alcance", "resultados_periodo"]) {
      const vb = b[k] ?? 0, va = a[k] ?? 0, d = Math.abs(vb - va);
      if ((k === "alcance" || k === "resultados_periodo") && b.alcance === undefined && !a.alcance) continue;
      if (d < (DINHEIRO.has(k) ? 0.005 : 0.5)) continue;
      const maior = Math.max(vb, va);
      const tol = DINHEIRO.has(k) ? 0.05 : k === "visitas_perfil" || k === "seguidores" ? 2 : maior >= 1000 ? Math.max(1, 0.001 * maior) : 0;
      if (d <= tol) continue;
      if (k === "resultados" && !(nome in indicadores)) continue; // a Meta não devolve `results` no período dessa campanha: o banco soma o de cada dia (= Gerenciador)
      if (k === "visitas_perfil" && vb > va) continue; // visitas do período são de pessoas únicas; o dia a dia soma a mesma pessoa de novo
      out.push({ campanha: nome, metrica: k, banco: vb, api: va });
    }
  }
  return out;
}
