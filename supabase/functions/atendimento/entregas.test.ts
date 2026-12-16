// rodar com: node --test supabase/functions/atendimento/entregas.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { horariosDosPassos, reordenarHorarios, validadeAposAgendar } from "./entregas.ts";

test("horariosDosPassos: um passo a cada 3 s a partir de quando", () => {
  const h = horariosDosPassos(new Date("2026-12-17T12:00:00.000Z"), 3);
  assert.deepEqual(h, ["2026-12-17T12:00:00.000Z", "2026-12-17T12:00:03.000Z", "2026-12-17T12:00:06.000Z"]);
});

test("reordenarHorarios: só os agendados, a partir do menor horário, na nova ordem", () => {
  const m = reordenarHorarios([
    { id: "c", agendadaPara: "2026-12-17T12:00:06.000Z" },
    { id: "r", agendadaPara: null },
    { id: "a", agendadaPara: "2026-12-17T12:00:00.000Z" },
  ]);
  assert.equal(m.size, 2);
  assert.equal(m.get("c"), "2026-12-17T12:00:00.000Z");
  assert.equal(m.get("a"), "2026-12-17T12:00:03.000Z");
  assert.equal(m.has("r"), false);
});

test("validadeAposAgendar: estende para quando + 2 dias só se passar da validade", () => {
  const exp = new Date("2026-12-18T10:00:00.000Z");
  assert.equal(validadeAposAgendar(exp, new Date("2026-12-17T09:00:00.000Z")).toISOString(), exp.toISOString());
  assert.equal(validadeAposAgendar(exp, new Date("2026-12-20T09:00:00.000Z")).toISOString(), "2026-12-22T09:00:00.000Z");
});
