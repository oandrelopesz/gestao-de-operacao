// rodar com: node --test supabase/functions/relatorios-meta/mapear.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { comId, extraWhatsapp, mapearInsights, mapearPeriodo, nomesUnicos, tiposDeAcao, tipoResultado } from "./mapear.ts";

test("tipo do resultado: alcance, compra, clique no link; nome repetido não soma o código; indicador novo não se mistura", () => {
  assert.equal(tipoResultado("reach"), 1);
  assert.equal(tipoResultado("actions:link_click"), 2);
  assert.equal(tipoResultado("actions:omni_purchase"), 3);
  assert.equal(tipoResultado(undefined), undefined);
  const novo = tipoResultado("actions:coisa_nova")!;
  assert.ok(novo >= 100 && novo === tipoResultado("actions:coisa_nova") && novo !== tipoResultado("actions:outra_coisa"));
  const d = (v: string) => ({ campaign_name: "A", date_start: "2026-11-01", spend: "1", results: [{ indicator: "actions:omni_purchase", values: [{ value: v }] }] });
  const [l] = mapearInsights([d("2"), d("3")], []);
  assert.equal(l.m.resultado_tipo, 3);
  assert.equal(l.m.resultados, 5);
});

const dia = { campaign_name: "C1", date_start: "2026-11-20", spend: "12.5", impressions: "1000", clicks: "40", inline_link_clicks: "25",
  actions: [{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: "4" }, { action_type: "lead", value: "2" }] };

test("conversa vira resultado, lead fica em leads, status e orçamento da campanha", () => {
  const [l] = mapearInsights([dia], [{ name: "C1", effective_status: "PAUSED", daily_budget: "5000" }]);
  assert.deepEqual(l.m, { investimento: 12.5, impressoes: 1000, cliques: 40, cliques_link: 25, resultados: 4, leads: 2, desativada: 1, orcamento: 50 });
});
test("sem conversa, lead vira resultado; campanha ativa", () => {
  const [l] = mapearInsights([{ ...dia, actions: [{ action_type: "lead", value: "3" }] }], [{ name: "C1", effective_status: "ACTIVE" }]);
  assert.equal(l.m.resultados, 3);
  assert.equal(l.m.desativada, 0);
  assert.equal("orcamento" in l.m, false);
});
test("results do Insights vira o resultado (compra, não só mensagem); linha sem results vale 0", () => {
  const compra = { ...dia, results: [{ indicator: "actions:omni_purchase", values: [{ value: "54" }] }] };
  const sem = { ...dia, campaign_name: "C2" };
  const ls = mapearInsights([compra, sem], []);
  assert.equal(ls[0].m.resultados, 54);
  assert.equal(ls[1].m.resultados, 0);
  assert.equal(mapearInsights([dia], [])[0].m.resultados, 4); // sem o campo em nenhuma linha: regra antiga
});
test("resultado = alcance não soma por dia: o do período vem em resultados_periodo", () => {
  const reach = { ...dia, results: [{ indicator: "reach", values: [{ value: "900" }] }] };
  const [l] = mapearInsights([reach], []);
  assert.equal(l.m.resultados, 0);
  assert.equal(l.m.resultados_periodo, 900);
  const [p] = mapearPeriodo([{ campaign_name: "A", reach: "1500", frequency: "2", results: [{ indicator: "reach", values: [{ value: "1500" }] }] }]);
  assert.equal(p.m.resultados_periodo, 1500);
  assert.equal("resultados_periodo" in mapearPeriodo([{ campaign_name: "B", reach: "5" }])[0].m, false);
});
test("sem orçamento diário, usa o vitalício (coluna Orçamento do Gerenciador)", () => {
  assert.equal(mapearInsights([dia], [{ name: "C1", lifetime_budget: "100000" }])[0].m.orcamento, 1000);
  assert.equal(mapearInsights([dia], [{ name: "C1", daily_budget: "6600", lifetime_budget: "100000" }])[0].m.orcamento, 66);
});
test("sem ações: zeros, sem valor_conversao", () => {
  const [l] = mapearInsights([{ campaign_name: "C2", date_start: "2026-11-20" }], []);
  assert.equal(l.m.resultados, 0);
  assert.equal("valor_conversao" in l.m, false);
});
test("tiposDeAcao conta os dias", () => assert.deepEqual(tiposDeAcao([dia, dia]), { "onsite_conversion.messaging_conversation_started_7d": 2, lead: 2 }));
test("visitas ao perfil: texto, lista ou ausente", () => {
  assert.equal(mapearInsights([{ ...dia, instagram_profile_visits: "7" }], [])[0].m.visitas_perfil, 7);
  assert.equal(mapearInsights([{ ...dia, instagram_profile_visits: [{ value: "3" }, { value: "2" }] }], [])[0].m.visitas_perfil, 5);
  assert.equal("visitas_perfil" in mapearInsights([dia], [])[0].m, false);
});
test("seguidores do Instagram: texto, lista ou ausente; campanhas homônimas no dia somam", () => {
  assert.equal(mapearInsights([{ ...dia, instagram_profile_follow: "8" }], [])[0].m.seguidores, 8);
  assert.equal(mapearInsights([{ ...dia, instagram_profile_follow: [{ value: "5" }] }], [])[0].m.seguidores, 5);
  assert.equal("seguidores" in mapearInsights([dia], [])[0].m, false);
  assert.equal(mapearInsights([{ ...dia, instagram_profile_follow: "8" }, { ...dia, instagram_profile_follow: "5" }], [])[0].m.seguidores, 13);
});
test("mesmo nome no mesmo dia soma numa linha só", () => {
  const ls = mapearInsights([dia, { ...dia, spend: "7.5" }], [{ name: "C1", effective_status: "ACTIVE" }]);
  assert.equal(ls.length, 1);
  assert.equal(ls[0].m.investimento, 20);
  assert.equal(ls[0].m.desativada, 0);
});

test("campanhas homônimas viram linhas separadas pelo ID, como no Gerenciador (Avelore nov/26: 5 'Nova campanha de Engajamento')", () => {
  const lista = [{ id: "120254559076800432", name: "E" }, { id: "120254572380990432", name: "E" }, { id: "1", name: "Única" }];
  const dia = [{ campaign_id: "120254559076800432", campaign_name: "E" }, { campaign_id: "1", campaign_name: "Única" }];
  const conj = [{ campaign_id: "120254572380990432", campaign_name: "E" }, { campaign_id: "120254572380990432", campaign_name: "E" }];
  const rep = nomesUnicos(lista, dia, conj);
  assert.deepEqual([...rep], ["E"]);
  assert.deepEqual(dia.map((r) => r.campaign_name), ["E #800432", "Única"]); // a homônima que não rodou neste dia segue separada pela lista da conta
  assert.deepEqual(conj.map((r) => r.campaign_name), ["E #990432", "E #990432"]); // mesmo ID em várias linhas não é homônima
  assert.equal(comId("E", "120254572380990432"), "E #990432");
});

test("alcance do período por campanha; nome repetido fica de fora", () => {
  const r = mapearPeriodo([{ campaign_name: "A", reach: "11032", frequency: "4.169054" }, { campaign_name: "B", reach: "1" }, { campaign_name: "B", reach: "2" }]);
  assert.deepEqual(r, [{ campanha: "A", m: { alcance: 11032, frequencia: 4.169054 } }]);
});

test("alcance do período soma quem viu no WhatsApp pelos conjuntos (Compizzo out/26 = Gerenciador)", () => {
  const camp = [{ campaign_name: "C", publisher_platform: "instagram", reach: "8604" }, { campaign_name: "C", publisher_platform: "whatsapp", reach: "769" }];
  const conj = [{ campaign_name: "C", publisher_platform: "whatsapp", reach: "12835" }, { campaign_name: "C", publisher_platform: "facebook", reach: "3440" }];
  const extra = extraWhatsapp(camp, conj);
  const [p] = mapearPeriodo([{ campaign_name: "C", reach: "14104", frequency: "2.994257", impressions: "42231" }], extra);
  assert.equal(p.m.alcance, 26170);
  assert.equal(p.m.frequencia, 42231 / 26170);
  const [s] = mapearPeriodo([{ campaign_name: "D", reach: "10", frequency: "2", impressions: "20" }], extra);
  assert.deepEqual(s.m, { alcance: 10, frequencia: 2 }); // sem WhatsApp, igual à API
});

test("pessoas que lembram do anúncio (estimated_ad_recallers) não somam por dia: valem pelo período", () => {
  const rec = { campaign_name: "R", date_start: "2026-11-20", spend: "10", results: [{ indicator: "estimated_ad_recallers", values: [{ value: "570" }] }] };
  const [d] = mapearInsights([rec as never], []);
  assert.equal(d.m.resultados, 0);
  assert.equal(d.m.resultados_periodo, 570);
  const [p] = mapearPeriodo([{ campaign_name: "R", reach: "9000", frequency: "2", results: rec.results }]);
  assert.equal(p.m.resultados_periodo, 570);
});

test("sem results na Meta: campanha de Cadastros (OUTCOME_LEADS) tem o lead como resultado, não a conversa", () => {
  const r = { campaign_name: "F", date_start: "2026-11-01", spend: "10", actions: [{ action_type: "lead", value: "2" }, { action_type: "onsite_conversion.messaging_conversation_started_7d", value: "1" }] };
  assert.equal(mapearInsights([r as never], [{ name: "F", objective: "OUTCOME_LEADS" }])[0].m.resultados, 2);
  assert.equal(mapearInsights([r as never], [{ name: "F", objective: "OUTCOME_ENGAGEMENT" }])[0].m.resultados, 1);
});
