// Sincroniza (grava no banco) as contas Meta ligadas a clientes, uma conta por chamada, em janelas de até 30 dias.
// Uso: node sincronizar.mjs "<BM>" [conta_id]
import { conectar } from "../migracao/conexao.mjs";
import { chamar } from "./chamar.mjs";
import { JANELAS } from "./periodos.mjs";

const [bm, so] = process.argv.slice(2);
const c = await conectar();
const { rows } = await c.query(`select conta_id, conta_nome from relatorios_contas where plataforma='meta' and grupo=$1 and ativa and cliente_id is not null order by conta_nome`, [bm]);
await c.end();
const dia = (d) => d.toISOString().slice(0, 10), mais = (d, n) => dia(new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 864e5));
/** Conta grande estoura a Meta ("Service temporarily unavailable"): refaz em pedaços de 9 dias e cada período fechado numa chamada própria. */
async function emPedacos(bm, conta_id, j) {
  let ok = 0;
  for (let d = j.desde; d <= j.ate; d = mais(d, 9)) {
    const f = mais(d, 8) < j.ate ? mais(d, 8) : j.ate;
    const x = (await chamar({ acao: "sincronizar", bm, conta: conta_id, desde: d, ate: f })).resultado?.[0] ?? {};
    if (!x.ok) return `ERRO ${x.erro}`; ok += x.linhas;
  }
  for (const p of j.periodos) {
    const x = (await chamar({ acao: "sincronizar", bm, conta: conta_id, desde: j.ate, ate: j.ate, periodos: [p] })).resultado?.[0] ?? {};
    if (!x.ok) return `ERRO ${x.erro}`;
  }
  return `ok(pedaços) ${ok}l`;
}
for (const { conta_id, conta_nome } of rows.filter((r) => !so || r.conta_id === so)) {
  const partes = [];
  for (const j of JANELAS) {
    try {
      const r = await chamar({ acao: "sincronizar", bm, conta: conta_id, ...j });
      const x = r.resultado?.[0] ?? {};
      partes.push(x.ok ? `ok ${x.linhas}l/${x.periodos}p` : await emPedacos(bm, conta_id, j));
    } catch (e) { partes.push(`FALHA ${e.message.slice(0, 120)}`); }
  }
  console.log(conta_nome.padEnd(40), conta_id, partes.join(" | "));
}
