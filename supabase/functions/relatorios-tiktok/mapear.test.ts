import { test } from "node:test";
import assert from "node:assert/strict";
import { mapearReport } from "./mapear.ts";

test("mapeia campanha x dia", () => {
  const l = mapearReport([{
    dimensions: { campaign_id: "1", stat_time_day: "2026-11-20 00:00:00" },
    metrics: { campaign_name: "Camp A", spend: "12.5", impressions: "1000", clicks: "30", conversion: "4", profile_visits: "9", reach: "800" },
  }]);
  assert.equal(l.length, 1);
  assert.equal(l[0].data, "2026-11-20");
  assert.equal(l[0].campanha, "Camp A");
  assert.deepEqual(l[0].m, { investimento: 12.5, impressoes: 1000, cliques: 30, cliques_link: 30, resultados: 4, leads: 4, visitas_perfil: 9, alcance: 800 });
});

test("descarta linha sem data válida e não inventa visitas", () => {
  const l = mapearReport([
    { dimensions: {}, metrics: { spend: "1" } },
    { dimensions: { stat_time_day: "2026-11-21 00:00:00" }, metrics: { spend: "1" } },
  ]);
  assert.equal(l.length, 1);
  assert.equal(l[0].m.visitas_perfil, undefined);
});
