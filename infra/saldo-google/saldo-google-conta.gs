/**
 * Saldo real do Google Ads -> sistema Gestão de Operação (script de CONTA ÚNICA, sem MCC).
 * Instalar em Ferramentas > Scripts de cada conta. Roda de hora em hora. Só lê, não altera nada no Google Ads.
 */

var URL_SISTEMA = 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/saldo-real';
var CHAVE = 'COLE_AQUI_A_CHAVE';   // nunca commitar com a chave preenchida
var DRY_RUN = true;                // true = só Logger.log, não envia. Mude para false depois de conferir.

var Q_ORCAMENTO =
  'SELECT account_budget.status, account_budget.approved_spending_limit_micros, ' +
  'account_budget.adjusted_spending_limit_micros, account_budget.amount_served_micros, ' +
  'account_budget.approved_start_date_time, account_budget.approved_end_date_time ' +
  "FROM account_budget WHERE account_budget.status = 'APPROVED'";
var Q_CLIENTE = 'SELECT customer.status, customer.currency_code FROM customer LIMIT 1';

function main() {
  var id = String(AdsApp.currentAccount().getCustomerId()).replace(/\D/g, '');
  enviar(ler(id));
}

function ler(id) {
  var cli = AdsApp.search(Q_CLIENTE);
  var info = cli.hasNext() ? cli.next().customer : {};
  var moeda = info.currencyCode || 'BRL';
  var suspensa = info.status === 'SUSPENDED' || info.status === 'CANCELED';
  var agora = new Date().getTime();

  // Orçamento de conta: o aprovado em vigor com limite finito.
  var melhor = null, rs = AdsApp.search(Q_ORCAMENTO);
  while (rs.hasNext()) {
    var b = rs.next().accountBudget;
    var limite = b.adjustedSpendingLimitMicros || b.approvedSpendingLimitMicros;
    if (!limite) continue;
    var ini = b.approvedStartDateTime ? Date.parse(String(b.approvedStartDateTime).replace(' ', 'T')) : 0;
    var fim = b.approvedEndDateTime ? Date.parse(String(b.approvedEndDateTime).replace(' ', 'T')) : Infinity;
    if (ini > agora || fim < agora) continue;
    if (!melhor || ini > melhor.ini) melhor = { ini: ini, limite: Number(limite), gasto: Number(b.amountServedMicros || 0) };
  }
  if (melhor) {
    return { conta_id: id, tipo: 'orcamento_total', moeda: moeda,
      saldo: Math.max(0, melhor.limite - melhor.gasto) / 1e6, pagamento: suspensa ? 'desativada' : 'ok' };
  }
  // Sem orçamento de conta = cartão: não há saldo, só o estado (ativa ou suspensa).
  // Pré-paga/Pix TEM orçamento (limite = soma das recargas, gasto = custo acumulado): saldo = limite - gasto.
  return { conta_id: id, tipo: 'cartao', moeda: moeda, saldo: null, pagamento: suspensa ? 'desativada' : 'ok' };
}

function enviar(l) {
  if (DRY_RUN) { Logger.log('DRY_RUN ' + JSON.stringify(l)); return; }
  var r = UrlFetchApp.fetch(URL_SISTEMA, {
    method: 'post', contentType: 'application/json', headers: { 'x-saldo-key': CHAVE },
    payload: JSON.stringify(l), muteHttpExceptions: true
  });
  Logger.log(l.conta_id + ': HTTP ' + r.getResponseCode() + ' ' + r.getContentText());
}
