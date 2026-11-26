// Funções puras da conferência: soma do banco por campanha e comparação com o que a API devolveu (via função relatorios-meta, ação conferir).
export const SOMAVEIS = ["investimento", "impressoes", "cliques", "cliques_link", "resultados", "leads", "visitas_perfil", "seguidores", "valor_conversao"];
const DINHEIRO = new Set(["investimento", "valor_conversao"]);

/** linhas do banco {campanha,data,data_fim,m} -> { campanha: { soma das métricas somáveis, alcance... } } para o período [ini,fim]. */
export function somarBanco(linhas, ini, fim) {
  const out = {};
  for (const l of linhas) {
    const cheio = (d) => String(d).slice(0, 10);
    const o = (out[l.campanha] ??= {});
    if (cheio(l.data) === ini && cheio(l.data_fim) === fim && ini !== fim) { // linha fechada do período
      for (const k of ["alcance", "frequencia", "resultados_periodo"]) if (l.m[k] !== undefined) o[k] = l.m[k];
      continue;
    }
    if (cheio(l.data) !== cheio(l.data_fim) || cheio(l.data) < ini || cheio(l.data) > fim) continue;
    for (const k of SOMAVEIS) if (l.m[k] !== undefined) o[k] = (o[k] ?? 0) + l.m[k];
  }
  return out;
}

/** Devolve a lista de divergências entre banco e API. `centavos` (arredondamento): dinheiro <= 0,05; contagem (a partir de 1.000) <= 1 ou 0,1% (a Meta arredonda cada dia). */
export function comparar(banco, api) {
  const div = [];
  for (const nome of new Set([...Object.keys(banco), ...Object.keys(api)])) {
    const b = banco[nome] ?? {}, a = api[nome] ?? {};
    const chaves = [...SOMAVEIS, "alcance", "resultados_periodo"];
    for (const k of chaves) {
      const vb = b[k] ?? 0, va = a[k] ?? 0, d = vb - va;
      if (k === "alcance" || k === "resultados_periodo") { if (b.alcance === undefined && !a.alcance) continue; } // sem alcance dos dois lados
      if (Math.abs(d) < (DINHEIRO.has(k) ? 0.005 : 0.5)) continue;
      div.push({ campanha: nome, metrica: k, banco: vb, api: va, dif: Math.round(d * 100) / 100, centavos: DINHEIRO.has(k) ? Math.abs(d) <= 0.05 : Math.abs(d) <= (k === "visitas_perfil" || k === "seguidores" ? 2 : Math.max(vb, va) >= 1000 ? Math.max(1, 0.001 * Math.max(vb, va)) : 0), faltaNoBanco: !(nome in banco) });
    }
  }
  return div;
}
