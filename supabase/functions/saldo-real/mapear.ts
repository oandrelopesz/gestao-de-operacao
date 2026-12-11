// Converte a conta de anúncio da Meta em leitura de saldo. Valores da Meta vêm em centavos, como texto.
export type ContaMeta = { account_status?: number; spend_cap?: string | null; amount_spent?: string | null; is_prepay_account?: boolean };
export type Leitura = { tipo: "prepago" | "cartao" | "orcamento_total"; saldo: number | null; pagamento: "ok" | "pendente" | "graca" | "desativada" };

// ponytail: só 3, 9 e 2 viram alerta de pagamento; outros status (ex.: 101 fechada) ficam "ok". Ampliar se a Meta mostrar outro caso real.
const PAGAMENTO: Record<number, Leitura["pagamento"]> = { 3: "pendente", 9: "graca", 2: "desativada" };

export function lerConta(c: ContaMeta): Leitura {
  const pagamento = PAGAMENTO[c.account_status ?? 1] ?? "ok";
  const cap = Number(c.spend_cap ?? 0);
  if (!(cap > 0)) return { tipo: "cartao", saldo: null, pagamento };
  const saldo = Math.max(0, Math.round(cap - Number(c.amount_spent ?? 0))) / 100;
  return { tipo: c.is_prepay_account ? "prepago" : "orcamento_total", saldo, pagamento };
}
