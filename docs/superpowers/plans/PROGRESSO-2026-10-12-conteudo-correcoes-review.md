# Progresso (despachante Jev)

Plano: `2026-10-12-conteudo-correcoes-review.md` | gerado 2026-10-12T18:29:06.339Z

## Auditoria

- Itens: 11. Finais (revisados): 0. Aguardando revisao: 3. Pendentes de execucao: 8 (0% concluido).
- Ondas de execucao pendentes: 2. Maior onda: 5 itens simultaneos.
- Executores pendentes: haiku 3, sonnet 5, opus 0. Revisor padrao: sonnet alto.
- Revisao REFORCADA (risco alto): E1, M1. O revisor relê tudo desses itens e roda o check antes de aprovar.

## Execucao (cada onda roda em paralelo, em background; a proxima so comeca quando a anterior fecha)

Cada executor grava `relatorios-2026-10-12-conteudo-correcoes-review/<ID>.md` (inicio, fim, arquivos, o que fez, resultado do check, duvidas) e muda o item para `[r]`. Nao marca `[x]`.

### Onda 1

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| E1 | sonnet | high | supabase/functions/conteudo/etapas.ts | `npx -y deno@2 check --node-modules-dir=none --no-lock supabase/functions/conteudo/index.ts && npm test` |
| I1 | sonnet | high | supabase/functions/conteudo/index.ts | `npx -y deno@2 check --node-modules-dir=none --no-lock supabase/functions/conteudo/index.ts` |
| M1 | sonnet | high | supabase/functions/conteudo/moldes.ts | `npx -y deno@2 check --node-modules-dir=none --no-lock supabase/functions/conteudo/index.ts` |
| U1 | sonnet | high | src/lib/conteudo.ts | `npx tsc --noEmit -p .` |
| U5 | haiku | low | src/components/conteudo/AbaMoldes.tsx | `npx tsc --noEmit -p .` |

### Onda 2

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| U2 | haiku | low | src/components/conteudo/Clientes.tsx | `npx tsc --noEmit -p .` |
| U3 | haiku | low | src/components/conteudo/PostDialog.tsx | `npx tsc --noEmit -p .` |
| U4 | sonnet | high | src/components/conteudo/AbaKit.tsx | `npx tsc --noEmit -p .` |

## Revisao

Depois que todas as ondas fecharem, um unico revisor (sonnet, esforco alto) le os relatorios, confere os arquivos, roda os checks e grava `REVISAO-2026-10-12-conteudo-correcoes-review.md` com um veredito por item (APROVADO, AJUSTADO ou REFAZER) e a linha final `RESULTADO: aprovados N, ajustados N, refazer N`. Aprovados e ajustados viram `[x]`; REFAZER volta a `[ ]` com `exec: sonnet`.

Aguardando revisao agora: R1, D1, S1.

## Status por item

| Item | Estado | Executor | Relatorio | Descricao |
|---|---|---|---|---|
| R1 | revisar | sonnet | sim | Regras puras com testes (escreva o teste antes). (a) Tipo `Molde` ganha `anterior?: Molde` (a última |
| D1 | revisar | haiku | sim | Em `lerPastas`, além do limite de 4 níveis e 60 pastas com imagem: conte as pastas visitadas e pare  |
| S1 | revisar | haiku | sim | No filtro `locais` (perto do comentário "nota acima de 1 milhão"), deixe de fora também o binário (` |
| E1 | pendente | sonnet | - | (a) Tentativa contada na trava: `passo` seleciona `id, status, tentativas`; `avancar(sb, id, status, |
| I1 | pendente | sonnet | - | (a) `gerarSemana`: `postsDaSemana(segunda, c.agenda ?? [], Date.now() + 60 * 60_000)` (só dias a pel |
| M1 | pendente | sonnet | - | (a) Versão aprovada preservada: ao gravar a nova versão, `anterior` = `atual` (sem o `anterior` dele |
| U1 | pendente | sonnet | - | (a) `ligarCliente(...)` passa a devolver `Promise<string>`, o id da linha criada (`insert([v]).selec |
| U2 | pendente | haiku | - | (a) Em `configurar`: `const id = await ligarCliente({...})` e `kitDoCofre(id)` (hoje passa `i.client |
| U3 | pendente | haiku | - | (a) `descartarPost(post)` em vez de `descartarPost(post.id)`. (b) Post em `erro`: ao lado de "Tentar |
| U4 | pendente | sonnet | - | (a) O rascunho volta ao salvo sempre que o salvo muda: `const salvo = JSON.stringify(formDe(cliente) |
| U5 | pendente | haiku | - | (a) Molde com `anterior` (nova versão de um molde aprovado): etiqueta "Nova versão aguardando aprova |
