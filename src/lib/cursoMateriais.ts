import { supabase } from "@/integrations/supabase/client";
import { apagarR2, baixarR2, enviarR2 } from "@/lib/r2";
import { contentTypeDe, extensaoDe } from "@/lib/pdfsArvore";
import { caminhoNoBucket, imagensDoDoc, imagensRemovidas, type NoDoc } from "@/lib/notasDoc";
import { removerImagensNotas } from "@/lib/notas";
import {
  CURSO_MATERIAL_TAMANHO_MAX_MB, acimaDoLimite, filhosDe, idsDescendentes, nomeUnico, planoDeUpload, proximaOrdem,
  type Material,
} from "@/lib/cursoMateriaisArvore";

// A tabela é nova e ainda não está nos tipos gerados do Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tabela = () => supabase.from("curso_materiais" as never) as any;

export async function fetchMateriais(cursoId: string): Promise<Material[]> {
  const { data, error } = await tabela().select("*").eq("curso_id", cursoId);
  if (error) throw error;
  return (data ?? []) as Material[];
}

async function inserir(linha: Record<string, unknown>): Promise<Material> {
  const { data, error } = await tabela().insert([linha]).select("*").single();
  if (error) throw error;
  return data as Material;
}

export const criarPasta = (cursoId: string, parentId: string | null, nome: string, url: string | null = null, materiais: Material[] = []) =>
  inserir({ curso_id: cursoId, parent_id: parentId, tipo: "pasta", nome: nome.trim(), url: url?.trim() || null, ordem: proximaOrdem(materiais, parentId) });

export const criarLink = (cursoId: string, parentId: string | null, nome: string, url: string, materiais: Material[] = []) =>
  inserir({ curso_id: cursoId, parent_id: parentId, tipo: "link", nome: nome.trim(), url: url.trim(), ordem: proximaOrdem(materiais, parentId) });

/** Cria ou atualiza uma nota. Imagens que saíram do documento são apagadas do R2. */
export async function salvarNota(a: {
  cursoId: string; parentId: string | null; id?: string; nome: string; doc: NoDoc; conteudo: string;
  docAnterior?: NoDoc | null; materiais?: Material[];
}): Promise<Material> {
  const campos = { nome: a.nome.trim(), doc: a.doc, conteudo: a.conteudo };
  let salva: Material;
  if (a.id) {
    const { data, error } = await tabela().update(campos).eq("id", a.id).select("*").single();
    if (error) throw error;
    salva = data as Material;
    await removerImagensNotas(imagensRemovidas(a.docAnterior, a.doc));
  } else {
    salva = await inserir({ curso_id: a.cursoId, parent_id: a.parentId, tipo: "nota", ordem: proximaOrdem(a.materiais ?? [], a.parentId), ...campos });
  }
  return salva;
}

export async function atualizarMaterial(
  id: string,
  patch: Partial<Pick<Material, "nome" | "descricao" | "url" | "parent_id">>,
): Promise<void> {
  const limpo = patch.nome !== undefined ? { ...patch, nome: patch.nome.trim() } : patch;
  const { error } = await tabela().update(limpo).eq("id", id);
  if (error) throw error;
}

/** Grava a ordem 0..n dos irmãos na sequência recebida. */
export async function reordenar(idsNaOrdem: string[]): Promise<void> {
  for (let i = 0; i < idsNaOrdem.length; i++) {
    const { error } = await tabela().update({ ordem: i }).eq("id", idsNaOrdem[i]);
    if (error) throw error;
  }
}

/** Apaga os itens e tudo que está dentro: primeiro os objetos no R2 (arquivos e imagens de notas), depois as linhas. */
export async function excluirMateriais(ids: string[], todos: Material[]): Promise<void> {
  if (!ids.length) return;
  const alvo = new Set<string>();
  for (const id of ids) for (const d of idsDescendentes(todos, id)) alvo.add(d);
  const sel = todos.filter((m) => alvo.has(m.id));
  const arquivos = sel.filter((m) => m.tipo === "arquivo" && m.storage_path).map((m) => m.storage_path!);
  const imagens = sel
    .filter((m) => m.tipo === "nota")
    .flatMap((m) => imagensDoDoc(m.doc))
    .map((src) => caminhoNoBucket(src))
    .filter((c): c is string => !!c);
  if (arquivos.length) await apagarR2("cursos", arquivos);
  await removerImagensNotas(imagens);
  const { error } = await tabela().delete().in("id", ids);
  if (error) throw error;
}

/** Usar antes de excluir um curso (o cascade do banco apagaria as linhas e deixaria os objetos órfãos no R2). */
export async function excluirMateriaisDoCurso(cursoId: string): Promise<void> {
  const todos = await fetchMateriais(cursoId);
  await excluirMateriais(todos.filter((m) => m.parent_id === null).map((m) => m.id), todos);
}

// ---------------------------------------------------------------- Upload em lote

export interface ItemEnvio {
  id: string;
  nome: string;
  estado: "fila" | "enviando" | "ok" | "erro";
  fracao: number;
  erro?: string;
}

const novoId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Sobe arquivos (soltos ou de uma pasta inteira, com `webkitRelativePath`) para dentro de `parentId`.
 * Cria as pastas que faltam (reaproveita uma pasta de mesmo nome no mesmo nível), envia até `concorrencia`
 * arquivos por vez direto ao R2 e registra cada um. A falha de um não para os outros.
 */
export async function enviarLote(a: {
  cursoId: string; parentId: string | null; arquivos: File[]; materiais: Material[];
  onItem: (i: ItemEnvio) => void; concorrencia?: number;
}): Promise<{ ok: number; falhas: File[] }> {
  const plano = planoDeUpload(a.arquivos);
  const conhecidos: Material[] = [...a.materiais];
  const idPasta = new Map<string, string | null>([["[]", a.parentId]]);

  const itens = plano.itens.map((it) => ({ ...it, id: novoId() }));
  for (const it of itens) a.onItem({ id: it.id, nome: it.arquivo.name, estado: "fila", fracao: 0 });

  // Pastas primeiro (pai antes do filho)
  for (const caminho of plano.pastas) {
    const pai = idPasta.get(JSON.stringify(caminho.slice(0, -1))) ?? null;
    const nome = caminho[caminho.length - 1];
    let existente = conhecidos.find((m) => m.tipo === "pasta" && m.parent_id === pai && m.nome === nome);
    if (!existente) {
      existente = await criarPasta(a.cursoId, pai, nome, null, conhecidos);
      conhecidos.push(existente);
    }
    idPasta.set(JSON.stringify(caminho), existente.id);
  }

  const falhas: File[] = [];
  let ok = 0;
  let proximo = 0;

  const enviarUm = async (it: (typeof itens)[number]) => {
    const { arquivo } = it;
    const marcar = (estado: ItemEnvio["estado"], fracao: number, erro?: string) =>
      a.onItem({ id: it.id, nome: arquivo.name, estado, fracao, erro });
    if (acimaDoLimite(arquivo.size)) {
      marcar("erro", 0, `Maior que o limite de ${CURSO_MATERIAL_TAMANHO_MAX_MB} MB`);
      falhas.push(arquivo);
      return;
    }
    const ext = extensaoDe(arquivo.name);
    const caminho = ext ? `${novoId()}.${ext}` : novoId();
    marcar("enviando", 0);
    try {
      await enviarR2("cursos", caminho, arquivo, contentTypeDe(arquivo), (f) => marcar("enviando", f));
      try {
        await inserir({
          curso_id: a.cursoId, parent_id: idPasta.get(JSON.stringify(it.dirs)) ?? null, tipo: "arquivo",
          nome: arquivo.name, arquivo_nome: arquivo.name, storage_path: caminho, tamanho: arquivo.size, ordem: 0,
        });
      } catch (e) {
        await apagarR2("cursos", [caminho]).catch(() => {});
        throw e;
      }
      ok++;
      marcar("ok", 1);
    } catch (e) {
      falhas.push(arquivo);
      marcar("erro", 0, (e as Error)?.message || "Falha no envio");
    }
  };

  const trabalhador = async () => {
    while (proximo < itens.length) await enviarUm(itens[proximo++]);
  };
  await Promise.all(Array.from({ length: Math.min(a.concorrencia ?? 4, itens.length) }, trabalhador));
  return { ok, falhas };
}

// ---------------------------------------------------------------- Baixar

export const baixarMaterial = (m: Material): Promise<Blob> => baixarR2("cursos", m.storage_path!);

export function salvarBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome.replace(/[\\/:*?"<>|]/g, "-").trim() || "arquivo";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Baixa a pasta (com subpastas) como ZIP montado no navegador. Link vira atalho .url; nota vira .txt. */
export async function baixarPastaZip(pasta: Material, todos: Material[]): Promise<void> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const seguro = (n: string) => n.replace(/[\\/:*?"<>|]/g, "-").trim() || "sem nome";
  const adicionar = async (parentId: string, dir: InstanceType<typeof JSZip>) => {
    const usados = new Set<string>();
    for (const f of filhosDe(todos, parentId)) {
      if (f.tipo === "pasta") await adicionar(f.id, dir.folder(nomeUnico(usados, seguro(f.nome)))!);
      else if (f.tipo === "arquivo") dir.file(nomeUnico(usados, seguro(f.arquivo_nome || f.nome)), await baixarMaterial(f));
      else if (f.tipo === "link") dir.file(nomeUnico(usados, `${seguro(f.nome)}.url`), `[InternetShortcut]\r\nURL=${f.url}\r\n`);
      else dir.file(nomeUnico(usados, `${seguro(f.nome)}.txt`), f.conteudo ?? "");
    }
  };
  await adicionar(pasta.id, zip);
  salvarBlob(await zip.generateAsync({ type: "blob" }), `${seguro(pasta.nome)}.zip`);
}
