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

export type MensagemEnvio = { tipo: "texto"; texto: string } | { tipo: "imagem"; imagem_caminho: string; legenda?: string };
/** Mensagens de UM destino: o que vem antes do relatório sai uma vez, depois cada relatório, depois o que vem após uma vez. */
export function montarMensagens(blocos: BlocoEnvio[] | null | undefined, relatorios: string[]): MensagemEnvio[] {
  if (!relatorios.length) return [];
  const b = normalizarBlocos(blocos);
  const i = b.findIndex((x) => x.tipo === "relatorio");
  const fora = (l: BlocoEnvio[]) => l.filter((x): x is MensagemEnvio => x.tipo !== "relatorio");
  return [...fora(b.slice(0, i)), ...relatorios.map((texto) => ({ tipo: "texto" as const, texto })), ...fora(b.slice(i + 1))];
}
