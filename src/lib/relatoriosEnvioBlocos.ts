// Blocos da sequência de envio (puro, testável com node --test).
export type BlocoEnvio =
  | { tipo: "texto"; texto: string }
  | { tipo: "imagem"; imagem_caminho: string; legenda?: string }
  | { tipo: "relatorio" };
/** Garante um único bloco "relatorio", mantendo a posição do primeiro. */
export function normalizarBlocos(b: BlocoEnvio[] | null | undefined): BlocoEnvio[] {
  const lista = Array.isArray(b) ? b : [];
  const primeiro = lista.findIndex((x) => x.tipo === "relatorio");
  const sem = lista.filter((x) => x.tipo !== "relatorio");
  const posicao = primeiro < 0 ? sem.length : lista.slice(0, primeiro).length;
  return [...sem.slice(0, posicao), { tipo: "relatorio" }, ...sem.slice(posicao)];
}
