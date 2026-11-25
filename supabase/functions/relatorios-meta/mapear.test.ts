// rodar com: node --test supabase/functions/relatorios-meta/mapear.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { mapearInsights, mapearPeriodo, tiposDeAcao } from "./mapear.ts";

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
test("mesmo nome no mesmo dia soma numa linha só", () => {
  const ls = mapearInsights([dia, { ...dia, spend: "7.5" }], [{ name: "C1", effective_status: "ACTIVE" }]);
  assert.equal(ls.length, 1);
  assert.equal(ls[0].m.investimento, 20);
  assert.equal(ls[0].m.desativada, 0);
});

test("alcance do período por campanha; nome repetido fica de fora", () => {
  const r = mapearPeriodo([{ campaign_name: "A", reach: "11032", frequency: "4.169054" }, { campaign_name: "B", reach: "1" }, { campaign_name: "B", reach: "2" }]);
  assert.deepEqual(r, [{ campanha: "A", m: { alcance: 11032, frequencia: 4.169054 } }]);
});
