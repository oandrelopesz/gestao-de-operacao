// rodar com: node --test supabase/functions/saldo-real/mapear.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { lerConta } from "./mapear.ts";

test("pré-pago: saldo = spend_cap - amount_spent, em reais", () => {
  assert.deepEqual(lerConta({ account_status: 1, spend_cap: "50000", amount_spent: "12345", is_prepay_account: true }),
    { tipo: "prepago", saldo: 376.55, pagamento: "ok" });
});
test("cap com gasto acima do cap não fica negativo", () => {
  assert.equal(lerConta({ spend_cap: "1000", amount_spent: "1500", is_prepay_account: true }).saldo, 0);
});
test("sem cap (0 ou ausente) é cartão e não tem saldo", () => {
  assert.deepEqual(lerConta({ account_status: 1, spend_cap: "0", amount_spent: "999", is_prepay_account: false }),
    { tipo: "cartao", saldo: null, pagamento: "ok" });
  assert.equal(lerConta({ account_status: 1 }).tipo, "cartao");
});
test("cap em conta não pré-paga é orçamento total", () => {
  const l = lerConta({ spend_cap: "20000", amount_spent: "5000", is_prepay_account: false });
  assert.deepEqual([l.tipo, l.saldo], ["orcamento_total", 150]);
});
test("status de pagamento: 3 pendente, 9 graça, 2 desativada, resto ok", () => {
  assert.equal(lerConta({ account_status: 3 }).pagamento, "pendente");
  assert.equal(lerConta({ account_status: 9 }).pagamento, "graca");
  assert.equal(lerConta({ account_status: 2 }).pagamento, "desativada");
  assert.equal(lerConta({ account_status: 1 }).pagamento, "ok");
  assert.equal(lerConta({ account_status: 101 }).pagamento, "ok");
});
test("texto de saldo manda sobre spend_cap - amount_spent (pré-pago real)", () => {
  const l = lerConta({ account_status: 1, spend_cap: "50000", amount_spent: "12345", is_prepay_account: true, funding_source_details: { type: 20, display_string: "Saldo disponível (R$249,69 BRL)" } });
  assert.deepEqual([l.tipo, l.saldo], ["prepago", 249.69]);
});
test("cartão com saldo recarregado por Pix vira pré-pago com o saldo do texto", () => {
  const l = lerConta({ account_status: 1, spend_cap: "0", funding_source_details: { display_string: "Saldo disponível (R$1.234,56)" } });
  assert.deepEqual([l.tipo, l.saldo], ["prepago", 1234.56]);
  assert.equal(lerConta({ spend_cap: "0", funding_source_details: { display_string: "Visa ····1234" } }).tipo, "cartao");
});
