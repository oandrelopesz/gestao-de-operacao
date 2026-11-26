// Trava contra invenção de número, pura (sem Deno nem rede) para poder ser testada: rodar travar.test.ts com node --test.
export const numeros = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")).sort();

/** Números de `saidas` que não existem em `material`. Repetir número que já existe pode; criar não. */
export function numerosNovos(material: string, saidas: string[]): string[] {
  const orig = new Set(numeros(material));
  return numeros(saidas.join(" ")).filter((n) => !orig.has(n));
}

export type RespostaSemana =
  | { ok: true; texto: string; proximos: string[]; fechamento: string }
  | { ok: false; status: number; erro: string };

/** Lê o JSON da IA ({texto, proximos, fechamento}) e só o aceita se completo e sem número que não esteja no material enviado. */
export function lerSemana(bruto: string, material: string): RespostaSemana {
  const achado = bruto.match(/\{[\s\S]*\}/);
  let j: any = null;
  try { j = achado ? JSON.parse(achado[0]) : null; } catch { j = null; }
  const texto = typeof j?.texto === "string" ? j.texto.trim() : "";
  const proximos: string[] = Array.isArray(j?.proximos) ? j.proximos.map((x: unknown) => String(x).trim().replace(/^[-•]\s*/, "")).filter(Boolean) : [];
  const fechamento = typeof j?.fechamento === "string" ? j.fechamento.trim() : "";
  if (!texto || !proximos.length || !fechamento) return { ok: false, status: 502, erro: "A IA devolveu uma resposta incompleta. Tente de novo." };
  const sobra = numerosNovos(material, [texto, ...proximos, fechamento]);
  if (sobra.length) return { ok: false, status: 422, erro: `A IA acrescentou número que não estava no relatório (${sobra.join(", ")}). Descartado.` };
  return { ok: true, texto, proximos, fechamento };
}
