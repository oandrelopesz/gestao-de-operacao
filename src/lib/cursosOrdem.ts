// Ordenação dos cursos no hub de materiais. Sem alias "@/": roda no `node --test`.
export type ModoOrdem = "alfabetica" | "adicao" | "personalizada";

export interface CursoOrdenavel {
  id: string;
  nome: string;
  created_at: string | null;
  ordem_materiais: number | null;
  em_andamento: boolean | null;
}

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });

export function ordenarCursos<T extends CursoOrdenavel>(cursos: T[], modo: ModoOrdem): T[] {
  const r = [...cursos];
  if (modo === "alfabetica") return r.sort(porNome);
  if (modo === "adicao") {
    return r.sort((a, b) => {
      if (a.created_at === b.created_at) return porNome(a, b);
      if (a.created_at === null) return 1;
      if (b.created_at === null) return -1;
      return a.created_at < b.created_at ? -1 : 1;
    });
  }
  return r.sort((a, b) => {
    const x = a.ordem_materiais, y = b.ordem_materiais;
    if (x === null && y === null) return porNome(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    return x - y || porNome(a, b);
  });
}

/** Tira `id` e reinsere na posição que `destinoId` ocupava. Ids desconhecidos: devolve cópia igual. */
export function moverNaOrdem(ids: string[], id: string, destinoId: string): string[] {
  const de = ids.indexOf(id), para = ids.indexOf(destinoId);
  if (de < 0 || para < 0 || de === para) return [...ids];
  const r = ids.filter((x) => x !== id);
  r.splice(para, 0, id);
  return r;
}

export const ordemPersonalizadaDe = <T extends CursoOrdenavel>(cursos: T[]): string[] =>
  ordenarCursos(cursos, "personalizada").map((c) => c.id);
