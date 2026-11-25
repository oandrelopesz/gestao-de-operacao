// Datas dos relatórios: sempre texto ISO (yyyy-mm-dd), contas em UTC para não escorregar um dia por fuso.

const ms = (s: string) => Date.parse(`${s}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
export const addDias = (s: string, n: number) => iso(ms(s) + n * 86400000);
export const diasEntre = (ini: string, fim: string) => Math.round((ms(fim) - ms(ini)) / 86400000) + 1;
export const dd = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

export function addMeses(s: string, n: number): string {
  const [a, m, d] = s.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return iso(+alvo);
}

/** Segunda-feira da semana de `s` (a semana vai de segunda a domingo). */
export function segundaDe(s: string): string {
  const dow = new Date(ms(s)).getUTCDay(); // 0 domingo
  return addDias(s, -((dow + 6) % 7));
}

export const ATALHOS = ["Hoje", "Ontem", "Hoje e ontem", "Últimos 7 dias", "Últimos 30 dias", "Este mês", "Mês passado"] as const;
export type Atalho = (typeof ATALHOS)[number];

/** 7 e 30 dias terminam ONTEM (o dia de hoje ainda está aberto e a plataforma ainda atribui resultados a ele). */
export function intervaloAtalho(a: Atalho, hoje: string): [string, string] {
  const mes = `${hoje.slice(0, 8)}01`;
  switch (a) {
    case "Hoje": return [hoje, hoje];
    case "Ontem": return [addDias(hoje, -1), addDias(hoje, -1)];
    case "Hoje e ontem": return [addDias(hoje, -1), hoje];
    case "Últimos 7 dias": return [addDias(hoje, -7), addDias(hoje, -1)];
    case "Últimos 30 dias": return [addDias(hoje, -30), addDias(hoje, -1)];
    case "Este mês": return [mes, hoje];
    case "Mês passado": return [addMeses(mes, -1), addDias(mes, -1)];
  }
}

/** Janelas de até 31 dias que cobrem os períodos pedidos, até hoje (o Gerenciador e o alcance do período já incluem hoje; cada Sincronizar regrava o dia parcial). */
export function janelasDoSincronizar(periodos: [string, string][], hoje: string): [string, string][] {
  const ini = periodos.map((p) => p[0]).sort()[0];
  const fim = periodos.map((p) => p[1]).sort().reverse()[0];
  const ate = fim < hoje ? fim : hoje;
  const out: [string, string][] = [];
  for (let a = ini; a && a <= ate && out.length < 8; a = addDias(a, 31)) { const b = addDias(a, 30); out.push([a, b < ate ? b : ate]); }
  return out;
}

export const MODOS = ["Período anterior equivalente", "Semana anterior", "Mês anterior", "Escolher datas"] as const;
export type Modo = (typeof MODOS)[number];

export function comparativo(ini: string, fim: string, modo: Modo, custom?: [string, string]): [string, string] {
  if (modo === "Escolher datas" && custom) return custom;
  if (modo === "Semana anterior") return [addDias(ini, -7), addDias(fim, -7)];
  if (modo === "Mês anterior") return [addMeses(ini, -1), addMeses(fim, -1)];
  const n = diasEntre(ini, fim);
  return [addDias(ini, -n), addDias(ini, -1)];
}
