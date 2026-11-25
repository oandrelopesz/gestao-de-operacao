// supabase/functions/relatorios-ingest/validar.ts
// ponytail: lista repetida de src/lib/relatoriosCalculo.ts (CHAVES do Google); manter junto.
const PERMITIDAS = ["investimento", "impressoes", "cliques", "conversoes", "valor_conversao", "parcela_impressoes", "orcamento", "desativada"];

export interface Envio {
  conta_id: string; conta_nome: string; login: string;
  linhas: { campanha: string; data: string; m: Record<string, number> }[];
}
type Res = { ok: true; envio: Envio } | { ok: false; erro: string };
const falha = (erro: string): Res => ({ ok: false, erro });

export function validarEnvio(corpo: unknown): Res {
  if (!corpo || typeof corpo !== "object") return falha("corpo inválido");
  const c = corpo as Record<string, unknown>;
  if (typeof c.conta_id !== "string" || !/^(\d{3}-\d{3}-\d{4}|\d{10})$/.test(c.conta_id)) return falha("conta_id inválido");
  if (typeof c.conta_nome !== "string" || !c.conta_nome.trim() || c.conta_nome.length > 200) return falha("conta_nome inválido");
  if (typeof c.login !== "string" || c.login.length > 200) return falha("login inválido");
  if (!Array.isArray(c.linhas) || c.linhas.length > 5000) return falha("linhas inválidas (máximo 5000)");
  for (const l of c.linhas as Record<string, unknown>[]) {
    if (!l || typeof l.campanha !== "string" || !l.campanha.trim() || l.campanha.length > 200) return falha("campanha inválida");
    if (typeof l.data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(l.data) || Number.isNaN(Date.parse(l.data))) return falha("data inválida");
    if (!l.m || typeof l.m !== "object") return falha("métricas inválidas");
    for (const [k, v] of Object.entries(l.m as Record<string, unknown>)) {
      if (!PERMITIDAS.includes(k)) return falha(`métrica desconhecida: ${k}`);
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return falha(`valor inválido em ${k}`);
    }
  }
  return { ok: true, envio: c as unknown as Envio };
}
