// Converte a conta de anúncio da Meta em leitura de saldo. Valores da Meta vêm em centavos, como texto.
export type ContaMeta = { account_status?: number; spend_cap?: string | null; amount_spent?: string | null; is_prepay_account?: boolean; funding_source_details?: { type?: number; display_string?: string } };
export type Leitura = { tipo: "prepago" | "cartao" | "orcamento_total"; saldo: number | null; pagamento: "ok" | "pendente" | "graca" | "desativada" };

// ponytail: só 3, 9 e 2 viram alerta de pagamento; outros status (ex.: 101 fechada) ficam "ok". Ampliar se a Meta mostrar outro caso real.
const PAGAMENTO: Record<number, Leitura["pagamento"]> = { 3: "pendente", 9: "graca", 2: "desativada" };

/** "Saldo disponível (R$ 1.234,56)" vira 1234.56. Só vale para texto de saldo; cartão ("Visa ····1234") dá null. */
export function saldoDoTexto(t?: string): number | null {
  if (!t || !/saldo|dispon|balance|available/i.test(t)) return null;
  const m = t.match(/(\d{1,3}(?:\.\d{3})*,\d{2}|\d{1,3}(?:,\d{3})*\.\d{2})/);
  if (!m) return null;
  const v = m[1];
  return Number(v.lastIndexOf(",") > v.lastIndexOf(".") ? v.replace(/\./g, "").replace(",", ".") : v.replace(/,/g, ""));
}

export function lerConta(c: ContaMeta): Leitura {
  const pagamento = PAGAMENTO[c.account_status ?? 1] ?? "ok";
  // O texto "Saldo disponível (R$...)" é o número do Gerenciador; spend_cap - amount_spent dá ~12% a menos (8 contas conferidas em 11/12/2026).
  const fundos = saldoDoTexto(c.funding_source_details?.display_string);
  if (fundos !== null) return { tipo: "prepago", saldo: fundos, pagamento };
  const cap = Number(c.spend_cap ?? 0);
  if (!(cap > 0)) return { tipo: "cartao", saldo: null, pagamento };
  const saldo = Math.max(0, Math.round(cap - Number(c.amount_spent ?? 0))) / 100;
  return { tipo: c.is_prepay_account ? "prepago" : "orcamento_total", saldo, pagamento };
}
