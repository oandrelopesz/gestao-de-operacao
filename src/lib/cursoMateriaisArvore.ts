// Regras puras dos materiais dos cursos (spec 2026-11-22-materiais-dos-cursos-design.md).
// Sem alias "@/" e sem dependências: roda no navegador e no `node --test`.
import type { NoDoc } from "./notasDoc.ts";

export type TipoMaterial = "pasta" | "arquivo" | "link" | "nota";

export interface Material {
  id: string;
  curso_id: string;
  parent_id: string | null;
  tipo: TipoMaterial;
  nome: string;
  descricao: string | null;
  ordem: number;
  storage_path: string | null;
  arquivo_nome: string | null;
  tamanho: number | null;
  /** link (obrigatório) e pasta (opcional: link da aula) */
  url: string | null;
  /** só nota */
  doc: NoDoc | null;
  conteudo: string | null;
  created_at: string;
  updated_at: string;
}

export const CURSO_MATERIAL_TAMANHO_MAX_MB = 200;
export const R2_GRATIS_BYTES = 10 * 1024 ** 3;
export const ZIP_MAX_BYTES = 300 * 1024 * 1024;
export const TEXTO_MAX_BYTES = 2 * 1024 * 1024;

export const acimaDoLimite = (bytes: number) => bytes > CURSO_MATERIAL_TAMANHO_MAX_MB * 1024 * 1024;

const LIXO = new Set([".ds_store", "thumbs.db", "desktop.ini"]);
export const ehLixo = (nome: string) => LIXO.has(nome.toLowerCase()) || nome.startsWith("._");

/**
 * Lê os caminhos relativos de uma pasta arrastada/escolhida (`webkitRelativePath`) e devolve as pastas a criar
 * (únicas, pai antes do filho) e, para cada arquivo, em que pasta (lista de nomes) ele fica. Lixo de sistema sai.
 */
export function planoDeUpload<T extends { name: string; webkitRelativePath?: string }>(files: T[]) {
  const pastas: string[][] = [];
  const vistas = new Set<string>();
  const itens: { dirs: string[]; arquivo: T }[] = [];
  for (const arquivo of files) {
    if (ehLixo(arquivo.name)) continue;
    const partes = (arquivo.webkitRelativePath || "").split("/").filter(Boolean);
    const dirs = partes.length > 1 ? partes.slice(0, -1) : [];
    for (let i = 1; i <= dirs.length; i++) {
      const caminho = dirs.slice(0, i);
      const chave = JSON.stringify(caminho);
      if (!vistas.has(chave)) { vistas.add(chave); pastas.push(caminho); }
    }
    itens.push({ dirs, arquivo });
  }
  return { pastas, itens };
}

export function filhosDe(m: Material[], parentId: string | null): Material[] {
  return m
    .filter((x) => x.parent_id === parentId)
    .sort((a, b) =>
      (a.tipo === "pasta" ? 0 : 1) - (b.tipo === "pasta" ? 0 : 1) || a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function idsDescendentes(m: Material[], id: string): Set<string> {
  const ids = new Set<string>([id]);
  let achou = true;
  while (achou) {
    achou = false;
    for (const x of m) if (x.parent_id && ids.has(x.parent_id) && !ids.has(x.id)) { ids.add(x.id); achou = true; }
  }
  return ids;
}

/** Destino precisa ser pasta (ou a raiz) e não pode ser o próprio item nem algo dentro dele. */
export function podeMover(m: Material[], id: string, destinoId: string | null): boolean {
  if (destinoId === null) return true;
  if (destinoId === id) return false;
  const destino = m.find((x) => x.id === destinoId);
  if (!destino || destino.tipo !== "pasta") return false;
  return !idsDescendentes(m, id).has(destinoId);
}

export function caminhoDe(m: Material[], id: string | null): Material[] {
  const caminho: Material[] = [];
  let atual = id ? m.find((x) => x.id === id) : undefined;
  while (atual) {
    caminho.unshift(atual);
    atual = atual.parent_id ? m.find((x) => x.id === atual!.parent_id) : undefined;
  }
  return caminho;
}

export function proximaOrdem(m: Material[], parentId: string | null): number {
  const irmaos = m.filter((x) => x.parent_id === parentId);
  return irmaos.length ? Math.max(...irmaos.map((x) => x.ordem)) + 1 : 0;
}

const soArquivos = (m: Material[]) => m.filter((x) => x.tipo === "arquivo");
export const tamanhoDoCurso = (m: Material[]) => soArquivos(m).reduce((s, x) => s + (x.tamanho ?? 0), 0);
export function tamanhoDaPasta(m: Material[], id: string): number {
  const ids = idsDescendentes(m, id);
  return tamanhoDoCurso(m.filter((x) => ids.has(x.id)));
}

export const fracaoDoR2 = (bytes: number) => Math.min(1, Math.max(0, bytes / R2_GRATIS_BYTES));

export function formatarTamanhoGrande(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2).replace(".", ",")} GB`;
}

/** Nome que não repete dentro de `usados` ("a.pdf" → "a (2).pdf"); registra o devolvido em `usados`. */
export function nomeUnico(usados: Set<string>, nome: string): string {
  let candidato = nome;
  if (usados.has(candidato)) {
    const ponto = nome.lastIndexOf(".");
    const [base, ext] = ponto > 0 ? [nome.slice(0, ponto), nome.slice(ponto)] : [nome, ""];
    let n = 2;
    while (usados.has(`${base} (${n})${ext}`)) n++;
    candidato = `${base} (${n})${ext}`;
  }
  usados.add(candidato);
  return candidato;
}

const PREVIAS: Record<Exclude<ReturnType<typeof tipoDePrevia>, "nenhum">, string[]> = {
  pdf: ["pdf"],
  imagem: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"],
  video: ["mp4", "webm", "mov", "m4v", "ogv"],
  audio: ["mp3", "wav", "m4a", "ogg", "aac", "flac"],
  texto: ["txt", "md", "markdown", "csv", "tsv", "json", "html", "htm", "log", "xml", "yaml", "yml"],
  zip: ["zip"],
};

export function tipoDePrevia(nome: string): "pdf" | "imagem" | "video" | "audio" | "texto" | "zip" | "nenhum" {
  const m = /\.([a-z0-9]{1,8})$/i.exec(nome.trim());
  const ext = m ? m[1].toLowerCase() : "";
  for (const [tipo, lista] of Object.entries(PREVIAS)) if (lista.includes(ext)) return tipo as ReturnType<typeof tipoDePrevia>;
  return "nenhum";
}
