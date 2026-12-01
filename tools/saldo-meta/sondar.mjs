// Sonda SÓ LEITURA da Meta: o que cada conta de anúncio devolve de saldo e pagamento. Não imprime token.
// Uso: node tools/saldo-meta/sondar.mjs  (lê ~/.gestao/meta-tokens.env)
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
const env = Object.fromEntries(readFileSync(homedir() + "/.gestao/meta-tokens.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }));
const API = "https://graph.facebook.com/v24.0";
const get = async (tk, caminho, q = {}) => {
  const r = await fetch(`${API}/${caminho}?${new URLSearchParams(q)}`, { headers: { Authorization: `Bearer ${tk}` } });
  const j = await r.json();
  if (!r.ok) throw new Error(`${r.status} cod ${j?.error?.code}: ${String(j?.error?.message).split(tk).join("***")}`);
  return j;
};
const BASE = "account_id,name,account_status,currency";
const EXTRA = ["disable_reason", "balance", "amount_spent", "spend_cap", "is_prepay_account", "funding_source", "funding_source_details"];
const saida = [];
for (const [chave, tk] of Object.entries(env)) {
  if (!chave.startsWith("META_TOKEN_")) continue;
  try {
    const contas = [];
    let j = await get(tk, "me/adaccounts", { fields: BASE, limit: "200" });
    contas.push(...j.data);
    while (j.paging?.cursors?.after && j.paging?.next) { j = await get(tk, "me/adaccounts", { fields: BASE, limit: "200", after: j.paging.cursors.after }); contas.push(...j.data); }
    for (const c of contas) {
      const r = { bm: chave.replace("META_TOKEN_", ""), ...c, campos: {} };
      for (const f of EXTRA) { // um campo por vez: mostra exatamente qual a Meta nega
        try { const v = await get(tk, "act_" + c.account_id, { fields: f }); r.campos[f] = v[f] ?? null; } catch (e) { r.campos[f] = "ERRO " + e.message; }
      }
      saida.push(r);
    }
  } catch (e) { saida.push({ bm: chave, erro: String(e.message) }); }
}
console.log(JSON.stringify(saida, null, 1));
