import { getConfig } from "@/lib/appConfig";
import { aplicarFaixasNps } from "@/lib/nps";
import { definirTolerancia } from "@/lib/financeiro";
import { FINANCEIRO_PADRAO, NPS_FAIXAS_PADRAO, validarFinanceiro, validarNpsFaixas } from "@/lib/regras";

/** Lê as regras do Admin e aplica. Devolve true se alguma difere do padrão (a tela deve recarregar). Valor inválido é ignorado. */
export async function carregarRegras(): Promise<boolean> {
  const [nps, fin] = await Promise.all([getConfig("nps_faixas", NPS_FAIXAS_PADRAO), getConfig("financeiro_regras", FINANCEIRO_PADRAO)]);
  let mudou = false;
  if (!validarNpsFaixas(nps) && JSON.stringify([nps.ancora, nps.saudavel, nps.em_risco]) !== JSON.stringify([NPS_FAIXAS_PADRAO.ancora, NPS_FAIXAS_PADRAO.saudavel, NPS_FAIXAS_PADRAO.em_risco])) { aplicarFaixasNps(nps); mudou = true; }
  if (!validarFinanceiro(fin) && fin.diasTolerancia !== FINANCEIRO_PADRAO.diasTolerancia) { definirTolerancia(fin.diasTolerancia); mudou = true; }
  return mudou;
}
