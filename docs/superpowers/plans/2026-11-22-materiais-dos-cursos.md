# Materiais dos cursos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dentro de cada curso, guardar pastas (módulo/aula), arquivos, ZIPs, links e notas, ver e baixar tudo no sistema, com consumo de espaço do R2 em tempo real.

**Architecture:** Tabela nova `curso_materiais` (árvore por `parent_id`, 4 tipos: `pasta`, `arquivo`, `link`, `nota`) separada da aba Arquivos. Arquivos vão direto ao R2 por URL assinada (módulo novo `cursos`). Regras puras (árvore, plano de upload, limites) em `src/lib/cursoMateriaisArvore.ts` com testes `node --test`; acesso ao banco/R2 em `src/lib/cursoMateriais.ts`; telas em `src/components/cursos/materiais/` e rota `/cursos/$id`.

**Tech Stack:** TanStack Router (file routes), Supabase (Postgres + Realtime), Cloudflare R2 via edge function `r2`, `jszip` (já instalado), TipTap (`EditorNota` existente), shadcn/ui, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-22-materiais-dos-cursos-design.md` (decisão no cofre: `_decisions/2026-11-22-cursos-materiais-dos-cursos.md`; módulo: `_knowledge/modulos/cursos.md`)

## Global Constraints

- Tudo é **pasta**: não existe tipo "módulo" nem "aula". `tipo` só aceita `pasta`, `arquivo`, `link`, `nota`.
- Pasta tem `url` opcional (botão "Abrir aula"); `link` exige `url`; `arquivo` exige `storage_path`.
- **Limite por arquivo: 200 MB** (`CURSO_MATERIAL_TAMANHO_MAX_MB = 200`), recusado no navegador antes de enviar, sem derrubar o lote. **Sem limite total por curso.**
- Consumo exibido em tempo real (Realtime em `curso_materiais`): total do curso no cabeçalho e total de todos os cursos contra **10 GB** (R2 grátis). Conta só `arquivo` de `curso_materiais`.
- R2: chave `cursos/<uuid>.<ext>`, sem bucket antigo de reserva. Por isso usar `apagarR2` (nunca `apagarNosDois`, que chamaria um bucket Supabase `cursos` inexistente).
- Imagens coladas em nota: módulo `notas` (`enviarImagemNota`, `removerImagensNotas`), apagadas ao excluir nota/pasta/curso.
- Excluir pasta/curso: **primeiro** apaga objetos no R2, **depois** a linha. Se o registro no banco falhar após o envio, apagar o objeto enviado.
- Ignorar `.DS_Store`, `Thumbs.db`, `desktop.ini`, `._*` no upload de pasta. ZIP acima de 300 MB: só "Baixar".
- Módulos puros sem alias `@/`: imports relativos com extensão `.ts` e `import type` (rodam no `node --test`).
- RLS `so_andre` (e-mail `contato@andrelopes.digital`), `revoke all ... from anon`.
- Texto da interface em português do Brasil, sem travessão. Nada de segredo em arquivo.
- Testes: `npm test` roda `node --test src/lib/*.test.ts`.
- Edge function `r2` é publicada sozinha: precisa de redeploy com o módulo novo (ver `_knowledge/tecnico/publicar-e-deploy.md` no cofre).

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/20261122120000_curso_materiais.sql` | tabela, índices, trigger, RLS, Realtime |
| `src/lib/r2Chaves.ts` (mod) + `r2Chaves.test.ts` (mod) | módulo `cursos` |
| `supabase/functions/r2/index.ts` (mod) | módulo `cursos` na lista `MODULOS` |
| `src/lib/cursoMateriaisArvore.ts` + `.test.ts` | regras puras |
| `src/lib/cursoMateriais.ts` | CRUD, upload em lote, exclusão com limpeza, ZIP de pasta |
| `src/components/cursos/materiais/useMateriais.ts` | hooks com Realtime (curso e total geral) |
| `.../DialogosMateriais.tsx` | nova/editar pasta, link, mover, excluir |
| `.../NotaDialog.tsx` | editor de nota (reusa `EditorNota`) |
| `.../VisualizadorMaterial.tsx` | prévia de arquivo, ZIP, download |
| `.../ListaMateriais.tsx` | lista da pasta aberta, busca, seleção |
| `.../ArvoreLateral.tsx` | árvore à esquerda |
| `.../PainelEnvio.tsx` | upload (arquivos, pasta, arrastar) com progresso |
| `.../ConsumoR2.tsx` | tamanho do curso e barra do total |
| `src/routes/_authenticated/cursos_.$id.tsx` | página `/cursos/$id` |
| `src/routes/_authenticated/cursos.tsx` (mod) | botão "Materiais", limpeza ao excluir curso |

---

### Task 1: Banco, chave do R2 e edge function

**Files:**
- Create: `supabase/migrations/20261122120000_curso_materiais.sql`
- Modify: `src/lib/r2Chaves.ts` (objeto `MODULOS_R2`), `src/lib/r2Chaves.test.ts`, `supabase/functions/r2/index.ts:38`

**Interfaces:**
- Produces: tabela `public.curso_materiais`; módulo R2 `"cursos"` aceito por `chaveR2("cursos", "<uuid>.<ext>")` → `"cursos/<uuid>.<ext>"`.

- [ ] **Step 1: Teste da chave (falha antes)**

Acrescentar ao fim de `src/lib/r2Chaves.test.ts`:

```ts
test("módulo cursos gera chave cursos/<caminho>", () => {
  assert.equal(chaveR2("cursos", "abc.pdf"), "cursos/abc.pdf");
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/r2Chaves.test.ts`
Expected: FAIL (`Módulo inválido: cursos`).

- [ ] **Step 3: Implementar**

Em `src/lib/r2Chaves.ts`, dentro de `MODULOS_R2`, depois de `central: "central",`:

```ts
  cursos: "cursos",
```

Em `supabase/functions/r2/index.ts` linha 38, trocar por:

```ts
const MODULOS: Record<string, string> = { arquivos: "pdfs", notas: "notas", fluxogramas: "fluxogramas", instagram: "instagram", central: "central", cursos: "cursos" };
```

(Não mexer na linha ~295: `cursos/` não tem endereço público; só `notas/`, `instagram/`, `central/`.)

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test src/lib/r2Chaves.test.ts`
Expected: PASS.

- [ ] **Step 5: Migration**

Criar `supabase/migrations/20261122120000_curso_materiais.sql`:

```sql
-- Materiais dos cursos: árvore de pastas, arquivos, links e notas por curso.
create table if not exists public.curso_materiais (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references public.cursos(id) on delete cascade,
  parent_id uuid references public.curso_materiais(id) on delete cascade,
  tipo text not null check (tipo in ('pasta','arquivo','link','nota')),
  nome text not null check (length(btrim(nome)) > 0),
  descricao text,
  ordem int not null default 0,
  storage_path text,
  arquivo_nome text,
  tamanho bigint,
  url text,
  doc jsonb,
  conteudo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curso_materiais_arquivo_exige_path check (tipo <> 'arquivo' or storage_path is not null),
  constraint curso_materiais_link_exige_url check (tipo <> 'link' or (url is not null and length(btrim(url)) > 0))
);
create index if not exists curso_materiais_curso_idx on public.curso_materiais (curso_id);
create index if not exists curso_materiais_parent_idx on public.curso_materiais (parent_id);

drop trigger if exists curso_materiais_updated_at on public.curso_materiais;
create trigger curso_materiais_updated_at before update on public.curso_materiais
  for each row execute function public.handle_updated_at();

alter table public.curso_materiais enable row level security;
drop policy if exists so_andre on public.curso_materiais;
create policy so_andre on public.curso_materiais as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.curso_materiais from anon;

-- Ordem personalizada dos cursos na área de materiais (independente da aba Cursos)
alter table public.cursos add column if not exists ordem_materiais int;

-- Realtime: consumo de espaço e árvore atualizam sem recarregar
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'curso_materiais') then
    alter publication supabase_realtime add table public.curso_materiais;
  end if;
end $$;
```

- [ ] **Step 6: Aplicar migration e redeploy da função**

Aplicar a migration no Supabase do app (projeto `uajusldnvzgakffofkhl`) pelo caminho de `_knowledge/tecnico/editor-sql-e-migrations.md` (script `tools/migracao/aplicar-migration.mjs` ou MCP `apply_migration`). Publicar a função `r2` de `supabase/functions/r2/index.ts` (mesmo documento de deploy).
Verificar: `select count(*) from public.curso_materiais;` retorna 0 sem erro; `select tablename from pg_publication_tables where tablename='curso_materiais';` retorna 1 linha.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261122120000_curso_materiais.sql src/lib/r2Chaves.ts src/lib/r2Chaves.test.ts supabase/functions/r2/index.ts
git commit -m "feat(cursos): tabela curso_materiais e modulo cursos no R2"
```

---

### Task 2: Regras puras da árvore (com testes)

**Files:**
- Create: `src/lib/cursoMateriaisArvore.ts`
- Test: `src/lib/cursoMateriaisArvore.test.ts`

**Interfaces:**
- Produces (todas exportadas de `cursoMateriaisArvore.ts`):
  - `type TipoMaterial = "pasta" | "arquivo" | "link" | "nota"`
  - `interface Material { id: string; curso_id: string; parent_id: string | null; tipo: TipoMaterial; nome: string; descricao: string | null; ordem: number; storage_path: string | null; arquivo_nome: string | null; tamanho: number | null; url: string | null; doc: NoDoc | null; conteudo: string | null; created_at: string; updated_at: string }`
  - `CURSO_MATERIAL_TAMANHO_MAX_MB = 200`, `R2_GRATIS_BYTES = 10 * 1024 ** 3`, `ZIP_MAX_BYTES = 300 * 1024 * 1024`, `TEXTO_MAX_BYTES = 2 * 1024 * 1024`
  - `acimaDoLimite(bytes: number): boolean`
  - `ehLixo(nome: string): boolean`
  - `planoDeUpload<T extends { name: string; webkitRelativePath?: string }>(files: T[]): { pastas: string[][]; itens: { dirs: string[]; arquivo: T }[] }` (pastas únicas, pai antes do filho)
  - `filhosDe(m: Material[], parentId: string | null): Material[]` (pastas primeiro, depois `ordem`, depois nome)
  - `idsDescendentes(m: Material[], id: string): Set<string>` (inclui o próprio)
  - `podeMover(m: Material[], id: string, destinoId: string | null): boolean`
  - `caminhoDe(m: Material[], id: string | null): Material[]` (raiz até o id, só pastas)
  - `proximaOrdem(m: Material[], parentId: string | null): number`
  - `tamanhoDoCurso(m: Material[]): number`, `tamanhoDaPasta(m: Material[], id: string): number`
  - `fracaoDoR2(bytes: number): number` (0 a 1)
  - `formatarTamanhoGrande(bytes: number): string` (B, KB, MB, GB com vírgula)
  - `nomeUnico(usados: Set<string>, nome: string): string` (adiciona o nome a `usados`; repetido vira `nome (2)`, antes da extensão)
  - `tipoDePrevia(nome: string): "pdf" | "imagem" | "video" | "audio" | "texto" | "zip" | "nenhum"`

- [ ] **Step 1: Escrever os testes**

Criar `src/lib/cursoMateriaisArvore.test.ts`:

```ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  acimaDoLimite, caminhoDe, ehLixo, filhosDe, formatarTamanhoGrande, fracaoDoR2, idsDescendentes, nomeUnico,
  planoDeUpload, podeMover, proximaOrdem, tamanhoDaPasta, tamanhoDoCurso, tipoDePrevia, type Material,
} from "./cursoMateriaisArvore.ts";

const m = (id: string, parent_id: string | null, tipo: Material["tipo"], nome: string, extra: Partial<Material> = {}): Material => ({
  id, curso_id: "c", parent_id, tipo, nome, descricao: null, ordem: 0, storage_path: null, arquivo_nome: null,
  tamanho: null, url: null, doc: null, conteudo: null, created_at: "", updated_at: "", ...extra,
});

const ARV: Material[] = [
  m("mod1", null, "pasta", "Módulo 1"),
  m("aula1", "mod1", "pasta", "Aula 1", { url: "https://x.com/a1" }),
  m("arq1", "aula1", "arquivo", "slides.pdf", { tamanho: 1000, storage_path: "p.pdf" }),
  m("arq2", "mod1", "arquivo", "extra.zip", { tamanho: 500, storage_path: "q.zip" }),
  m("solto", null, "arquivo", "geral.pdf", { tamanho: 10, storage_path: "r.pdf" }),
  m("lnk", null, "link", "Drive", { url: "https://drive.google.com" }),
];

test("limite de 200 MB por arquivo", () => {
  assert.equal(acimaDoLimite(200 * 1024 * 1024), false);
  assert.equal(acimaDoLimite(200 * 1024 * 1024 + 1), true);
});

test("ignora lixo de sistema", () => {
  for (const n of [".DS_Store", "Thumbs.db", "desktop.ini", "._foto.jpg"]) assert.equal(ehLixo(n), true, n);
  assert.equal(ehLixo("aula.pdf"), false);
});

test("planoDeUpload: pastas únicas, pai antes do filho, lixo fora", () => {
  const f = (path: string) => ({ name: path.split("/").pop()!, webkitRelativePath: path });
  const plano = planoDeUpload([
    f("Mod/Aula 1/a.pdf"), f("Mod/Aula 1/b.pdf"), f("Mod/Aula 2/c.pdf"), f("Mod/.DS_Store"), f("Mod/leia.txt"),
  ]);
  assert.deepEqual(plano.pastas, [["Mod"], ["Mod", "Aula 1"], ["Mod", "Aula 2"]]);
  assert.equal(plano.itens.length, 4);
  assert.deepEqual(plano.itens.find((i) => i.arquivo.name === "leia.txt")!.dirs, ["Mod"]);
});

test("planoDeUpload: arquivo solto (sem caminho relativo) fica sem pasta", () => {
  const plano = planoDeUpload([{ name: "a.pdf" }, { name: "b.pdf", webkitRelativePath: "" }]);
  assert.deepEqual(plano.pastas, []);
  assert.deepEqual(plano.itens.map((i) => i.dirs), [[], []]);
});

test("planoDeUpload: mesmo nome em pastas diferentes não colide", () => {
  const plano = planoDeUpload([{ name: "x", webkitRelativePath: "A/Aula/x" }, { name: "y", webkitRelativePath: "B/Aula/y" }]);
  assert.deepEqual(plano.pastas, [["A"], ["A", "Aula"], ["B"], ["B", "Aula"]]);
});

test("filhosDe: pastas primeiro, depois ordem, depois nome", () => {
  const lista = [
    m("1", null, "arquivo", "b.pdf", { ordem: 1 }), m("2", null, "pasta", "Z"), m("3", null, "arquivo", "a.pdf", { ordem: 1 }),
    m("4", null, "link", "primeiro", { ordem: 0 }),
  ];
  assert.deepEqual(filhosDe(lista, null).map((x) => x.id), ["2", "4", "3", "1"]);
});

test("idsDescendentes inclui o próprio e toda a subárvore", () => {
  assert.deepEqual([...idsDescendentes(ARV, "mod1")].sort(), ["arq1", "arq2", "aula1", "mod1"]);
});

test("podeMover: não cria ciclo, nem move para si, nem para arquivo", () => {
  assert.equal(podeMover(ARV, "mod1", "aula1"), false);
  assert.equal(podeMover(ARV, "mod1", "mod1"), false);
  assert.equal(podeMover(ARV, "arq1", "arq2"), false);
  assert.equal(podeMover(ARV, "arq1", null), true);
  assert.equal(podeMover(ARV, "solto", "aula1"), true);
});

test("caminhoDe: da raiz até a pasta", () => {
  assert.deepEqual(caminhoDe(ARV, "aula1").map((x) => x.nome), ["Módulo 1", "Aula 1"]);
  assert.deepEqual(caminhoDe(ARV, null), []);
});

test("proximaOrdem", () => {
  assert.equal(proximaOrdem([], null), 0);
  assert.equal(proximaOrdem([m("1", null, "pasta", "a", { ordem: 4 })], null), 5);
});

test("tamanhos somam só arquivos", () => {
  assert.equal(tamanhoDoCurso(ARV), 1510);
  assert.equal(tamanhoDaPasta(ARV, "mod1"), 1500);
});

test("fracaoDoR2 e formatarTamanhoGrande", () => {
  assert.equal(fracaoDoR2(5 * 1024 ** 3), 0.5);
  assert.equal(fracaoDoR2(50 * 1024 ** 3), 1);
  assert.equal(formatarTamanhoGrande(500), "500 B");
  assert.equal(formatarTamanhoGrande(1536), "1,5 KB");
  assert.equal(formatarTamanhoGrande(5 * 1024 * 1024), "5,0 MB");
  assert.equal(formatarTamanhoGrande(2.5 * 1024 ** 3), "2,50 GB");
});

test("nomeUnico acrescenta (2) antes da extensão", () => {
  const usados = new Set<string>();
  assert.equal(nomeUnico(usados, "a.pdf"), "a.pdf");
  assert.equal(nomeUnico(usados, "a.pdf"), "a (2).pdf");
  assert.equal(nomeUnico(usados, "a.pdf"), "a (3).pdf");
  assert.equal(nomeUnico(usados, "Pasta"), "Pasta");
  assert.equal(nomeUnico(usados, "Pasta"), "Pasta (2)");
});

test("tipoDePrevia", () => {
  assert.equal(tipoDePrevia("a.PDF"), "pdf");
  assert.equal(tipoDePrevia("a.png"), "imagem");
  assert.equal(tipoDePrevia("a.mp4"), "video");
  assert.equal(tipoDePrevia("a.mp3"), "audio");
  assert.equal(tipoDePrevia("a.md"), "texto");
  assert.equal(tipoDePrevia("a.csv"), "texto");
  assert.equal(tipoDePrevia("a.zip"), "zip");
  assert.equal(tipoDePrevia("a.docx"), "nenhum");
  assert.equal(tipoDePrevia("semextensao"), "nenhum");
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/cursoMateriaisArvore.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar**

Criar `src/lib/cursoMateriaisArvore.ts`:

```ts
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
  // Pai antes do filho, mantendo a ordem de chegada entre irmãos
  pastas.sort((a, b) => a.length - b.length);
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
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test src/lib/cursoMateriaisArvore.test.ts`
Expected: PASS (13 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/cursoMateriaisArvore.ts src/lib/cursoMateriaisArvore.test.ts
git commit -m "feat(cursos): regras puras da arvore de materiais com testes"
```

---

### Task 3: Camada de dados (CRUD, upload em lote, exclusão, ZIP de pasta, Realtime)

**Files:**
- Create: `src/lib/cursoMateriais.ts`, `src/components/cursos/materiais/useMateriais.ts`

**Interfaces:**
- Consumes (Task 2): `Material`, `planoDeUpload`, `filhosDe`, `idsDescendentes`, `proximaOrdem`, `acimaDoLimite`, `nomeUnico`, `CURSO_MATERIAL_TAMANHO_MAX_MB`. Existentes: `enviarR2`, `apagarR2`, `baixarComReserva` (`@/lib/r2`), `contentTypeDe`, `extensaoDe` (`@/lib/pdfsArvore`), `imagensDoDoc`, `caminhoNoBucket` (`@/lib/notasDoc`), `removerImagensNotas` (`@/lib/notas`), `normalizarUrl` (`@/lib/links`, conferir o nome exato do export com `grep -n normalizarUrl src/lib/*.ts`; se não existir em `links.ts`, usar o que `links.tsx` usa para completar `https://`).
- Produces (`cursoMateriais.ts`):
  - `fetchMateriais(cursoId: string): Promise<Material[]>`
  - `criarPasta(cursoId: string, parentId: string | null, nome: string, url?: string | null, materiais?: Material[]): Promise<Material>`
  - `criarLink(cursoId, parentId, nome: string, url: string, materiais?): Promise<Material>`
  - `salvarNota(args: { cursoId: string; parentId: string | null; id?: string; nome: string; doc: NoDoc; conteudo: string; docAnterior?: NoDoc | null; materiais?: Material[] }): Promise<Material>`
  - `atualizarMaterial(id: string, patch: Partial<Pick<Material, "nome" | "descricao" | "url" | "parent_id">>): Promise<void>`
  - `reordenar(idsNaOrdem: string[]): Promise<void>`
  - `excluirMateriais(ids: string[], todos: Material[]): Promise<void>`
  - `excluirMateriaisDoCurso(cursoId: string): Promise<void>`
  - `enviarLote(args: { cursoId: string; parentId: string | null; arquivos: File[]; materiais: Material[]; onItem: (i: ItemEnvio) => void; concorrencia?: number }): Promise<{ ok: number; falhas: File[] }>`
  - `interface ItemEnvio { id: string; nome: string; estado: "fila" | "enviando" | "ok" | "erro"; fracao: number; erro?: string }`
  - `baixarPastaZip(pasta: Material, todos: Material[]): Promise<void>`
  - `salvarBlob(blob: Blob, nome: string): void`
  - `baixarMaterial(m: Material): Promise<Blob>` (arquivo do R2)
- Produces (`useMateriais.ts`): `useMateriais(cursoId: string): { materiais: Material[]; carregando: boolean; recarregar: () => Promise<void> }` e `useTotalR2(): number` (bytes de todos os arquivos de todos os cursos).

- [ ] **Step 1: Escrever `src/lib/cursoMateriais.ts`**

```ts
import { supabase } from "@/integrations/supabase/client";
import { apagarR2, baixarComReserva, enviarR2 } from "@/lib/r2";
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

export const baixarMaterial = (m: Material): Promise<Blob> => baixarComReserva("cursos", m.storage_path!);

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
```

- [ ] **Step 2: Escrever `src/components/cursos/materiais/useMateriais.ts`**

```ts
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchMateriais } from "@/lib/cursoMateriais";
import type { Material } from "@/lib/cursoMateriaisArvore";

/** Roda `fn` no máximo uma vez por janela de 300 ms (uma subida de pasta dispara dezenas de eventos). */
function useAgendador(fn: () => void) {
  const ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => () => { if (ref.current) clearTimeout(ref.current); }, []);
  return useCallback(() => {
    if (ref.current) return;
    ref.current = setTimeout(() => { ref.current = null; fnRef.current(); }, 300);
  }, []);
}

/** Materiais de um curso, atualizados em tempo real. */
export function useMateriais(cursoId: string) {
  const [materiais, setMateriais] = useState<Material[]>([]);
  const [carregando, setCarregando] = useState(true);

  const recarregar = useCallback(async () => {
    try {
      setMateriais(await fetchMateriais(cursoId));
    } catch {
      toast.error("Não consegui carregar os materiais do curso.");
    } finally {
      setCarregando(false);
    }
  }, [cursoId]);

  const agendar = useAgendador(() => { void recarregar(); });

  useEffect(() => {
    setCarregando(true);
    void recarregar();
    const canal = supabase
      .channel(`curso-materiais-${cursoId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "curso_materiais", filter: `curso_id=eq.${cursoId}` }, agendar)
      .subscribe();
    // Aba escondida pode ter perdido eventos: ao voltar, recarrega
    const aoVoltar = () => { if (document.visibilityState === "visible") void recarregar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { document.removeEventListener("visibilitychange", aoVoltar); void supabase.removeChannel(canal); };
  }, [cursoId, recarregar, agendar]);

  return { materiais, carregando, recarregar };
}

/** Bytes de todos os arquivos de todos os cursos (para a barra contra os 10 GB do R2), em tempo real. */
export function useTotalR2(): number {
  const [total, setTotal] = useState(0);
  const calcular = useCallback(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase.from("curso_materiais" as never) as any).select("tamanho").eq("tipo", "arquivo");
    setTotal(((data ?? []) as { tamanho: number | null }[]).reduce((s, x) => s + (x.tamanho ?? 0), 0));
  }, []);
  const agendar = useAgendador(() => { void calcular(); });
  useEffect(() => {
    void calcular();
    const canal = supabase
      .channel("curso-materiais-total")
      .on("postgres_changes", { event: "*", schema: "public", table: "curso_materiais" }, agendar)
      .subscribe();
    return () => { void supabase.removeChannel(canal); };
  }, [calcular, agendar]);
  return total;
}
```

- [ ] **Step 3: Conferir tipos**

Run: `npx tsc --noEmit -p .` (no PowerShell: `rtk npx tsc --noEmit`)
Expected: sem erro novo nesses dois arquivos. Se `imagensRemovidas` ou `normalizarUrl` tiverem outro nome/caminho, ajustar o import (não criar duplicata).

- [ ] **Step 4: Teste de fumaça no banco**

Pelo SQL do projeto: inserir um curso de teste não é necessário; basta `select * from public.curso_materiais limit 1;` sem erro de permissão (já validado na Task 1). O envio real é testado na Task 7.

- [ ] **Step 5: Commit**

```bash
git add src/lib/cursoMateriais.ts src/components/cursos/materiais/useMateriais.ts
git commit -m "feat(cursos): camada de dados dos materiais com upload em lote e Realtime"
```

---

### Task 4: Visualizador (arquivo, ZIP) e editor de nota

**Files:**
- Create: `src/components/cursos/materiais/VisualizadorMaterial.tsx`, `src/components/cursos/materiais/NotaDialog.tsx`

**Interfaces:**
- Consumes: `baixarMaterial`, `salvarBlob`, `salvarNota` (Task 3); `tipoDePrevia`, `ZIP_MAX_BYTES`, `TEXTO_MAX_BYTES`, `Material` (Task 2); `IconeArquivo` (`@/components/pdfs/IconeArquivo`); `EditorNota` (`@/components/notas/EditorNota`, props `{ doc, textoAntigo, onChange(doc, texto), autoFocus? }`).
- Produces:
  - `VisualizadorMaterial({ material, onClose }: { material: Material | null; onClose: () => void })` (diálogo em tela cheia)
  - `NotaDialog({ aberto, cursoId, materiais, onClose }: { aberto: { nota: Material | null; parentId: string | null } | null; cursoId: string; materiais: Material[]; onClose: () => void })`

- [ ] **Step 1: `VisualizadorMaterial.tsx`**

```tsx
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download, Folder, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { IconeArquivo } from "@/components/pdfs/IconeArquivo";
import { baixarMaterial, salvarBlob } from "@/lib/cursoMateriais";
import { TEXTO_MAX_BYTES, ZIP_MAX_BYTES, tipoDePrevia, type Material } from "@/lib/cursoMateriaisArvore";
import { formatarTamanho } from "@/lib/pdfsArvore";

const TIPO_MIME: Record<string, string> = { pdf: "application/pdf" };

/** Mostra o conteúdo de um blob conforme o tipo; ZIP lista pastas e arquivos e abre cada um (inclusive ZIP dentro de ZIP). */
function ConteudoBlob({ nome, blob }: { nome: string; blob: Blob }) {
  const previa = tipoDePrevia(nome);
  const modo = (previa === "zip" && blob.size > ZIP_MAX_BYTES) || (previa === "texto" && blob.size > TEXTO_MAX_BYTES) ? "nenhum" : previa;
  const [url, setUrl] = useState<string | null>(null);
  const [texto, setTexto] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    setTexto(null);
    if (modo === "texto") { void blob.text().then(setTexto); return; }
    if (modo === "pdf" || modo === "imagem" || modo === "video" || modo === "audio") {
      const tipado = TIPO_MIME[modo] && blob.type !== TIPO_MIME[modo] ? new Blob([blob], { type: TIPO_MIME[modo] }) : blob;
      const u = URL.createObjectURL(tipado);
      setUrl(u);
      return () => URL.revokeObjectURL(u);
    }
  }, [blob, modo]);

  const baixar = () => salvarBlob(blob, nome);

  if (modo === "zip") return <ListaZip nome={nome} blob={blob} />;
  if (modo === "nenhum") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <IconeArquivo nome={nome} tamanho={64} />
        <p className="text-sm font-medium">{nome}</p>
        <p className="max-w-sm text-xs text-muted-foreground">Esse formato não abre aqui dentro. Baixe para abrir no programa certo.</p>
        <Button className="gap-1.5" onClick={baixar}><Download size={14} /> Baixar</Button>
      </div>
    );
  }
  if (modo === "texto") {
    return texto === null ? <Carregando /> : (
      <div className="h-full overflow-auto bg-background"><pre className="mx-auto max-w-4xl whitespace-pre-wrap break-words p-6 font-mono text-[13px] leading-relaxed">{texto}</pre></div>
    );
  }
  if (!url) return <Carregando />;
  if (modo === "imagem") return <div className="flex h-full items-center justify-center overflow-auto p-4"><img src={url} alt={nome} className="max-h-full max-w-full object-contain" /></div>;
  if (modo === "video") return <div className="flex h-full items-center justify-center bg-black"><video src={url} controls className="max-h-full max-w-full" /></div>;
  if (modo === "audio") return <div className="flex h-full items-center justify-center p-6"><audio src={url} controls className="w-full max-w-xl" /></div>;
  return <iframe key={url} src={url} title={nome} className="h-full w-full border-0" />;
}

const Carregando = () => (
  <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 size={18} className="animate-spin" /> Carregando…</div>
);

/** Conteúdo de um ZIP: navega pelas pastas internas e abre os arquivos sem extrair antes. */
function ListaZip({ nome, blob }: { nome: string; blob: Blob }) {
  const [zip, setZip] = useState<import("jszip") | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [dir, setDir] = useState("");
  const [aberto, setAberto] = useState<{ nome: string; blob: Blob } | null>(null);

  useEffect(() => {
    let vivo = true;
    setZip(null); setErro(null); setDir(""); setAberto(null);
    import("jszip").then(({ default: JSZip }) => JSZip.loadAsync(blob))
      .then((z) => { if (vivo) setZip(z); })
      .catch(() => { if (vivo) setErro("Não consegui abrir esse ZIP."); });
    return () => { vivo = false; };
  }, [blob]);

  const itens = useMemo(() => {
    if (!zip) return [];
    const pastas = new Set<string>();
    const arquivos: { caminho: string; nome: string }[] = [];
    zip.forEach((caminho, entrada) => {
      if (!caminho.startsWith(dir) || caminho === dir) return;
      const resto = caminho.slice(dir.length);
      const barra = resto.indexOf("/");
      if (barra >= 0) pastas.add(resto.slice(0, barra));
      else if (!entrada.dir) arquivos.push({ caminho, nome: resto });
    });
    return [
      ...[...pastas].sort((a, b) => a.localeCompare(b, "pt-BR")).map((p) => ({ pasta: true as const, nome: p, caminho: `${dir}${p}/` })),
      ...arquivos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((f) => ({ pasta: false as const, ...f })),
    ];
  }, [zip, dir]);

  if (erro) return <div className="p-6 text-sm text-destructive">{erro}</div>;
  if (!zip) return <Carregando />;
  if (aberto) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 border-b px-3 py-1.5">
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setAberto(null)}><ArrowLeft size={14} /> Voltar ao ZIP</Button>
          <span className="truncate text-sm">{aberto.nome}</span>
        </div>
        <div className="relative flex-1"><ConteudoBlob nome={aberto.nome} blob={aberto.blob} /></div>
      </div>
    );
  }
  const abrir = async (caminho: string, n: string) => {
    try { setAberto({ nome: n, blob: await zip.file(caminho)!.async("blob") }); }
    catch { toast.error("Não consegui abrir esse arquivo do ZIP."); }
  };
  const baixarItem = async (caminho: string, n: string) => {
    try { salvarBlob(await zip.file(caminho)!.async("blob"), n); }
    catch { toast.error("Não consegui baixar esse arquivo do ZIP."); }
  };
  return (
    <div className="h-full overflow-auto p-3">
      <p className="mb-2 text-xs text-muted-foreground">{nome}{dir ? ` / ${dir.slice(0, -1).split("/").join(" / ")}` : ""}</p>
      {dir && (
        <button className="mb-1 flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted" onClick={() => setDir(dir.slice(0, dir.slice(0, -1).lastIndexOf("/") + 1))}>
          <ArrowLeft size={14} /> Voltar
        </button>
      )}
      {itens.length === 0 && <p className="p-2 text-sm text-muted-foreground">Vazio.</p>}
      {itens.map((i) => i.pasta ? (
        <button key={i.caminho} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => setDir(i.caminho)}>
          <Folder size={16} className="text-amber-500" /> {i.nome}
        </button>
      ) : (
        <div key={i.caminho} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted">
          <button className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm" onClick={() => void abrir(i.caminho, i.nome)}>
            <IconeArquivo nome={i.nome} tamanho={28} /> <span className="truncate">{i.nome}</span>
          </button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Baixar" onClick={() => void baixarItem(i.caminho, i.nome)}><Download size={14} /></Button>
        </div>
      ))}
    </div>
  );
}

/** Abre um arquivo do curso em tela cheia, com Baixar e Fechar. */
export function VisualizadorMaterial({ material, onClose }: { material: Material | null; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const nome = material?.arquivo_nome || material?.nome || "";
  // Arquivo sem prévia (ou ZIP/texto grande demais) não baixa até clicar em Baixar
  const semPrevia = !material || tipoDePrevia(nome) === "nenhum"
    || (tipoDePrevia(nome) === "zip" && (material.tamanho ?? 0) > ZIP_MAX_BYTES)
    || (tipoDePrevia(nome) === "texto" && (material.tamanho ?? 0) > TEXTO_MAX_BYTES);

  useEffect(() => {
    setBlob(null); setErro(null);
    if (!material || semPrevia) return;
    let vivo = true;
    baixarMaterial(material).then((b) => { if (vivo) setBlob(b); }).catch((e) => { if (vivo) setErro((e as Error)?.message || "Não consegui baixar o arquivo."); });
    return () => { vivo = false; };
  }, [material, semPrevia]);

  const baixar = async () => {
    if (!material) return;
    try { salvarBlob(blob ?? (await baixarMaterial(material)), nome); }
    catch (e) { toast.error((e as Error)?.message || "Não consegui baixar o arquivo."); }
  };

  return (
    <Dialog open={!!material} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        className="flex flex-col gap-0 p-0 overflow-hidden w-[calc(100vw-1rem)] h-[calc(100dvh-1rem)] max-w-none sm:max-w-none sm:w-[calc(100vw-3rem)] sm:h-[calc(100dvh-3rem)] [&>button:last-child]:hidden"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex items-center gap-3 border-b px-3 py-2 sm:px-4">
          <IconeArquivo nome={nome || "arquivo"} tamanho={30} />
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-sm font-semibold leading-tight">{material?.nome}</DialogTitle>
            <DialogDescription className="truncate text-[11px]">{material?.tamanho ? formatarTamanho(material.tamanho) : ""}</DialogDescription>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void baixar()}><Download size={14} /> Baixar</Button>
          <Button size="sm" className="gap-1.5" onClick={onClose}><X size={14} /> Fechar</Button>
        </div>
        <div className="relative flex-1 bg-muted/40">
          {erro ? <div className="p-6 text-sm text-destructive">{erro}</div>
            : semPrevia ? <ConteudoSemPrevia nome={nome} onBaixar={() => void baixar()} />
            : blob ? <ConteudoBlob nome={nome} blob={blob} /> : <Carregando />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ConteudoSemPrevia({ nome, onBaixar }: { nome: string; onBaixar: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <IconeArquivo nome={nome} tamanho={64} />
      <p className="text-sm font-medium">{nome}</p>
      <p className="max-w-sm text-xs text-muted-foreground">Esse arquivo não abre aqui dentro (formato sem prévia ou grande demais). Baixe para abrir.</p>
      <Button className="gap-1.5" onClick={onBaixar}><Download size={14} /> Baixar</Button>
    </div>
  );
}
```

- [ ] **Step 2: `NotaDialog.tsx`**

```tsx
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { salvarNota } from "@/lib/cursoMateriais";
import type { Material } from "@/lib/cursoMateriaisArvore";
import { textoDoDoc, type NoDoc } from "@/lib/notasDoc";

// O editor (TipTap) é pesado: só carrega ao abrir uma nota
const EditorNota = lazy(() => import("@/components/notas/EditorNota").then((m) => ({ default: m.EditorNota })));

interface Props {
  aberto: { nota: Material | null; parentId: string | null } | null;
  cursoId: string;
  materiais: Material[];
  onClose: () => void;
}

export function NotaDialog({ aberto, cursoId, materiais, onClose }: Props) {
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const atual = useRef<{ doc: NoDoc; texto: string } | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setNome(aberto.nota?.nome ?? "");
    atual.current = aberto.nota?.doc ? { doc: aberto.nota.doc, texto: aberto.nota.conteudo ?? "" } : null;
  }, [aberto]);

  const salvar = async () => {
    if (!aberto) return;
    if (!nome.trim()) { toast.error("Dê um nome para a nota."); return; }
    const corpo = atual.current ?? { doc: aberto.nota?.doc ?? ({ type: "doc", content: [] } as NoDoc), texto: aberto.nota?.conteudo ?? "" };
    setSalvando(true);
    try {
      await salvarNota({
        cursoId, parentId: aberto.parentId, id: aberto.nota?.id, nome, doc: corpo.doc,
        conteudo: textoDoDoc(corpo.doc), docAnterior: aberto.nota?.doc ?? null, materiais,
      });
      onClose();
    } catch {
      toast.error("Não consegui salvar a nota.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={!!aberto} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-3 overflow-hidden">
        <DialogHeader>
          <DialogTitle>{aberto?.nota ? "Editar nota" : "Nova nota"}</DialogTitle>
          <DialogDescription>Mesmo editor da aba Notas: formatação, colunas, prints colados e links.</DialogDescription>
        </DialogHeader>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da nota" autoFocus={!aberto?.nota} />
        <div className="min-h-[280px] flex-1 overflow-auto rounded-md border">
          {aberto && (
            <Suspense fallback={<div className="flex h-40 items-center justify-center"><Loader2 className="animate-spin" size={18} /></div>}>
              <EditorNota
                key={aberto.nota?.id ?? "nova"}
                doc={aberto.nota?.doc ?? null}
                textoAntigo={aberto.nota?.conteudo ?? ""}
                onChange={(doc, texto) => { atual.current = { doc, texto }; }}
              />
            </Suspense>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando ? <Loader2 size={14} className="animate-spin" /> : null} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Conferir tipos**

Run: `rtk npx tsc --noEmit`
Expected: sem erro novo. Se `EditorNota` exigir outros props ou o `NoDoc` vazio tiver outra forma, ajustar conforme `src/components/notas/EditorNota.tsx:20-26` e `src/lib/notasDoc.ts:6-14`.

- [ ] **Step 4: Commit**

```bash
git add src/components/cursos/materiais/VisualizadorMaterial.tsx src/components/cursos/materiais/NotaDialog.tsx
git commit -m "feat(cursos): visualizador de arquivo e ZIP e editor de nota nos materiais"
```

---

### Task 5: Diálogos, envio, lista, árvore e consumo

**Files:**
- Create: `src/components/cursos/materiais/DialogosMateriais.tsx`, `PainelEnvio.tsx`, `ListaMateriais.tsx`, `ArvoreLateral.tsx`, `ConsumoR2.tsx`

**Interfaces:**
- Consumes: Tasks 2 a 4.
- Produces:
  - `PastaDialog({ aberto, cursoId, materiais, onClose })` com `aberto: { pasta: Material | null; parentId: string | null } | null` (nova ou editar; campos Nome e "Link da aula (opcional)")
  - `LinkDialog({ aberto, cursoId, materiais, onClose })` com `aberto: { link: Material | null; parentId: string | null } | null`
  - `MoverDialog({ itens, materiais, onClose })` com `itens: Material[] | null`
  - `ExcluirDialog({ itens, materiais, onClose })` com `itens: Material[] | null`
  - `usePainelEnvio(cursoId: string, materiais: Material[])` → `{ itens: ItemEnvio[]; ocupado: boolean; enviar: (arquivos: File[], parentId: string | null) => Promise<void>; tentarDeNovo: (parentId: string | null) => Promise<void>; limpar: () => void; temFalha: boolean }` e `PainelEnvio({ itens, ocupado, temFalha, onTentarDeNovo, onLimpar })`
  - `ListaMateriais({ materiais, pastaId, busca, selecionados, onSelecionar, onAbrirPasta, onAbrirArquivo, onEditar, onMover, onExcluir, onSubir, onDescer, onBaixarPasta, onArrastarPara })`
  - `ArvoreLateral({ materiais, pastaId, onAbrir, onSoltar })`
  - `ConsumoR2({ cursoBytes, totalBytes })`

**Adendo (22/11, pedido do André): links à mão em cada pasta.** Sem mudança de banco (links continuam sendo itens `link` dentro da pasta). Em `ListaMateriais.tsx`, cada linha de **pasta** mostra, sem precisar entrar nela, até 3 "chips" clicáveis com os links filhos (`tipo = 'link'`, nome truncado, abre em nova aba com `noopener`) mais um chip "+N" quando houver mais (clicar no "+N" abre a pasta); o botão "Abrir aula" (link da própria pasta) continua primeiro. Acrescentar a `AcoesLista` o callback `onAdicionarLinkNaPasta: (pasta: Material) => void`, usado por um botão de ícone "+ link" na linha da pasta e por um item "Adicionar link aqui" no menu da pasta; na rota (Task 6) ele abre `LinkDialog` com `{ link: null, parentId: pasta.id }`. Chips quebram linha no celular (flex-wrap), sem rolagem horizontal. Teste manual: pasta com 5 links mostra 3 chips + "+2"; clicar no chip abre o link; "+ link" cria o link dentro da pasta sem entrar nela.

- [ ] **Step 1: `DialogosMateriais.tsx`**

```tsx
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { atualizarMaterial, criarLink, criarPasta, excluirMateriais } from "@/lib/cursoMateriais";
import { caminhoDe, filhosDe, idsDescendentes, podeMover, type Material } from "@/lib/cursoMateriaisArvore";
import { normalizarUrl } from "@/lib/links";

const RAIZ = "__raiz__";

/** Nova pasta ou edição de pasta existente: nome e link da aula (opcional). */
export function PastaDialog({ aberto, cursoId, materiais, onClose }: {
  aberto: { pasta: Material | null; parentId: string | null } | null; cursoId: string; materiais: Material[]; onClose: () => void;
}) {
  const [nome, setNome] = useState("");
  const [url, setUrl] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) { setNome(aberto.pasta?.nome ?? ""); setUrl(aberto.pasta?.url ?? ""); } }, [aberto]);

  const salvar = async () => {
    if (!aberto) return;
    if (!nome.trim()) { toast.error("Dê um nome para a pasta."); return; }
    const link = url.trim() ? normalizarUrl(url) : null;
    setSalvando(true);
    try {
      if (aberto.pasta) await atualizarMaterial(aberto.pasta.id, { nome, url: link });
      else await criarPasta(cursoId, aberto.parentId, nome, link, materiais);
      onClose();
    } catch { toast.error("Não consegui salvar a pasta."); } finally { setSalvando(false); }
  };

  return (
    <Dialog open={!!aberto} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{aberto?.pasta ? "Editar pasta" : "Nova pasta"}</DialogTitle>
          <DialogDescription>Use para módulo ou aula: o nome é você quem escolhe.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="pasta-nome">Nome</Label>
            <Input id="pasta-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Módulo 2 ou Aula 5 - Criativos" autoFocus
              onKeyDown={(e) => { if (e.key === "Enter") void salvar(); }} /></div>
          <div className="space-y-1.5"><Label htmlFor="pasta-url">Link da aula (opcional)</Label>
            <Input id="pasta-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LinkDialog({ aberto, cursoId, materiais, onClose }: {
  aberto: { link: Material | null; parentId: string | null } | null; cursoId: string; materiais: Material[]; onClose: () => void;
}) {
  const [nome, setNome] = useState("");
  const [url, setUrl] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) { setNome(aberto.link?.nome ?? ""); setUrl(aberto.link?.url ?? ""); } }, [aberto]);

  const salvar = async () => {
    if (!aberto) return;
    if (!url.trim()) { toast.error("Cole o endereço do link."); return; }
    const endereco = normalizarUrl(url);
    const nomeFinal = nome.trim() || endereco.replace(/^https?:\/\//, "").slice(0, 60);
    setSalvando(true);
    try {
      if (aberto.link) await atualizarMaterial(aberto.link.id, { nome: nomeFinal, url: endereco });
      else await criarLink(cursoId, aberto.parentId, nomeFinal, endereco, materiais);
      onClose();
    } catch { toast.error("Não consegui salvar o link."); } finally { setSalvando(false); }
  };

  return (
    <Dialog open={!!aberto} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{aberto?.link ? "Editar link" : "Adicionar link"}</DialogTitle>
          <DialogDescription>Link de pasta do Drive, material complementar, etc. Abre em nova aba.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="link-url">Endereço</Label>
            <Input id="link-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/..." autoFocus /></div>
          <div className="space-y-1.5"><Label htmlFor="link-nome">Nome (opcional)</Label>
            <Input id="link-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Pasta de materiais do módulo 1"
              onKeyDown={(e) => { if (e.key === "Enter") void salvar(); }} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Mover um ou vários itens para outra pasta do curso (ou para o Geral). */
export function MoverDialog({ itens, materiais, onClose }: { itens: Material[] | null; materiais: Material[]; onClose: () => void }) {
  const [destino, setDestino] = useState(RAIZ);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (itens) setDestino(RAIZ); }, [itens]);

  const opcoes = useMemo(() => {
    const lista: { id: string; rotulo: string }[] = [];
    const visitar = (parentId: string | null, nivel: number) => {
      for (const p of filhosDe(materiais, parentId).filter((x) => x.tipo === "pasta")) {
        if (itens?.every((i) => podeMover(materiais, i.id, p.id))) lista.push({ id: p.id, rotulo: `${"— ".repeat(nivel)}${p.nome}` });
        visitar(p.id, nivel + 1);
      }
    };
    visitar(null, 0);
    return lista;
  }, [materiais, itens]);

  const mover = async () => {
    if (!itens) return;
    setSalvando(true);
    try {
      for (const i of itens) await atualizarMaterial(i.id, { parent_id: destino === RAIZ ? null : destino });
      onClose();
    } catch { toast.error("Não consegui mover."); } finally { setSalvando(false); }
  };

  return (
    <Dialog open={!!itens} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mover {itens?.length === 1 ? `"${itens[0].nome}"` : `${itens?.length ?? 0} itens`}</DialogTitle>
          <DialogDescription>Escolha a pasta de destino.</DialogDescription>
        </DialogHeader>
        <Select value={destino} onValueChange={(v) => { if (v) setDestino(v); }}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={RAIZ}>Geral (fora das pastas)</SelectItem>
            {opcoes.map((o) => <SelectItem key={o.id} value={o.id}>{o.rotulo}</SelectItem>)}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void mover()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Mover</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ExcluirDialog({ itens, materiais, onClose }: { itens: Material[] | null; materiais: Material[]; onClose: () => void }) {
  const [apagando, setApagando] = useState(false);
  const total = useMemo(() => {
    const ids = new Set<string>();
    for (const i of itens ?? []) for (const d of idsDescendentes(materiais, i.id)) ids.add(d);
    return ids.size;
  }, [itens, materiais]);

  const apagar = async () => {
    if (!itens) return;
    setApagando(true);
    try { await excluirMateriais(itens.map((i) => i.id), materiais); onClose(); }
    catch { toast.error("Não consegui excluir tudo. Tente de novo."); } finally { setApagando(false); }
  };

  return (
    <Dialog open={!!itens} onOpenChange={(o) => { if (!o && !apagando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Excluir {itens?.length === 1 ? `"${itens[0].nome}"` : `${itens?.length ?? 0} itens`}?</DialogTitle>
          <DialogDescription>
            {total > (itens?.length ?? 0) ? `Isso apaga também o que está dentro (${total} itens no total). ` : ""}Os arquivos saem do armazenamento e não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={apagando}>Cancelar</Button>
          <Button variant="destructive" onClick={() => void apagar()} disabled={apagando}>{apagando && <Loader2 size={14} className="animate-spin" />} Excluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { caminhoDe };
```

(A última linha reexporta `caminhoDe` só se algum arquivo da Task 5 precisar; se `tsc` ou o linter reclamarem de export sem uso, remover essa linha e o import de `caminhoDe` deste arquivo.)

- [ ] **Step 2: `PainelEnvio.tsx`**

```tsx
import { useCallback, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enviarLote, type ItemEnvio } from "@/lib/cursoMateriais";
import type { Material } from "@/lib/cursoMateriaisArvore";

/** Estado do envio em lote (arquivos soltos, ZIP ou pasta inteira). */
export function usePainelEnvio(cursoId: string, materiais: Material[]) {
  const [mapa, setMapa] = useState<Record<string, ItemEnvio>>({});
  const [ocupado, setOcupado] = useState(false);
  const falhasRef = useRef<File[]>([]);
  const materiaisRef = useRef(materiais);
  materiaisRef.current = materiais;

  const rodar = useCallback(async (arquivos: File[], parentId: string | null) => {
    if (!arquivos.length) return;
    setOcupado(true);
    setMapa({});
    try {
      const { ok, falhas } = await enviarLote({
        cursoId, parentId, arquivos, materiais: materiaisRef.current,
        onItem: (i) => setMapa((m) => ({ ...m, [i.id]: i })),
      });
      falhasRef.current = falhas;
      if (falhas.length) toast.error(`${ok} enviados, ${falhas.length} com erro.`);
      else toast.success(ok === 1 ? "1 arquivo enviado." : `${ok} arquivos enviados.`);
    } catch (e) {
      toast.error((e as Error)?.message || "Falha no envio.");
    } finally {
      setOcupado(false);
    }
  }, [cursoId]);

  return {
    itens: Object.values(mapa),
    ocupado,
    temFalha: !ocupado && falhasRef.current.length > 0 && Object.values(mapa).some((i) => i.estado === "erro"),
    enviar: rodar,
    tentarDeNovo: (parentId: string | null) => rodar(falhasRef.current, parentId),
    limpar: () => { falhasRef.current = []; setMapa({}); },
  };
}

export function PainelEnvio({ itens, ocupado, temFalha, onTentarDeNovo, onLimpar }: {
  itens: ItemEnvio[]; ocupado: boolean; temFalha: boolean; onTentarDeNovo: () => void; onLimpar: () => void;
}) {
  if (!itens.length) return null;
  const feitos = itens.filter((i) => i.estado === "ok").length;
  const erros = itens.filter((i) => i.estado === "erro").length;
  return (
    <div className="rounded-lg border bg-card p-3 text-sm">
      <div className="mb-2 flex items-center gap-2">
        {ocupado ? <Loader2 size={14} className="animate-spin" /> : erros ? <AlertCircle size={14} className="text-destructive" /> : <CheckCircle2 size={14} className="text-emerald-500" />}
        <span className="font-medium">{ocupado ? `Enviando… ${feitos}/${itens.length}` : `${feitos} enviados${erros ? `, ${erros} com erro` : ""}`}</span>
        <div className="ml-auto flex gap-1.5">
          {temFalha && <Button size="sm" variant="outline" onClick={onTentarDeNovo}>Tentar de novo</Button>}
          {!ocupado && <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onLimpar} title="Fechar"><X size={14} /></Button>}
        </div>
      </div>
      <ul className="max-h-40 space-y-1 overflow-auto">
        {itens.map((i) => (
          <li key={i.id} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{i.nome}</span>
            {i.estado === "erro" ? <span className="text-destructive">{i.erro}</span>
              : i.estado === "ok" ? <CheckCircle2 size={12} className="text-emerald-500" />
              : <span className="w-24"><span className="block h-1.5 overflow-hidden rounded bg-muted"><span className="block h-full bg-primary transition-all" style={{ width: `${Math.round(i.fracao * 100)}%` }} /></span></span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 3: `ConsumoR2.tsx`**

```tsx
import { HardDrive } from "lucide-react";
import { R2_GRATIS_BYTES, formatarTamanhoGrande, fracaoDoR2 } from "@/lib/cursoMateriaisArvore";

/** Espaço deste curso e o total de todos os cursos contra os 10 GB grátis do R2 (atualiza em tempo real). */
export function ConsumoR2({ cursoBytes, totalBytes }: { cursoBytes: number; totalBytes: number }) {
  const f = fracaoDoR2(totalBytes);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5"><HardDrive size={13} /> Este curso: <strong className="text-foreground">{formatarTamanhoGrande(cursoBytes)}</strong></span>
      <span className="flex items-center gap-2">
        Todos os cursos: <strong className="text-foreground">{formatarTamanhoGrande(totalBytes)}</strong> de {formatarTamanhoGrande(R2_GRATIS_BYTES)}
        <span className="block h-1.5 w-28 overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={Math.round(f * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span className={`block h-full transition-all ${f > 0.9 ? "bg-red-500" : f > 0.7 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${Math.max(f * 100, totalBytes > 0 ? 1 : 0)}%` }} />
        </span>
      </span>
    </div>
  );
}
```

- [ ] **Step 4: `ArvoreLateral.tsx`**

```tsx
import { useState } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen, Home } from "lucide-react";
import { cn } from "@/lib/utils";
import { caminhoDe, filhosDe, type Material } from "@/lib/cursoMateriaisArvore";

interface Props {
  materiais: Material[];
  pastaId: string | null;
  onAbrir: (id: string | null) => void;
  /** Soltar um item arrastado em cima de uma pasta (ou do Geral = null) */
  onSoltar: (destinoId: string | null) => void;
}

function No({ m, materiais, pastaId, nivel, onAbrir, onSoltar }: Props & { m: Material; nivel: number }) {
  const subpastas = filhosDe(materiais, m.id).filter((x) => x.tipo === "pasta");
  const noCaminho = caminhoDe(materiais, pastaId).some((x) => x.id === m.id);
  const [aberto, setAberto] = useState(false);
  const expandido = aberto || noCaminho;
  const ativo = pastaId === m.id;
  return (
    <div>
      <div
        className={cn("group flex items-center gap-1 rounded px-1.5 py-1 text-sm hover:bg-muted", ativo && "bg-muted font-medium")}
        style={{ paddingLeft: 6 + nivel * 14 }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onSoltar(m.id); }}
      >
        <button className="h-5 w-5 shrink-0 text-muted-foreground" onClick={() => setAberto(!expandido)} aria-label={expandido ? "Recolher" : "Expandir"} disabled={!subpastas.length}>
          {subpastas.length ? (expandido ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : null}
        </button>
        <button className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onAbrir(m.id)}>
          {expandido ? <FolderOpen size={15} className="shrink-0 text-amber-500" /> : <Folder size={15} className="shrink-0 text-amber-500" />}
          <span className="truncate">{m.nome}</span>
        </button>
      </div>
      {expandido && subpastas.map((s) => <No key={s.id} m={s} materiais={materiais} pastaId={pastaId} nivel={nivel + 1} onAbrir={onAbrir} onSoltar={onSoltar} />)}
    </div>
  );
}

export function ArvoreLateral(props: Props) {
  const raizes = filhosDe(props.materiais, null).filter((x) => x.tipo === "pasta");
  return (
    <nav className="space-y-0.5" aria-label="Pastas do curso">
      <div
        className={cn("flex items-center gap-1.5 rounded px-2 py-1 text-sm hover:bg-muted", props.pastaId === null && "bg-muted font-medium")}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); props.onSoltar(null); }}
      >
        <button className="flex flex-1 items-center gap-1.5 text-left" onClick={() => props.onAbrir(null)}><Home size={15} /> Geral</button>
      </div>
      {raizes.map((r) => <No key={r.id} m={r} {...props} nivel={0} />)}
    </nav>
  );
}
```

- [ ] **Step 5: `ListaMateriais.tsx`**

```tsx
import { ArrowDown, ArrowUp, Download, ExternalLink, Folder, FolderInput, Link2, MoreVertical, NotebookText, Pencil, PlayCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconeArquivo } from "@/components/pdfs/IconeArquivo";
import { caminhoDe, tamanhoDaPasta, type Material } from "@/lib/cursoMateriaisArvore";
import { formatarTamanho } from "@/lib/pdfsArvore";
import { cn } from "@/lib/utils";

export interface AcoesLista {
  onAbrirPasta: (id: string) => void;
  onAbrirArquivo: (m: Material) => void;
  onAbrirNota: (m: Material) => void;
  onEditar: (m: Material) => void;
  onMover: (m: Material) => void;
  onExcluir: (m: Material) => void;
  onSubir: (m: Material) => void;
  onDescer: (m: Material) => void;
  onBaixarPasta: (m: Material) => void;
  onBaixarArquivo: (m: Material) => void;
  /** Arrastar um item (ou os selecionados) e soltar em uma pasta da lista */
  onArrastarPara: (itemId: string, pastaId: string) => void;
}

const previa = (m: Material) => (m.conteudo ?? "").replace(/\s+/g, " ").trim().slice(0, 120);

export function ListaMateriais({ itens, todos, buscando, selecionados, onSelecionar, acoes }: {
  itens: Material[]; todos: Material[]; buscando: boolean; selecionados: Set<string>; onSelecionar: (id: string, marcado: boolean) => void; acoes: AcoesLista;
}) {
  if (!itens.length) {
    return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{buscando ? "Nada encontrado." : "Nada aqui ainda. Crie uma pasta, suba arquivos, adicione um link ou escreva uma nota."}</p>;
  }
  const local = (m: Material) => caminhoDe(todos, m.parent_id).map((p) => p.nome).join(" / ");
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {itens.map((m, idx) => {
        const abrir = () => (m.tipo === "pasta" ? acoes.onAbrirPasta(m.id) : m.tipo === "arquivo" ? acoes.onAbrirArquivo(m)
          : m.tipo === "nota" ? acoes.onAbrirNota(m) : window.open(m.url!, "_blank", "noopener"));
        return (
          <li
            key={m.id}
            className={cn("flex items-center gap-3 px-3 py-2", selecionados.has(m.id) && "bg-muted/60")}
            draggable
            onDragStart={(e) => { e.dataTransfer.setData("text/plain", m.id); e.dataTransfer.effectAllowed = "move"; }}
            onDragOver={m.tipo === "pasta" ? (e) => e.preventDefault() : undefined}
            onDrop={m.tipo === "pasta" ? (e) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain"); if (id && id !== m.id) acoes.onArrastarPara(id, m.id); } : undefined}
          >
            <Checkbox checked={selecionados.has(m.id)} onCheckedChange={(v) => onSelecionar(m.id, v === true)} aria-label={`Selecionar ${m.nome}`} />
            <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={abrir}>
              {m.tipo === "pasta" ? <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500"><Folder size={18} /></span>
                : m.tipo === "link" ? <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/10 text-blue-500"><Link2 size={18} /></span>
                : m.tipo === "nota" ? <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/10 text-violet-500"><NotebookText size={18} /></span>
                : <IconeArquivo nome={m.arquivo_nome || m.nome} tamanho={36} />}
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{m.nome}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {m.tipo === "pasta" ? `Pasta · ${formatarTamanho(tamanhoDaPasta(todos, m.id))}`
                    : m.tipo === "arquivo" ? formatarTamanho(m.tamanho ?? 0)
                    : m.tipo === "link" ? m.url : previa(m) || "Nota vazia"}
                  {buscando && local(m) ? ` · ${local(m)}` : ""}
                </span>
              </span>
            </button>
            {m.tipo === "pasta" && m.url && (
              <Button size="sm" variant="outline" className="hidden gap-1.5 sm:inline-flex" onClick={() => window.open(m.url!, "_blank", "noopener")}>
                <PlayCircle size={14} /> Abrir aula
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Ações"><MoreVertical size={16} /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {m.tipo === "pasta" && m.url && <DropdownMenuItem className="gap-2 sm:hidden" onClick={() => window.open(m.url!, "_blank", "noopener")}><PlayCircle size={14} /> Abrir aula</DropdownMenuItem>}
                {m.tipo === "link" && <DropdownMenuItem className="gap-2" onClick={() => window.open(m.url!, "_blank", "noopener")}><ExternalLink size={14} /> Abrir link</DropdownMenuItem>}
                {m.tipo === "arquivo" && <DropdownMenuItem className="gap-2" onClick={() => acoes.onBaixarArquivo(m)}><Download size={14} /> Baixar</DropdownMenuItem>}
                {m.tipo === "pasta" && <DropdownMenuItem className="gap-2" onClick={() => acoes.onBaixarPasta(m)}><Download size={14} /> Baixar pasta (ZIP)</DropdownMenuItem>}
                <DropdownMenuItem className="gap-2" onClick={() => acoes.onEditar(m)}><Pencil size={14} /> {m.tipo === "arquivo" ? "Renomear" : "Editar"}</DropdownMenuItem>
                <DropdownMenuItem className="gap-2" onClick={() => acoes.onMover(m)}><FolderInput size={14} /> Mover</DropdownMenuItem>
                {!buscando && idx > 0 && <DropdownMenuItem className="gap-2" onClick={() => acoes.onSubir(m)}><ArrowUp size={14} /> Subir</DropdownMenuItem>}
                {!buscando && idx < itens.length - 1 && <DropdownMenuItem className="gap-2" onClick={() => acoes.onDescer(m)}><ArrowDown size={14} /> Descer</DropdownMenuItem>}
                <DropdownMenuItem className="gap-2 text-red-500 focus:text-red-500" onClick={() => acoes.onExcluir(m)}><Trash2 size={14} /> Excluir</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}
```

Renomear arquivo usa um diálogo simples: reaproveitar `PastaDialog` não serve (pede link). Na página (Task 6) o "Renomear" de arquivo abre `RenomearDialog`, definido no passo seguinte.

- [ ] **Step 6: Acrescentar `RenomearDialog` ao fim de `DialogosMateriais.tsx`**

```tsx
/** Renomear um arquivo (só o nome mostrado; o arquivo no armazenamento não muda). */
export function RenomearDialog({ item, onClose }: { item: Material | null; onClose: () => void }) {
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (item) setNome(item.nome); }, [item]);
  const salvar = async () => {
    if (!item || !nome.trim()) return;
    setSalvando(true);
    try { await atualizarMaterial(item.id, { nome }); onClose(); }
    catch { toast.error("Não consegui renomear."); } finally { setSalvando(false); }
  };
  return (
    <Dialog open={!!item} onOpenChange={(o) => { if (!o && !salvando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Renomear</DialogTitle><DialogDescription>O arquivo continua o mesmo; só o nome na lista muda.</DialogDescription></DialogHeader>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus onKeyDown={(e) => { if (e.key === "Enter") void salvar(); }} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button onClick={() => void salvar()} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 7: Conferir tipos**

Run: `rtk npx tsc --noEmit`
Expected: sem erro novo. Confirmar também que `@/components/ui/dropdown-menu` e `checkbox` existem (`ls src/components/ui`); `cursos.tsx` já usa o primeiro.

- [ ] **Step 8: Commit**

```bash
git add src/components/cursos/materiais/
git commit -m "feat(cursos): lista, arvore, dialogos, envio e consumo dos materiais"
```

---

### Task 6: Página `/cursos/$id`

**Files:**
- Create: `src/routes/_authenticated/cursos_.$id.tsx`
- Modify: `src/routeTree.gen.ts` (gerado pelo plugin do router ao subir o dev server; commitar o arquivo gerado)

**Interfaces:**
- Consumes: todos os componentes das Tasks 3 a 5.
- Produces: rota `/cursos/$id` (sufixo `_` em `cursos_` tira a página do aninhamento sob `cursos.tsx`, que não tem `<Outlet />`).

- [ ] **Step 1: Escrever a rota**

```tsx
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, FilePlus2, FolderPlus, FolderUp, Link2, Loader2, NotebookText, ArrowLeft, Search, Trash2, FolderInput } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { atualizarMaterial, baixarMaterial, baixarPastaZip, reordenar, salvarBlob } from "@/lib/cursoMateriais";
import { caminhoDe, filhosDe, podeMover, tamanhoDoCurso, type Material } from "@/lib/cursoMateriaisArvore";
import { buscar } from "@/lib/search";
import { useMateriais, useTotalR2 } from "@/components/cursos/materiais/useMateriais";
import { ArvoreLateral } from "@/components/cursos/materiais/ArvoreLateral";
import { ListaMateriais } from "@/components/cursos/materiais/ListaMateriais";
import { ConsumoR2 } from "@/components/cursos/materiais/ConsumoR2";
import { PainelEnvio, usePainelEnvio } from "@/components/cursos/materiais/PainelEnvio";
import { ExcluirDialog, LinkDialog, MoverDialog, PastaDialog, RenomearDialog } from "@/components/cursos/materiais/DialogosMateriais";
import { NotaDialog } from "@/components/cursos/materiais/NotaDialog";
import { VisualizadorMaterial } from "@/components/cursos/materiais/VisualizadorMaterial";

export const Route = createFileRoute("/_authenticated/cursos_/$id")({ component: MateriaisDoCurso });

function MateriaisDoCurso() {
  const { id: cursoId } = Route.useParams();
  const navigate = useNavigate();
  const { materiais, carregando } = useMateriais(cursoId);
  const totalR2 = useTotalR2();
  const envio = usePainelEnvio(cursoId, materiais);

  const [nomeCurso, setNomeCurso] = useState("");
  const [pastaId, setPastaId] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [pastaDlg, setPastaDlg] = useState<{ pasta: Material | null; parentId: string | null } | null>(null);
  const [linkDlg, setLinkDlg] = useState<{ link: Material | null; parentId: string | null } | null>(null);
  const [notaDlg, setNotaDlg] = useState<{ nota: Material | null; parentId: string | null } | null>(null);
  const [renomear, setRenomear] = useState<Material | null>(null);
  const [mover, setMover] = useState<Material[] | null>(null);
  const [excluir, setExcluir] = useState<Material[] | null>(null);
  const [vendo, setVendo] = useState<Material | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const inputArquivos = useRef<HTMLInputElement>(null);
  const inputPasta = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void supabase.from("cursos").select("nome").eq("id", cursoId).maybeSingle().then(({ data }) => setNomeCurso(data?.nome ?? ""));
  }, [cursoId]);

  // Se a pasta aberta sumir (excluída aqui ou em outra aba), volta ao Geral
  useEffect(() => {
    if (pastaId && !carregando && !materiais.some((m) => m.id === pastaId)) setPastaId(null);
  }, [materiais, pastaId, carregando]);
  // `webkitdirectory` não está nos tipos do React
  useEffect(() => { inputPasta.current?.setAttribute("webkitdirectory", ""); }, []);

  const itens = useMemo(() => {
    if (busca.trim()) {
      const r = buscar(materiais, busca, (m) => [m.nome, m.arquivo_nome, m.descricao, m.conteudo, m.url]);
      return r.itens;
    }
    return filhosDe(materiais, pastaId);
  }, [materiais, pastaId, busca]);

  const caminho = useMemo(() => caminhoDe(materiais, pastaId), [materiais, pastaId]);
  const pastaAtual = caminho[caminho.length - 1] ?? null;
  const itensSelecionados = materiais.filter((m) => selecionados.has(m.id));

  const subir = (arquivos: File[]) => void envio.enviar(arquivos, pastaId);
  const soltarItem = async (itemId: string, destinoId: string | null) => {
    if (!podeMover(materiais, itemId, destinoId)) { toast.error("Não dá para mover para dentro de si mesmo."); return; }
    const ids = selecionados.has(itemId) ? [...selecionados] : [itemId];
    try { for (const i of ids) if (podeMover(materiais, i, destinoId)) await atualizarMaterial(i, { parent_id: destinoId }); setSelecionados(new Set()); }
    catch { toast.error("Não consegui mover."); }
  };
  const trocar = async (m: Material, delta: -1 | 1) => {
    const irmaos = filhosDe(materiais, m.parent_id);
    const i = irmaos.findIndex((x) => x.id === m.id);
    const j = i + delta;
    if (j < 0 || j >= irmaos.length) return;
    const ordem = irmaos.map((x) => x.id);
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
    try { await reordenar(ordem); } catch { toast.error("Não consegui reordenar."); }
  };
  const baixarArquivo = async (m: Material) => {
    try { salvarBlob(await baixarMaterial(m), m.arquivo_nome || m.nome); } catch (e) { toast.error((e as Error)?.message || "Não consegui baixar."); }
  };
  const baixarPasta = async (m: Material) => {
    const t = toast.loading("Montando o ZIP…");
    try { await baixarPastaZip(m, materiais); toast.success("ZIP pronto.", { id: t }); } catch { toast.error("Não consegui montar o ZIP.", { id: t }); }
  };

  return (
    <div
      className="mx-auto max-w-6xl space-y-4 px-4 py-6"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setArrastando(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setArrastando(false); }}
      onDrop={async (e) => {
        setArrastando(false);
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        subir(await arquivosDoDrop(e.dataTransfer));
      }}
    >
      <header className="space-y-2">
        <Button variant="ghost" size="sm" className="-ml-2 gap-1.5" onClick={() => navigate({ to: "/cursos" })}><ArrowLeft size={14} /> Cursos</Button>
        <h1 className="text-2xl font-semibold">{nomeCurso || "Curso"}</h1>
        <ConsumoR2 cursoBytes={tamanhoDoCurso(materiais)} totalBytes={totalR2} />
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" className="gap-1.5" onClick={() => setPastaDlg({ pasta: null, parentId: pastaId })}><FolderPlus size={14} /> Nova pasta</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => inputArquivos.current?.click()}><FilePlus2 size={14} /> Subir arquivos</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => inputPasta.current?.click()}><FolderUp size={14} /> Subir pasta</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setLinkDlg({ link: null, parentId: pastaId })}><Link2 size={14} /> Adicionar link</Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setNotaDlg({ nota: null, parentId: pastaId })}><NotebookText size={14} /> Nova nota</Button>
        <div className="relative ml-auto w-full sm:w-64">
          <Search size={14} className="absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nos materiais" className="pl-8" />
        </div>
        <input ref={inputArquivos} type="file" multiple hidden onChange={(e) => { subir(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <input ref={inputPasta} type="file" multiple hidden onChange={(e) => { subir(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </div>

      <PainelEnvio itens={envio.itens} ocupado={envio.ocupado} temFalha={envio.temFalha} onTentarDeNovo={() => void envio.tentarDeNovo(pastaId)} onLimpar={envio.limpar} />

      {itensSelecionados.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <span>{itensSelecionados.length} selecionados</span>
          <Button size="sm" variant="outline" className="ml-auto gap-1.5" onClick={() => setMover(itensSelecionados)}><FolderInput size={14} /> Mover</Button>
          <Button size="sm" variant="destructive" className="gap-1.5" onClick={() => setExcluir(itensSelecionados)}><Trash2 size={14} /> Excluir</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelecionados(new Set())}>Limpar</Button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <aside className="hidden md:block"><ArvoreLateral materiais={materiais} pastaId={pastaId} onAbrir={(i) => { setPastaId(i); setBusca(""); }} onSoltar={(d) => void soltarItem(arrastadoRef.current, d)} /></aside>
        <section className="min-w-0 space-y-3">
          <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground" aria-label="Caminho">
            <button className="hover:text-foreground" onClick={() => setPastaId(null)}>Geral</button>
            {caminho.map((p) => (
              <span key={p.id} className="flex items-center gap-1"><ChevronRight size={12} /><button className="hover:text-foreground" onClick={() => setPastaId(p.id)}>{p.nome}</button></span>
            ))}
            {pastaAtual?.url && <Button size="sm" variant="link" className="ml-2 h-auto p-0" onClick={() => window.open(pastaAtual.url!, "_blank", "noopener")}>Abrir aula</Button>}
          </nav>
          {carregando ? <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Carregando…</div> : (
            <ListaMateriais
              itens={itens} todos={materiais} buscando={!!busca.trim()} selecionados={selecionados}
              onSelecionar={(i, v) => setSelecionados((s) => { const n = new Set(s); if (v) n.add(i); else n.delete(i); return n; })}
              acoes={{
                onAbrirPasta: (i) => { setPastaId(i); setBusca(""); },
                onAbrirArquivo: setVendo,
                onAbrirNota: (m) => setNotaDlg({ nota: m, parentId: m.parent_id }),
                onEditar: (m) => (m.tipo === "pasta" ? setPastaDlg({ pasta: m, parentId: m.parent_id })
                  : m.tipo === "link" ? setLinkDlg({ link: m, parentId: m.parent_id })
                  : m.tipo === "nota" ? setNotaDlg({ nota: m, parentId: m.parent_id }) : setRenomear(m)),
                onMover: (m) => setMover([m]),
                onExcluir: (m) => setExcluir([m]),
                onSubir: (m) => void trocar(m, -1),
                onDescer: (m) => void trocar(m, 1),
                onBaixarPasta: (m) => void baixarPasta(m),
                onBaixarArquivo: (m) => void baixarArquivo(m),
                onArrastarPara: (itemId, destino) => void soltarItem(itemId, destino),
              }}
            />
          )}
        </section>
      </div>

      {arrastando && <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 text-lg font-medium">Solte para enviar{pastaAtual ? ` em "${pastaAtual.nome}"` : " ao Geral"}</div>}

      <PastaDialog aberto={pastaDlg} cursoId={cursoId} materiais={materiais} onClose={() => setPastaDlg(null)} />
      <LinkDialog aberto={linkDlg} cursoId={cursoId} materiais={materiais} onClose={() => setLinkDlg(null)} />
      <NotaDialog aberto={notaDlg} cursoId={cursoId} materiais={materiais} onClose={() => setNotaDlg(null)} />
      <RenomearDialog item={renomear} onClose={() => setRenomear(null)} />
      <MoverDialog itens={mover} materiais={materiais} onClose={() => { setMover(null); setSelecionados(new Set()); }} />
      <ExcluirDialog itens={excluir} materiais={materiais} onClose={() => { setExcluir(null); setSelecionados(new Set()); }} />
      <VisualizadorMaterial material={vendo} onClose={() => setVendo(null)} />
    </div>
  );
}

/** Item arrastado dentro da página (a árvore lateral precisa saber qual é no drop). */
const arrastadoRef = { current: "" };
if (typeof document !== "undefined") {
  document.addEventListener("dragstart", (e) => { arrastadoRef.current = e.dataTransfer?.getData("text/plain") || arrastadoRef.current; }, true);
}

/**
 * Arquivos de um drop. Pasta arrastada vem como entrada de diretório: percorre a árvore e devolve os
 * arquivos com `webkitRelativePath` preenchido (o navegador só preenche isso no seletor de pasta).
 */
async function arquivosDoDrop(dt: DataTransfer): Promise<File[]> {
  const entradas = Array.from(dt.items ?? []).map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entradas.length) return Array.from(dt.files);
  const saida: File[] = [];
  const lerTodos = (leitor: FileSystemDirectoryReader) =>
    new Promise<FileSystemEntry[]>((resolve, reject) => {
      const acumulado: FileSystemEntry[] = [];
      const passo = () => leitor.readEntries((lote) => { if (!lote.length) resolve(acumulado); else { acumulado.push(...lote); passo(); } }, reject);
      passo();
    });
  const visitar = async (e: FileSystemEntry, prefixo: string): Promise<void> => {
    if (e.isFile) {
      const f = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej));
      Object.defineProperty(f, "webkitRelativePath", { value: prefixo ? `${prefixo}/${f.name}` : "" });
      saida.push(f);
    } else if (e.isDirectory) {
      const caminho = prefixo ? `${prefixo}/${e.name}` : e.name;
      for (const filho of await lerTodos((e as FileSystemDirectoryEntry).createReader())) await visitar(filho, caminho);
    }
  };
  for (const e of entradas) await visitar(e, e.isDirectory ? "" : "");
  return saida;
}
```

Correções de lógica a aplicar ao escrever o arquivo (o rascunho acima as marca):
1. Em `visitar`, para um **diretório de topo** o `prefixo` vale `""` e o caminho vira `e.name` (a pasta arrastada vira a pasta criada); para **arquivo de topo** `prefixo` vazio deixa `webkitRelativePath` vazio (arquivo solto). Isso já é o que o código faz; remover o ternário inútil `e.isDirectory ? "" : ""` e passar `""`.
2. Substituir o `arrastadoRef` global por `useRef<string>("")` dentro do componente, preenchido em `onDragStart` da `ListaMateriais`: acrescentar a `AcoesLista` o callback `onIniciarArraste: (id: string) => void`, chamado no `onDragStart` do `<li>`, e usar `onSoltar={(d) => void soltarItem(arrastadoRef.current, d)}` na árvore. Apagar o bloco global `document.addEventListener("dragstart"...)`.
3. `Link` importado de `@tanstack/react-router` não é usado: remover do import.

- [ ] **Step 2: Aplicar as correções 1 a 3 acima no arquivo e em `ListaMateriais.tsx`**

Em `ListaMateriais.tsx`, `AcoesLista` ganha `onIniciarArraste: (id: string) => void;` e o `<li>` fica com `onDragStart={(e) => { e.dataTransfer.setData("text/plain", m.id); e.dataTransfer.effectAllowed = "move"; acoes.onIniciarArraste(m.id); }}`. Na rota, `acoes` ganha `onIniciarArraste: (i) => { arrastadoRef.current = i; }`.

- [ ] **Step 3: Gerar a árvore de rotas e conferir tipos**

Run: `npm run dev` (deixar subir até a primeira compilação; o plugin do TanStack Router regenera `src/routeTree.gen.ts`), depois parar. Antes, matar vite antigos (memória `dev-server-local`).
Run: `rtk npx tsc --noEmit`
Expected: sem erro; `src/routeTree.gen.ts` mostra a rota `/cursos/$id`. Se a rota ficar aninhada sob `cursos.tsx` (a página de cursos "some" ao abrir `/cursos/<id>` ou a lista de cursos não aparece em `/cursos`), conferir o nome do arquivo: precisa ser exatamente `cursos_.$id.tsx` e o id da rota `"/_authenticated/cursos_/$id"`.

- [ ] **Step 4: Teste no navegador (dev server)**

Abrir `/cursos`, entrar em `/cursos/<id de um curso real>` pela URL. Conferir: cabeçalho com o nome e o consumo (0 B), botões, "Geral" vazio, criar pasta "Módulo 1" com link da aula, entrar nela (breadcrumb, botão "Abrir aula"), criar subpasta "Aula 1", criar link e nota dentro dela, renomear, mover, excluir. Em celular (DevTools 400px): sem rolagem horizontal, árvore escondida e breadcrumb funcionando. (Envio real de arquivo só no site publicado, Task 7: o R2 só aceita upload vindo do site.)

- [ ] **Step 5: Commit**

```bash
git add src/routes/_authenticated/cursos_.\$id.tsx src/routeTree.gen.ts src/components/cursos/materiais/ListaMateriais.tsx
git commit -m "feat(cursos): pagina /cursos/\$id com materiais por pasta, arquivo, link e nota"
```

---

### Task 7: Botão no card, limpeza ao excluir curso, publicação e teste real

**Files:**
- Modify: `src/routes/_authenticated/cursos.tsx` (imports ~linha 1-30, `handleDeleteCourse` linha 158, `CourseCard` linha 543, menu ~linha 636)

**Interfaces:**
- Consumes: `excluirMateriaisDoCurso` (Task 3); rota `/cursos/$id` (Task 6).

- [ ] **Step 1: Contador de materiais por curso**

Em `CursosPage`, junto dos outros `useState`, acrescentar e carregar a contagem (uma consulta só):

```tsx
const [qtdMateriais, setQtdMateriais] = useState<Record<string, number>>({});
useEffect(() => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  void (supabase.from("curso_materiais" as never) as any).select("curso_id").neq("tipo", "pasta").then(({ data }: { data: { curso_id: string }[] | null }) => {
    const c: Record<string, number> = {};
    for (const r of data ?? []) c[r.curso_id] = (c[r.curso_id] ?? 0) + 1;
    setQtdMateriais(c);
  });
}, []);
```

Passar `materiais={qtdMateriais[curso.id] ?? 0}` nos três `<CourseCard ... />` (linhas ~409, 432, 455) e acrescentar `materiais: number;` ao tipo de props de `CourseCard`, `materiais` aos parâmetros desestruturados.

- [ ] **Step 2: Botão "Materiais" no card**

Dentro do `DropdownMenuContent` do `CourseCard` (antes do item "Editar") e também visível como botão: acrescentar, no `CardContent`, logo antes do bloco `tipoAcesso === "drive"`:

```tsx
<Button
  variant="outline"
  size="sm"
  className="w-full gap-2"
  onClick={() => navigate({ to: "/cursos/$id", params: { id: curso.id } })}
>
  <FolderOpen size={14} /> Materiais{materiais > 0 ? ` (${materiais})` : ""}
</Button>
```

`CourseCard` não tem `navigate`: receber `onMateriais: () => void` por props e, nos três usos, passar `onMateriais={() => navigate({ to: "/cursos/$id", params: { id: curso.id } })}`; o botão usa `onClick={onMateriais}`. Importar `FolderOpen` do `lucide-react` (acrescentar ao import existente da linha 3).

- [ ] **Step 3: Limpar o R2 ao excluir curso**

Em `handleDeleteCourse`, antes do `supabase.from("cursos").delete()`:

```tsx
await excluirMateriaisDoCurso(deletingCourse.id); // apaga os arquivos no R2 (o cascade só apagaria as linhas)
```

e importar `import { excluirMateriaisDoCurso } from "@/lib/cursoMateriais";`. Se essa chamada falhar, o `catch` existente mostra "Erro ao remover curso" e o curso não é apagado (nada fica órfão).

- [ ] **Step 4: Conferir tipos e testes**

Run: `rtk npx tsc --noEmit` e `npm test`
Expected: sem erro de tipo; todos os `node --test` passam.

- [ ] **Step 5: Publicar e testar no site**

Fazer o deploy do front (push na `main` publica na Cloudflare: ver `_knowledge/tecnico/publicar-e-deploy.md`; confirmar com o André antes do push). No site publicado, com um curso de teste "[TESTE] Materiais":
1. Subir 2 arquivos soltos (um PDF e uma imagem) e um ZIP: aparecem com tamanho; o consumo do cabeçalho e a barra sobem sozinhos durante e depois do envio.
2. Subir uma pasta com subpastas e um `.DS_Store`: a árvore é recriada, o lixo não aparece.
3. Subir um arquivo acima de 200 MB: recusado com a mensagem, o resto do lote segue.
4. Abrir PDF, imagem, texto, e o ZIP (navegar nas pastas internas, abrir um arquivo, baixar um item).
5. Baixar uma pasta (ZIP gerado) e um arquivo.
6. Criar nota dentro de uma aula, colar um print, salvar, reabrir, apagar o print, salvar: o objeto `notas/...` some do R2.
7. Em duas abas do mesmo curso, excluir um arquivo numa: a outra e o consumo atualizam sozinhos.
8. Excluir a pasta de teste e depois o curso de teste: nenhum objeto sobra (`listarR2("cursos")` no console da página ou a função `r2` com `acao: "listar"`, prefixo `cursos/`, deve voltar vazio).
Apagar todo material [TESTE] pelo próprio app.

- [ ] **Step 6: Registrar no cofre (regra do projeto)**

Atualizar em `C:\Users\Andre\Sistemas\Gestão de Operação\Obsidian Gestão de Operação\Gestão de Operação`: `_memory/current-state.md` (curto, até 8.000 caracteres), topo de `_memory/historico.md`, `_knowledge/modulos/cursos.md` (como funciona, dados, código, armadilhas: `cursos_.$id`, `apagarR2` e não `apagarNosDois`, redeploy da `r2`), `_knowledge/tecnico/banco-de-dados.md` (tabela `curso_materiais`) e `_decisions/2026-11-22-cursos-materiais-dos-cursos.md` (status: no ar). Sem chaves nem segredos, sem travessão.

- [ ] **Step 7: Commit**

```bash
git add src/routes/_authenticated/cursos.tsx
git commit -m "feat(cursos): botao Materiais no card e limpeza do R2 ao excluir curso"
```

---

## Self-Review

**Spec coverage:** árvore única de pastas sem tipo módulo/aula (T1 CHECK + T2 + T5 `PastaDialog`); link da aula opcional e botão "Abrir aula" (T5 `ListaMateriais`, T6 breadcrumb); renomear tudo (T5 `PastaDialog`/`LinkDialog`/`RenomearDialog`, nota em `NotaDialog`); arquivos, pasta inteira, ZIP, links soltos (T3 `enviarLote`, T6 inputs e drop); ZIP aberto no navegador com ZIP dentro de ZIP e corte de 300 MB (T4); prévia de pdf/imagem/vídeo/áudio/texto, o resto só Baixar (T2 `tipoDePrevia`, T4); baixar pasta como ZIP (T3 `baixarPastaZip`); notas com `EditorNota`, imagens no R2 e limpeza (T3 `salvarNota`/`excluirMateriais`, T4 `NotaDialog`); limite 200 MB sem total por curso (T2, T3); consumo em tempo real do curso e total contra 10 GB (T3 hooks, T5 `ConsumoR2`); Realtime e RLS (T1); R2 módulo `cursos` + redeploy (T1); excluir curso limpa R2 (T3, T7); busca (T6 via `buscar` de `search.ts`, padrão tolerante do sistema); seleção em massa e mover (T5/T6); celular com breadcrumb e árvore escondida (T6); botão "Materiais" com contador (T7).

**Desvio declarado:** reordenar é por "Subir/Descer" no menu (e arrastar um item para uma pasta move para dentro dela), não arrastar entre irmãos. Arrastar para reordenar fica fora (ponytail: add quando o André sentir falta).

**Placeholder scan:** sem TBD. Pontos de verificação explícitos e não adivinhados: nome exato de `normalizarUrl` (T3, T5) e forma do `NoDoc` vazio (T4) têm passo de conferência.

**Type consistency:** `Material`, `ItemEnvio`, `enviarLote`, `salvarNota`, `excluirMateriais`, `AcoesLista` (com `onIniciarArraste` acrescentado na T6) e props dos diálogos batem entre T2 a T6.

---

### Task 8: Hub `/cursos/materiais` (todos os cursos, ordenação e "Assistindo")

**Files:**
- Create: `src/lib/cursosOrdem.ts`, `src/lib/cursosOrdem.test.ts`, `src/routes/_authenticated/cursos_.materiais.tsx`
- Modify: `src/routes/_authenticated/cursos.tsx` (botão "Materiais dos cursos" no cabeçalho), `src/routes/_authenticated/cursos_.$id.tsx` (selo "Assistindo" e link de volta), `src/routeTree.gen.ts`

**Interfaces:**
- Produces (`cursosOrdem.ts`, sem alias `@/`, imports relativos):
  - `type ModoOrdem = "alfabetica" | "adicao" | "personalizada"`
  - `interface CursoOrdenavel { id: string; nome: string; created_at: string | null; ordem_materiais: number | null; em_andamento: boolean | null }`
  - `ordenarCursos<T extends CursoOrdenavel>(cursos: T[], modo: ModoOrdem): T[]` (não muta; alfabética `localeCompare("pt-BR")`; adição = `created_at` crescente, nulo por último; personalizada = `ordem_materiais` crescente, sem valor vai para o fim por nome)
  - `moverNaOrdem(ids: string[], id: string, destinoId: string): string[]` (tira `id` e reinsere na posição de `destinoId`)
  - `ordemPersonalizadaDe<T extends CursoOrdenavel>(cursos: T[]): string[]` (ids na ordem personalizada atual)
- Regras da tela: três botões de ordenação (A–Z, Mais antigos primeiro / ordem de adição, Personalizada); o modo escolhido fica em `localStorage` (`materiais.ordem`, com try/catch). Na Personalizada, arrastar um card sobre outro e/ou botões Subir/Descer gravam `cursos.ordem_materiais = 0..n` de todos os cursos visíveis na ordem nova (salva ao soltar, com toast de erro se falhar). Nos outros modos o arrastar fica desligado.
- Diferencial "Assistindo": curso com `em_andamento = true` ganha selo verde "Assistindo" e borda esquerda verde (mesmo visual da aba Cursos); há um filtro "Só assistindo" e um interruptor no próprio card que alterna `em_andamento` (mesma coluna da aba Cursos, então os dois lados ficam sincronizados). Assistindo NÃO muda a ordem escolhida.
- Cada card: nome, categoria, selo Assistindo, qtd de materiais e tamanho do curso (agregado de `curso_materiais`, atualizado por Realtime), botão "Abrir materiais" → `/cursos/$id` e link "Ver na aba Cursos" → `/cursos`.
- No cabeçalho de `cursos.tsx`: botão "Materiais dos cursos" → `/cursos/materiais`. Em `cursos_.$id.tsx`: selo "Assistindo" quando aplicável e botão de voltar para `/cursos/materiais` além do atalho para Cursos.
- Migration: a coluna `cursos.ordem_materiais` já está na Task 1.

- [ ] **Step 1: Testes de `cursosOrdem.ts`** (falham antes): alfabética sem acento/maiúscula; adição com `created_at` nulo no fim; personalizada respeita `ordem_materiais` e põe sem valor no fim por nome; `moverNaOrdem` move para frente e para trás e ignora ids desconhecidos; não muta o array de entrada.
- [ ] **Step 2: Rodar `node --test src/lib/cursosOrdem.test.ts` (FAIL), implementar, rodar (PASS).**
- [ ] **Step 3: Rota `cursos_.materiais.tsx`** com busca em tempo real de `cursos` (+ `curso_categorias(nome)`) e agregado de `curso_materiais` por curso (reusar `useTotalR2` e a regra de `tamanhoDoCurso` por agregação local), Realtime em `cursos` e `curso_materiais`, ordenação, filtro, arrastar, interruptor Assistindo.
- [ ] **Step 4: Botões de navegação em `cursos.tsx` e `cursos_.$id.tsx`; regenerar `routeTree.gen.ts`; `rtk npx tsc --noEmit` e `npm test`.**
- [ ] **Step 5: Teste no navegador** (dev): trocar os 3 modos; na Personalizada arrastar e recarregar a página (ordem fica); alternar Assistindo no hub e conferir na aba Cursos (e o inverso); celular 400px sem rolagem horizontal.
- [ ] **Step 6: Commit** `feat(cursos): hub de materiais com ordenacao, ordem personalizada e destaque Assistindo`.
