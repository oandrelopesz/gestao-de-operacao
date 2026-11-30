// Chamada à Evolution API por instância. "{i}" no caminho vira o nome da instância.
export interface Inst { instancia: string; chave: string }
export const instBusiness = (): Inst => ({ instancia: Deno.env.get("EVOLUTION_INSTANCE")!, chave: Deno.env.get("EVOLUTION_INSTANCE_KEY")! });
/** Instância "André Lopes - API", só para avisar o André (nunca para cliente). */
export function instAviso(): Inst | null {
  const instancia = Deno.env.get("RESUMO_INSTANCE"), chave = Deno.env.get("RESUMO_INSTANCE_KEY");
  return instancia && chave ? { instancia, chave } : null;
}
export const evo = (i: Inst, caminho: string, init: RequestInit = {}) =>
  fetch(`${Deno.env.get("EVOLUTION_URL")}${caminho.replace("{i}", encodeURIComponent(i.instancia))}`, {
    ...init,
    headers: { apikey: i.chave, "Content-Type": "application/json" },
  });
