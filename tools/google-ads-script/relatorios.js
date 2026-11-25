// tools/google-ads-script/relatorios.js
// Google Ads Script: envia campanha x dia dos últimos 60 dias para o Gestão de Operação (aba Relatórios).
// Colar em cada conta (Ferramentas > Ações em massa > Scripts), autorizar e agendar diário, faixa 01:00 a 02:00 (padrão).
// A CHAVE e a URL abaixo são preenchidas na hora de colar (a chave fica em %USERPROFILE%\.gestao\relatorios.env, nunca no repositório).
var URL = "https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-ingest";
var CHAVE = "COLE_A_CHAVE_AQUI";
var DIAS = 60;

function main() {
  var conta = AdsApp.currentAccount();
  var tz = conta.getTimeZone();
  var fim = new Date(Date.now() - 86400000); // ontem: roda às 01h, hoje ainda está quase vazio
  var ini = new Date(fim.getTime() - (DIAS - 1) * 86400000);
  var fmt = function (d) { return Utilities.formatDate(d, tz, "yyyy-MM-dd"); };

  var gaql =
    "SELECT campaign.name, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, " +
    "metrics.conversions, metrics.conversions_value, metrics.search_impression_share, campaign_budget.amount_micros, campaign.status " +
    "FROM campaign WHERE segments.date BETWEEN '" + fmt(ini) + "' AND '" + fmt(fim) + "' AND campaign.status != 'REMOVED'";

  var linhas = [];
  var it = AdsApp.search(gaql);
  while (it.hasNext()) {
    var r = it.next();
    var m = {
      investimento: Number(r.metrics.costMicros) / 1e6,
      impressoes: Number(r.metrics.impressions),
      cliques: Number(r.metrics.clicks),
      conversoes: Number(r.metrics.conversions),
      valor_conversao: Number(r.metrics.conversionsValue),
      orcamento: Number(r.campaignBudget.amountMicros) / 1e6,
      desativada: String(r.campaign.status) === "ENABLED" ? 0 : 1 // pausada ou sem status legível conta como desativada
    };
    var p = r.metrics.searchImpressionShare;       // 0..1; vem texto ("< 10%") quando é muito baixo
    if (typeof p === "number" && isFinite(p)) m.parcela_impressoes = p * 100;
    linhas.push({ campanha: r.campaign.name, data: r.segments.date, m: m });
  }

  var id = conta.getCustomerId(); // 123-456-7890
  var res = UrlFetchApp.fetch(URL, {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { "x-relatorios-key": CHAVE },
    payload: JSON.stringify({ conta_id: id, conta_nome: conta.getName(), login: "",linhas: linhas })
  });
  Logger.log(id + " " + linhas.length + " linhas -> HTTP " + res.getResponseCode() + " " + res.getContentText());
  if (res.getResponseCode() !== 200) throw new Error("Envio falhou: " + res.getContentText());
}
