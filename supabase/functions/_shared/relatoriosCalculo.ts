// Relatórios semanais: o que cada métrica é e como se calcula. Sem dependências: roda no navegador e no `node --test`.

export type Rede = "meta" | "google" | "tiktok";
export type Formato = "int" | "brl" | "pct" | "dec";
export type Base = Record<string, number>;

export const REDES: Rede[] = ["meta", "google", "tiktok"];
export const NOME_REDE: Record<Rede, string> = { meta: "Meta Ads", google: "Google Ads", tiktok: "TikTok Ads" };
/** Chave do "resultado" de cada plataforma: é ela que o André corrige em "Ajustar números". */
export const RESULTADO: Record<Rede, string> = { google: "conversoes", meta: "resultados", tiktok: "resultados" };

/** soma: soma os dias; pesada: média ponderada por `peso`; unica: não soma (último dia, ou linha de CSV do período fechado). */
export type TipoChave = { tipo: "soma" } | { tipo: "pesada"; peso: string } | { tipo: "unica" };
export const CHAVES: Record<string, TipoChave> = {
  investimento: { tipo: "soma" },
  impressoes: { tipo: "soma" },
  cliques: { tipo: "soma" },
  cliques_link: { tipo: "soma" },
  conversoes: { tipo: "soma" },
  resultados: { tipo: "soma" },
  leads: { tipo: "soma" },
  visitas_perfil: { tipo: "soma" },
  valor_conversao: { tipo: "soma" },
  parcela_impressoes: { tipo: "pesada", peso: "impressoes" }, // ponytail: ponderar por impressões aproxima a parcela; o exato pede impressões elegíveis
  alcance: { tipo: "unica" },
  frequencia: { tipo: "unica" },
  resultados_periodo: { tipo: "unica" }, // resultado que não soma por dia (objetivo alcance): quando existe, vale no lugar de `resultados`
  resultado_tipo: { tipo: "unica" }, // o que o "resultado" da campanha conta (ver TIPOS_RESULTADO); tipos diferentes não se somam
  seguidores: { tipo: "soma" },
  orcamento: { tipo: "unica" },
  desativada: { tipo: "unica" }, // 1 = campanha desativada/pausada hoje (status vem da plataforma, vale o do último dia do período)
};

/** Códigos gravados em `resultado_tipo` pela função relatorios-meta (tipoResultado). Código fora da tabela = "resultados". */
export const ALCANCE = 1;
export const TIPOS_RESULTADO: Record<number, string> = {
  1: "contas alcançadas", 2: "cliques no link", 3: "compras", 4: "conversas iniciadas", 5: "leads",
  6: "visitas ao perfil", 7: "visualizações da página de destino", 8: "visualizações de vídeo", 9: "engajamentos",
};
export const nomeTipo = (t: number | undefined) => (t === undefined ? "resultados" : TIPOS_RESULTADO[t] ?? "resultados");

/** Uma métrica ou é lida de uma chave (`chave`) ou é razão `num / den * escala`. */
export interface MetricaDef { fmt: Formato; chave?: string; num?: string; den?: string; escala?: number }
const leia = (chave: string, fmt: Formato = "int"): MetricaDef => ({ fmt, chave });
const razao = (num: string, den: string, fmt: Formato, escala = 1): MetricaDef => ({ fmt, num, den, escala });

const COMUM: Record<string, MetricaDef> = {
  "Investimento": leia("investimento", "brl"),
  "Impressões": leia("impressoes"),
  "CPM": razao("investimento", "impressoes", "brl", 1000),
  "Orçamento": leia("orcamento", "brl"),
  "Valor de conversão": leia("valor_conversao", "brl"),
  "ROAS": razao("valor_conversao", "investimento", "dec"),
};
const REDES_SOCIAIS: Record<string, MetricaDef> = {
  ...COMUM,
  "Resultado": leia("resultados"),
  "Custo por resultado": razao("investimento", "resultados", "brl"),
  "Alcance": leia("alcance"),
  "Frequência": leia("frequencia", "dec"),
  "Seguidores": leia("seguidores"),
  "Custo por seguidor": razao("investimento", "seguidores", "brl"),
};

export const METRICAS: Record<Rede, Record<string, MetricaDef>> = {
  google: {
    ...COMUM,
    "Conversões": leia("conversoes"),
    "Custo por conversão": razao("investimento", "conversoes", "brl"),
    "Taxa de conversão": razao("conversoes", "cliques", "pct", 100),
    "Cliques": leia("cliques"),
    "CPC": razao("investimento", "cliques", "brl"),
    "CTR": razao("cliques", "impressoes", "pct", 100),
    "Parcela de impressões de pesquisa": leia("parcela_impressoes", "pct"),
  },
  meta: {
    ...REDES_SOCIAIS,
    "Leads": leia("leads"),
    "Custo por lead": razao("investimento", "leads", "brl"),
    "Visitas ao perfil": leia("visitas_perfil"),
    "Custo por visita ao perfil": razao("investimento", "visitas_perfil", "brl"),
    "Cliques (todos)": leia("cliques"),
    "CPC (todos)": razao("investimento", "cliques", "brl"),
    "CTR (todos)": razao("cliques", "impressoes", "pct", 100),
    "Cliques no link": leia("cliques_link"),
    "CPC (link)": razao("investimento", "cliques_link", "brl"),
    "CTR (link)": razao("cliques_link", "impressoes", "pct", 100),
  },
  tiktok: {
    ...Object.fromEntries(Object.entries(REDES_SOCIAIS).filter(([k]) => !["Alcance", "Frequência", "Seguidores", "Custo por seguidor", "Orçamento", "Valor de conversão", "ROAS"].includes(k))), // TikTok: só o que a sincronização grava e foi conferido com o Gerenciador
    "Cliques": leia("cliques"),
    "CPC": razao("investimento", "cliques", "brl"),
    "CTR": razao("cliques", "impressoes", "pct", 100),
  },
};

export interface Linha { data: string; data_fim?: string | null; m: Base }

const agregada = (l: Linha) => !!l.data_fim && l.data_fim !== l.data;

/** Soma as linhas de um período (ISO yyyy-mm-dd, inclusive). Linha agregada (CSV sem dia) só conta se cobre exatamente o período. */
const POR_PERIODO = new Set(["alcance", "frequencia", "resultados_periodo"]); // só valem para o período inteiro: o do dia não representa uma semana
export function agregar(linhas: Linha[], ini: string, fim: string): Base {
  const out: Base = {};
  const pond: Base = {};
  const pesos: Base = {};
  const marca: Record<string, string> = {};
  for (const l of linhas) {
    const agreg = agregada(l);
    if (agreg ? !(l.data === ini && l.data_fim === fim) : l.data < ini || l.data > fim) continue;
    for (const [k, v] of Object.entries(l.m)) {
      const c = CHAVES[k];
      if (!c || typeof v !== "number" || !Number.isFinite(v)) continue;
      if (POR_PERIODO.has(k) && !agreg && ini !== fim) continue;
      if (c.tipo === "soma") out[k] = (out[k] ?? 0) + v;
      else if (c.tipo === "pesada") {
        const p = l.m[c.peso];
        if (typeof p === "number") { pond[k] = (pond[k] ?? 0) + v * p; pesos[k] = (pesos[k] ?? 0) + p; }
      } else {
        const m = agreg ? "9999-99-99" : l.data; // linha de período fechado vence qualquer dia
        if (marca[k] === undefined || m >= marca[k]) { out[k] = v; marca[k] = m; }
      }
    }
  }
  for (const k of Object.keys(pond)) if (pesos[k] > 0) out[k] = pond[k] / pesos[k];
  if (out.resultados_periodo !== undefined) { out.resultados = out.resultados_periodo; delete out.resultados_periodo; }
  return out;
}

/** Junta campanhas (ou plataformas): soma o somável, pondera a parcela, descarta o que não soma. */
export function consolidar(bases: Base[]): Base {
  const out: Base = {};
  const pond: Base = {};
  const pesos: Base = {};
  for (const b of bases) {
    for (const [k, v] of Object.entries(b)) {
      const c = CHAVES[k];
      if (!c) continue;
      if (c.tipo === "soma") out[k] = (out[k] ?? 0) + v;
      else if (c.tipo === "pesada") {
        const p = b[c.peso];
        if (p !== undefined) { pond[k] = (pond[k] ?? 0) + v * p; pesos[k] = (pesos[k] ?? 0) + p; }
      }
    }
  }
  for (const k of Object.keys(pond)) if (pesos[k] > 0) out[k] = pond[k] / pesos[k];
  return out;
}

export function calcular(def: MetricaDef, base: Base): { v: number | null; faltando: boolean } {
  if (def.chave) {
    const v = base[def.chave];
    return v === undefined ? { v: null, faltando: true } : { v, faltando: false };
  }
  const n = base[def.num!];
  const d = base[def.den!];
  if (n === undefined || d === undefined) return { v: null, faltando: true };
  if (d === 0) return { v: null, faltando: false };
  // Campanha de alcance: o Gerenciador mostra o custo por 1.000 contas alcançadas, não por conta.
  const porMil = def.num === "investimento" && def.den === "resultados" && base.resultado_tipo === ALCANCE;
  return { v: (n / d) * (def.escala ?? 1) * (porMil ? 1000 : 1), faltando: false };
}

const nf = (casas: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
export function formatar(v: number | null, fmt: Formato): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (fmt === "int") return nf(0).format(v);
  if (fmt === "brl") return `R$ ${nf(2).format(v)}`;
  if (fmt === "pct") return `${nf(2).format(v)}%`;
  return nf(2).format(v);
}

export function variacao(atual: number | null, anterior: number | null): number | null {
  if (atual === null || anterior === null || anterior === 0) return null;
  return ((atual - anterior) / Math.abs(anterior)) * 100;
}
export function textoVariacao(p: number | null): string {
  if (p === null) return "";
  const r = Math.round(Math.abs(p));
  return ` (${p < 0 && r > 0 ? "-" : "+"}${r}%)`;
}

/** Reparte `novo` entre as campanhas na proporção do que cada uma tinha (maior resto fecha a soma). Tudo zerado: vai para a primeira. */
export function ratear(orig: Record<string, number>, novo: number): Record<string, number> {
  const nomes = Object.keys(orig);
  if (!nomes.length) return {};
  const alvo = Math.max(0, Math.round(novo));
  const total = nomes.reduce((s, n) => s + orig[n], 0);
  if (total <= 0) return Object.fromEntries(nomes.map((n, i) => [n, i === 0 ? alvo : 0]));
  const exato = nomes.map((n) => (orig[n] / total) * alvo);
  const base = exato.map(Math.floor);
  let resto = alvo - base.reduce((a, b) => a + b, 0);
  const ordem = exato.map((x, i): [number, number] => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of ordem) {
    if (resto <= 0) break;
    base[i]++;
    resto--;
  }
  return Object.fromEntries(nomes.map((n, i) => [n, base[i]]));
}

/** "Ajustar números": o valor do André substitui o original. Quem chama ordena as campanhas por investimento (a primeira recebe tudo se o original for zero). */
export function aplicarAjuste(camps: Record<string, Base>, chave: string, novo: number): Record<string, Base> {
  const rateio = ratear(Object.fromEntries(Object.entries(camps).map(([n, b]) => [n, b[chave] ?? 0])), novo);
  return Object.fromEntries(Object.entries(camps).map(([n, b]) => [n, { ...b, [chave]: rateio[n] }]));
}
