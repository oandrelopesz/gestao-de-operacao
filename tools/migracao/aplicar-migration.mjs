// Aplica um .sql de supabase/migrations no banco de produção, numa transação, e registra a versão no histórico
// do Supabase (supabase_migrations.schema_migrations). Versão e nome saem do nome do arquivo.
// Uso: node tools/migracao/aplicar-migration.mjs supabase/migrations/20261118220000_demandas_agendadas.sql
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { conectar } from "./conexao.mjs";

const arquivo = process.argv[2];
const m = arquivo && basename(arquivo).match(/^(\d{14})_(.+)\.sql$/);
if (!m) throw new Error("uso: node aplicar-migration.mjs supabase/migrations/AAAAMMDDHHMMSS_nome.sql");
const c = await conectar();
try {
  await c.query("BEGIN");
  await c.query(readFileSync(arquivo, "utf8"));
  await c.query(
    "INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [m[1], m[2]]);
  await c.query("COMMIT");
  console.log(`aplicada e registrada: ${m[1]}_${m[2]}`);
} catch (e) {
  await c.query("ROLLBACK");
  console.error("ERRO", e.message);
  process.exitCode = 1;
} finally {
  await c.end();
}
