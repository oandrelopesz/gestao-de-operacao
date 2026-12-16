// Regras puras das Entregas pendentes (sem imports: roda na função e no node --test).
export const SEGUNDOS_ENTRE_PASSOS = 3;
const MS = SEGUNDOS_ENTRE_PASSOS * 1000;

/** Horário de cada passo: mantém a ordem pelo `agendada_para` que o tick já respeita. */
export function horariosDosPassos(quando: Date, n: number): string[] {
  return Array.from({ length: n }, (_, i) => new Date(quando.getTime() + i * MS).toISOString());
}

/** `passos` já na nova ordem. Só os agendados mudam: a partir do menor horário, 3 s entre eles. */
export function reordenarHorarios(passos: { id: string; agendadaPara: string | null }[]): Map<string, string> {
  const ag = passos.filter((p) => p.agendadaPara);
  const base = Math.min(...ag.map((p) => new Date(p.agendadaPara!).getTime()));
  return new Map(ag.map((p, i) => [p.id, new Date(base + i * MS).toISOString()]));
}

/** Entrega agendada para depois da validade: a validade vira quando + 2 dias, para ela não sumir antes de sair. */
export function validadeAposAgendar(expiraEm: Date, quando: Date): Date {
  return quando.getTime() > expiraEm.getTime() ? new Date(quando.getTime() + 2 * 86400e3) : expiraEm;
}
