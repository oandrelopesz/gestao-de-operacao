// Varredura Meta: API (pela função relatorios-meta, ação conferir, só leitura) x soma do banco, por campanha, nos 4 períodos.
// Uso: node conferir-meta.mjs [BM] [conta_id]   ->  resumo no terminal e detalhes em %TEMP%\conferencia-meta.json
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { conectar } from "../migracao/conexao.mjs";
import { chamar } from "./chamar.mjs";
import { PERIODOS } from "./periodos.mjs";
import { comparar, somarBanco } from "./comparar.mjs";

const [bmFiltro, contaFiltro] = process.argv.slice(2);
const c = await conectar();
const { rows: contas } = await c.query(`select id, conta_id, conta_nome, grupo from relatorios_contas where plataforma='meta' and ativa and cliente_id is not null
  and ($1::text is null or grupo=$1) and ($2::text is null or conta_id=$2) order by grupo, conta_nome`, [bmFiltro || null, contaFiltro || null]);
const detalhes = [], resumo = [];
async function uma({ id, conta_id, conta_nome, grupo }) {
  let r;
  try { r = (await chamar({ acao: "conferir", bm: grupo, conta: conta_id, periodos: PERIODOS })).resultado?.[0]; } catch (e) { r = { ok: false, erro: e.message }; }
  if (!r?.ok) { resumo.push({ bm: grupo, conta: conta_nome, erro: (r?.erro ?? "sem resposta").slice(0, 110) }); return; }
  const { rows } = await c.query(`select campanha, data::text as data, data_fim::text as data_fim, m from relatorios_metricas_dia where conta=$1 and data>='2026-11-13'`, [id]);
  const lin = { bm: grupo, conta: conta_nome };
  for (const [ini, fim] of PERIODOS) {
    const api = r.periodos[`${ini}|${fim}`] ?? {};
    const div = comparar(somarBanco(rows, ini, fim), api);
    // Explicadas (não são erro do banco): a Meta não devolve `results` no período dessas campanhas, então o "api" de resultados é só a regra de reserva;
    // o banco soma o `results` de cada dia (= coluna Resultados do Gerenciador). Visitas ao perfil por período são de pessoas únicas, o dia a dia soma a mesma pessoa de novo.
    for (const d of div) d.explicada = (d.metrica === "resultados" && !(d.campanha in (r.indicadores ?? {}))) || (d.metrica === "visitas_perfil" && d.banco > d.api);
    const reais = div.filter((d) => !d.centavos && !d.explicada);
    lin[`${ini.slice(5)}..${fim.slice(5)}`] = reais.length ? `${reais.length} dif` : div.some((d) => !d.explicada) ? "~centavos" : div.length ? "explicada" : "ok";
    for (const d of div) detalhes.push({ bm: grupo, conta: conta_nome, periodo: `${ini}..${fim}`, ...d });
  }
  resumo.push(lin);
}
const fila = [...contas];
await Promise.all([0, 1, 2].map(async () => { while (fila.length) await uma(fila.shift()); }));
await c.end();
resumo.sort((a, b) => (a.bm + a.conta).localeCompare(b.bm + b.conta));
console.table(resumo);
const arq = join(process.env.TEMP || ".", "conferencia-meta.json");
writeFileSync(arq, JSON.stringify(detalhes, null, 1));
const reais = detalhes.filter((d) => !d.centavos && !d.explicada), expl = detalhes.filter((d) => d.explicada).length;
console.log(`contas: ${contas.length} | divergências reais: ${reais.length} | explicadas: ${expl} | só centavos: ${detalhes.length - reais.length - expl} | detalhes: ${arq}`);
