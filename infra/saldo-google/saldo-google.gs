/**
 * Saldo real do Google Ads -> sistema Gestão de Operação (script de CONTA DE GERENTE / MCC).
 * Roda de hora em hora. Para cada conta gerenciada lê o orçamento da conta (account_budget) e envia o saldo.
 * Só lê. Não altera nada no Google Ads.
 */

// ===== CONFIGURAÇÃO =====
var URL_SISTEMA = 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/saldo-real';
var CHAVE = 'COLE_AQUI_A_CHAVE';      // valor entregue em separado (SALDO_GOOGLE_KEY). Nunca publique este arquivo com a chave preenchida.
var DRY_RUN = true;                   // true = só escreve no log (Logger.log), não envia nada. Mude para false depois de conferir.
// IDs (só números ou com traços) das contas que o André confirmou serem de CARTÃO. Delas o script envia só o estado
// (ativa ou suspensa). Conta fora desta lista e sem orçamento de conta é IGNORADA (provavelmente pré-paga/Pix, que a API não deixa ler).
var CONTAS_CARTAO = [];
// Se não estiver vazio, só estas contas são processadas (útil para testar). Vazio = todas as gerenciadas.
var SOMENTE_CONTAS = [];

var Q_ORCAMENTO =
  'SELECT account_budget.status, account_budget.approved_spending_limit_micros, ' +
  'account_budget.adjusted_spending_limit_micros, account_budget.amount_served_micros, ' +
  'account_budget.approved_start_date_time, account_budget.approved_end_date_time ' +
  "FROM account_budget WHERE account_budget.status = 'APPROVED'";
var Q_CLIENTE = 'SELECT customer.status, customer.currency_code FROM customer LIMIT 1';

function digitos(s) { return String(s).replace(/\D/g, ''); }
function lista(a) { return a.map(digitos); }

function main() {
  var cartao = lista(CONTAS_CARTAO), so = lista(SOMENTE_CONTAS);
  var it = AdsManagerApp.accounts().get();
  while (it.hasNext()) {
    var conta = it.next();
    var id = digitos(conta.getCustomerId());
    if (so.length && so.indexOf(id) < 0) continue;
    try {
      AdsManagerApp.select(conta);
      var leitura = ler(id, cartao.indexOf(id) >= 0);
      if (!leitura) { Logger.log(id + ': ignorada (sem orçamento de conta e fora de CONTAS_CARTAO)'); continue; }
      enviar(leitura);
    } catch (e) {
      Logger.log(id + ': ERRO ' + e);   // erro em uma conta não para as outras
    }
  }
}

function ler(id, ehCartao) {
  var cli = AdsApp.search(Q_CLIENTE);
  var info = cli.hasNext() ? cli.next().customer : {};
  var moeda = info.currencyCode || 'BRL';
  var suspensa = info.status === 'SUSPENDED' || info.status === 'CANCELED';
  var agora = new Date().getTime();

  // Orçamento de conta: escolhe o aprovado que está em vigor e tem limite finito.
  var melhor = null, rs = AdsApp.search(Q_ORCAMENTO);
  while (rs.hasNext()) {
    var b = rs.next().accountBudget;
    var limite = b.adjustedSpendingLimitMicros || b.approvedSpendingLimitMicros;
    if (!limite) continue;                                   // sem limite finito (ilimitado): não dá saldo
    var ini = b.approvedStartDateTime ? Date.parse(String(b.approvedStartDateTime).replace(' ', 'T')) : 0;
    var fim = b.approvedEndDateTime ? Date.parse(String(b.approvedEndDateTime).replace(' ', 'T')) : Infinity;
    if (ini > agora || fim < agora) continue;
    if (!melhor || ini > melhor.ini) melhor = { ini: ini, limite: Number(limite), gasto: Number(b.amountServedMicros || 0) };
  }
  if (melhor) {
    return { conta_id: id, tipo: 'orcamento_total', moeda: moeda,
      saldo: Math.max(0, melhor.limite - melhor.gasto) / 1e6,
      pagamento: suspensa ? 'desativada' : 'ok' };
  }
  if (ehCartao) return { conta_id: id, tipo: 'cartao', moeda: moeda, saldo: null, pagamento: suspensa ? 'desativada' : 'ok' };
  return null;
}

function enviar(l) {
  if (DRY_RUN) { Logger.log('DRY_RUN ' + JSON.stringify(l)); return; }
  var r = UrlFetchApp.fetch(URL_SISTEMA, {
    method: 'post', contentType: 'application/json', headers: { 'x-saldo-key': CHAVE },
    payload: JSON.stringify(l), muteHttpExceptions: true
  });
  Logger.log(l.conta_id + ': HTTP ' + r.getResponseCode() + ' ' + r.getContentText());   // a chave nunca é impressa
}
