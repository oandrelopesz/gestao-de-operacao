// Lê o que o navegador entrega num arrastar-e-soltar, incluindo pastas (webkitGetAsEntry). `nome` leva o caminho relativo.
async function lerEntrada(e: any, base: string, saida: { file: File; nome: string }[]): Promise<void> {
  if (e.isFile) {
    const file: File = await new Promise((res, rej) => e.file(res, rej));
    saida.push({ file, nome: base + file.name });
  } else if (e.isDirectory) {
    const leitor = e.createReader();
    for (;;) { // readEntries devolve em lotes até vir vazio
      const lote: any[] = await new Promise((res, rej) => leitor.readEntries(res, rej));
      if (!lote.length) break;
      for (const f of lote) await lerEntrada(f, `${base}${e.name}/`, saida);
    }
  }
}
export async function arquivosDoDrop(dt: DataTransfer): Promise<{ file: File; nome: string }[]> {
  const saida: { file: File; nome: string }[] = [];
  const entradas = Array.from(dt.items ?? []).map((i) => (i as any).webkitGetAsEntry?.()).filter(Boolean);
  if (entradas.length) for (const e of entradas) await lerEntrada(e, "", saida);
  else for (const file of Array.from(dt.files)) saida.push({ file, nome: file.name });
  return saida;
}
