// supabase/functions/relatorios-tiktok/mapear.ts
// Funções puras: resposta do report/integrated/get do TikTok -> linhas campanha x dia. Sem rede, testável com node --test.
// ponytail: nomes de métricas conferidos só na documentação; a 1ª carga real devolve `metricas_vistas` para conferir.

export interface LinhaTikTok {
  dimensions: { campaign_id?: string; stat_time_day?: string };
  metrics: Record<string, unknown>;
}
export type Linha = { campanha: string; data: string; m: Record<string, number> };

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : 0; };

export function mapearReport(rows: LinhaTikTok[]): Linha[] {
  return rows.map((r) => {
    const x = r.metrics ?? {};
    const m: Record<string, number> = {
      investimento: n(x.spend), impressoes: n(x.impressions), cliques: n(x.clicks),
      cliques_link: n(x.clicks), resultados: n(x.conversion ?? x.result), leads: n(x.conversion ?? 0),
    };
    if (x.profile_visits !== undefined) m.visitas_perfil = n(x.profile_visits);
    if (x.reach !== undefined) m.alcance = n(x.reach);
    // stat_time_day vem como "2026-11-20 00:00:00"
    const data = String(r.dimensions?.stat_time_day ?? "").slice(0, 10);
    const nome = String(x.campaign_name ?? r.dimensions?.campaign_id ?? "sem nome");
    return { campanha: nome, data, m };
  }).filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.data));
}

/** Só os nomes das métricas, para conferir na 1ª carga. */
export const metricasVistas = (rows: LinhaTikTok[]): string[] => [...new Set(rows.flatMap((r) => Object.keys(r.metrics ?? {})))];
