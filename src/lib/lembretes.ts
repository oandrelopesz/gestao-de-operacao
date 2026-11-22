// Lembretes: regras puras (sem banco, sem React). Roda no navegador e no `node --test`.
// Horário de referência: Brasília (-03:00, sem horário de verão desde 2019).

export type TipoLembrete = "pontual" | "diario" | "semanal" | "dia_sim_dia_nao" | "mensal";

export interface Lembrete {
  id: string;
  titulo: string;
  descricao: string | null;
  tipo: TipoLembrete;
  horarios: string[]; // "HH:MM"
  dias_semana: number[]; // 0 = domingo ... 6 = sábado (usado em "semanal")
  dia_mes: number | null; // 1..31 (usado em "mensal")
  data_inicio: string; // "AAAA-MM-DD" (dia da pontual; começo das recorrências)
  ativo: boolean;
  criado_em: string;
}

export interface Aviso {
  id: string;
  lembrete_id: string;
  disparo_em: string; // instante ISO
  confirmado_em: string | null;
  adiado_ate: string | null;
}

const FUSO = "-03:00";
const DIA_MS = 24 * 60 * 60 * 1000;
const HORA_MS = 60 * 60 * 1000;
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const NOMES_DIA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Dia de Brasília (AAAA-MM-DD) de um instante ISO. */
export const diaBrasilia = (iso: string): string => new Date(Date.parse(iso) - 3 * HORA_MS).toISOString().slice(0, 10);

const somarDias = (data: string, n: number): string =>
  new Date(Date.parse(`${data}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);

const diaSemanaDe = (data: string): number => new Date(`${data}T12:00:00Z`).getUTCDay();
const diaDoMesDe = (data: string): number => Number(data.slice(8, 10));

// Dias inteiros entre duas datas AAAA-MM-DD (sem horário de verão: Date.UTC)
const diasEntre = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA_MS);

function ocorreNoDia(l: Lembrete, d: string): boolean {
  if (d < l.data_inicio) return false;
  switch (l.tipo) {
    case "pontual":
      return d === l.data_inicio;
    case "diario":
      return true;
    case "semanal":
      return l.dias_semana.includes(diaSemanaDe(d));
    case "dia_sim_dia_nao":
      return diasEntre(l.data_inicio, d) % 2 === 0;
    case "mensal":
      // Dia 31 não existe em todos os meses: nesses meses não dispara
      return l.dia_mes !== null && diaDoMesDe(d) === l.dia_mes;
  }
}

/** Instantes de disparo de um lembrete entre `de` e `ate` (ISO, inclusos), em ordem crescente. */
export function disparosEntre(l: Lembrete, de: string, ate: string): string[] {
  if (!l.ativo) return [];
  const t0 = Date.parse(de);
  const t1 = Date.parse(ate);
  const out: string[] = [];
  for (let d = diaBrasilia(de); d <= diaBrasilia(ate); d = somarDias(d, 1)) {
    if (!ocorreNoDia(l, d)) continue;
    for (const h of l.horarios) {
      const t = Date.parse(`${d}T${h}:00${FUSO}`);
      if (t >= t0 && t <= t1) out.push(new Date(t).toISOString());
    }
  }
  return out.sort((a, b) => Date.parse(a) - Date.parse(b));
}

/** Avisos que devem aparecer agora: vencidos, não confirmados e não adiados (ou adiamento já passou). */
export function avisosVisiveis(avisos: Aviso[], agora: string): Aviso[] {
  const t = Date.parse(agora);
  return avisos
    .filter((a) => !a.confirmado_em && Date.parse(a.disparo_em) <= t && (!a.adiado_ate || Date.parse(a.adiado_ate) <= t))
    .sort((a, b) => Date.parse(a.disparo_em) - Date.parse(b.disparo_em));
}

/** Agrupa avisos pelo mesmo horário de disparo (um popup por horário, em ordem). */
export function agruparPorHorario(avisos: Aviso[]): { horario: string; avisos: Aviso[] }[] {
  const mapa = new Map<string, Aviso[]>();
  for (const a of avisos) {
    const chave = new Date(a.disparo_em).toISOString();
    mapa.set(chave, [...(mapa.get(chave) ?? []), a]);
  }
  return [...mapa.entries()]
    .sort(([x], [y]) => Date.parse(x) - Date.parse(y))
    .map(([horario, lista]) => ({ horario, avisos: lista }));
}

export interface FormLembrete {
  titulo: string;
  descricao: string;
  tipo: TipoLembrete;
  horarios: string[];
  dias_semana: number[];
  dia_mes: number | null;
  data_inicio: string;
}

const TIPOS: TipoLembrete[] = ["pontual", "diario", "semanal", "dia_sim_dia_nao", "mensal"];

/** Mensagem do primeiro problema encontrado, ou null se o formulário está válido. */
export function validarLembrete(f: FormLembrete): string | null {
  if (!f.titulo.trim()) return "Dê um título ao lembrete.";
  if (f.titulo.trim().length > 120) return "O título passa de 120 caracteres.";
  if (!TIPOS.includes(f.tipo)) return "Tipo de lembrete inválido.";
  if (!DATA_RE.test(f.data_inicio)) return "Escolha a data.";
  if (f.horarios.length === 0) return "Escolha pelo menos um horário.";
  if (f.horarios.some((h) => !HORA_RE.test(h))) return "Horário inválido.";
  if (new Set(f.horarios).size !== f.horarios.length) return "Há horários repetidos.";
  if (f.tipo === "pontual" && f.horarios.length !== 1) return "Lembrete pontual tem um só horário.";
  if (f.tipo === "semanal" && f.dias_semana.length === 0) return "Escolha pelo menos um dia da semana.";
  if (f.tipo === "semanal" && f.dias_semana.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return "Dia da semana inválido.";
  if (f.tipo === "mensal" && (f.dia_mes === null || !Number.isInteger(f.dia_mes) || f.dia_mes < 1 || f.dia_mes > 31)) {
    return "Escolha o dia do mês (1 a 31).";
  }
  return null;
}

const dataBr = (data: string): string => `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;

const listaE = (itens: string[]): string =>
  itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;

/** Texto curto da recorrência para a lista da aba. */
export function descreverRecorrencia(l: Lembrete): string {
  const horas = listaE(l.horarios);
  switch (l.tipo) {
    case "pontual":
      return `Uma vez em ${dataBr(l.data_inicio)} às ${horas}`;
    case "diario":
      return `Todo dia às ${horas}`;
    case "semanal":
      return `${listaE([...l.dias_semana].sort((a, b) => a - b).map((d) => NOMES_DIA[d]))} às ${horas}`;
    case "dia_sim_dia_nao":
      return `Dia sim, dia não às ${horas} (desde ${dataBr(l.data_inicio)})`;
    case "mensal":
      return `Todo dia ${l.dia_mes} às ${horas}`;
  }
}
