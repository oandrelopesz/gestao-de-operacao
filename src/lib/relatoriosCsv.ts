// CSV exportado do Meta Ads e do TikTok Ads → linhas de métricas. Só lê as colunas conhecidas (ALIASES).
// ponytail: os nomes de coluna abaixo vêm do que as plataformas costumam exportar; conferir com um CSV real de cada
// (item 2 de "A confirmar" da spec) e acrescentar aliases aqui, é só uma lista.
import { lerCsv } from "./csv.ts";
import { CHAVES, type Base } from "./relatoriosCalculo.ts";

export interface LinhaImport { campanha: string; data: string; data_fim: string | null; m: Base }
export interface ResultadoCsv { linhas: LinhaImport[]; lidas: string[]; ignoradas: string[] }

export const ALIASES: Record<"meta" | "tiktok", Record<string, string[]>> = {
  meta: {
    campanha: ["nome da campanha", "campanha"],
    data: ["dia", "data"],
    investimento: ["valor usado (brl)", "valor usado", "valor gasto", "investimento"],
    impressoes: ["impressoes"],
    alcance: ["alcance"],
    frequencia: ["frequencia"],
    cliques: ["cliques (todos)"],
    cliques_link: ["cliques no link"],
    resultados: ["resultados"],
    leads: ["leads"],
    seguidores: ["seguidores", "novos seguidores"],
    orcamento: ["orcamento", "orcamento do conjunto de anuncios"],
  },
  tiktok: {
    campanha: ["campaign name", "nome da campanha"],
    data: ["by day", "date", "dia", "data"],
    investimento: ["cost", "custo", "gasto"],
    impressoes: ["impressions", "impressoes"],
    alcance: ["reach", "alcance"],
    frequencia: ["frequency", "frequencia"],
    cliques: ["clicks", "cliques"],
    resultados: ["results", "resultados", "conversions", "conversoes"],
    seguidores: ["new followers", "seguidores"],
    orcamento: ["budget", "orcamento"],
  },
};

// Coluna de status da campanha (opcional): marca a campanha como desativada no relatório.
const STATUS: Record<"meta" | "tiktok", string[]> = {
  meta: ["veiculacao da campanha", "status da campanha", "status de veiculacao", "veiculacao", "status"],
  tiktok: ["campaign status", "primary status", "status da campanha", "status"],
};
/** 1 = desativada, 0 = ativa, null = texto que não dá para afirmar (ex.: "não veiculando"). */
export function desativadaDe(s: string): 0 | 1 | null {
  const t = norm(s);
  if (/inativ|inactive|paus|paused|desativ|disabled|desligad|arquiv|archiv|delet|exclu|off/.test(t)) return 1;
  if (/^(ativ|active|enabled|ligad|on$|delivering|em veicula)/.test(t)) return 0;
  return null;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function numero(s: string): number | null {
  const t = s.replace(/[R$%\s]/g, "");
  if (!t || t === "-") return null;
  let n: number;
  if (t.includes(",")) n = Number(t.replace(/\./g, "").replace(",", "."));
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) n = Number(t.replace(/\./g, "")); // 1.234 = milhar
  else n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function dataIso(s: string): string | null {
  const t = s.trim();
  const a = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (a) return `${a[1]}-${a[2]}-${a[3]}`;
  const b = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return b ? `${b[3]}-${b[2]}-${b[1]}` : null;
}

const SO_PERIODO_FECHADO = ["alcance", "frequencia", "seguidores"]; // não somam dia a dia

export function lerCsvRelatorio(texto: string, rede: "meta" | "tiktok", periodo?: [string, string]): ResultadoCsv {
  const primeira = texto.split(/\r?\n/, 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) > (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  const [cab, ...corpo] = lerCsv(texto, sep);
  if (!cab) throw new Error("CSV vazio.");
  const cabN = cab.map(norm);
  const mapa = ALIASES[rede];
  const achar = (nomes: string[]) => cabN.findIndex((c) => nomes.includes(c));
  const iCamp = achar(mapa.campanha);
  const iData = achar(mapa.data);
  if (iCamp < 0) throw new Error("Não achei a coluna da campanha no CSV.");
  if (iData < 0 && !periodo) throw new Error("O CSV não tem coluna de dia: informe o período do CSV.");
  const iStatus = achar(STATUS[rede]);
  let leuStatus = false;
  const colunas = Object.keys(mapa)
    .filter((k) => k !== "campanha" && k !== "data")
    .map((k) => [k, achar(mapa[k])] as const)
    .filter(([, i]) => i >= 0);

  const porChave = new Map<string, LinhaImport>();
  for (const r of corpo) {
    const campanha = (r[iCamp] ?? "").trim();
    if (!campanha || norm(campanha) === "total") continue;
    let data: string;
    let data_fim: string | null = null;
    if (iData >= 0) {
      const d = dataIso(r[iData] ?? "");
      if (!d) continue;
      data = d;
    } else {
      [data, data_fim] = periodo!;
    }
    const m: Base = {};
    for (const [k, i] of colunas) {
      if (iData >= 0 && SO_PERIODO_FECHADO.includes(k)) continue;
      const n = numero(r[i] ?? "");
      if (n !== null) m[k] = n;
    }
    const st = iStatus >= 0 ? desativadaDe(r[iStatus] ?? "") : null;
    if (st !== null) { m.desativada = st; leuStatus = true; }
    const id = `${campanha}|${data}|${data_fim}`;
    const antes = porChave.get(id);
    if (!antes) { porChave.set(id, { campanha, data, data_fim, m }); continue; }
    for (const [k, v] of Object.entries(m)) antes.m[k] = CHAVES[k]?.tipo === "soma" ? (antes.m[k] ?? 0) + v : v;
  }
  const usadas = new Set(colunas.map(([, i]) => i));
  return {
    linhas: [...porChave.values()],
    lidas: [...colunas.map(([k]) => k), ...(leuStatus ? ["status"] : [])],
    ignoradas: cab.filter((_, i) => i !== iCamp && i !== iData && i !== iStatus && !usadas.has(i)),
  };
}
