// Regras editáveis no Admin (guardadas em app_config). O padrão é o valor que o sistema já usava.
export interface NpsFaixas { ancora: number; saudavel: number; em_risco: number }
/** Nota mínima de cada faixa (a nota máxima é 50; abaixo de em_risco é crítico). */
export const NPS_FAIXAS_PADRAO: NpsFaixas = { ancora: 40, saudavel: 30, em_risco: 20 };

export function validarNpsFaixas(f: NpsFaixas): string | null {
  const v = [f?.ancora, f?.saudavel, f?.em_risco];
  if (v.some((n) => !Number.isInteger(n) || n < 1 || n > 50)) return "Use números inteiros de 1 a 50.";
  if (!(f.ancora > f.saudavel && f.saudavel > f.em_risco)) return "Âncora precisa ser maior que Saudável, e Saudável maior que Em risco.";
  return null;
}

export interface FinanceiroRegras { diasTolerancia: number }
export const FINANCEIRO_PADRAO: FinanceiroRegras = { diasTolerancia: 5 };

export function validarFinanceiro(r: FinanceiroRegras): string | null {
  const n = r?.diasTolerancia;
  if (!Number.isInteger(n) || n < 0 || n > 30) return "Use um número inteiro de dias, de 0 a 30.";
  return null;
}
