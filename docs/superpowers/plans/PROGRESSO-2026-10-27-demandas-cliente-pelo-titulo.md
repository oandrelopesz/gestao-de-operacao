# Progresso (despachante Jev)

Plano: `2026-10-27-demandas-cliente-pelo-titulo.md` | gerado 2026-10-27T15:23:59.120Z

## Auditoria

- Itens: 5. Finais (revisados): 0. Aguardando revisao: 0. Pendentes de execucao: 5 (0% concluido).
- Ondas de execucao pendentes: 4. Maior onda: 2 itens simultaneos.
- Executores pendentes: haiku 3, sonnet 2, opus 0. Revisor padrao: sonnet alto.

## Execucao (cada onda roda em paralelo, em background; a proxima so comeca quando a anterior fecha)

Cada executor grava `relatorios-2026-10-27-demandas-cliente-pelo-titulo/<ID>.md` (inicio, fim, arquivos, o que fez, resultado do check, duvidas) e muda o item para `[r]`. Nao marca `[x]`.

### Onda 1

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| CT1 | haiku | low | src/lib/clienteNoTitulo.ts, src/lib/clienteNoTitulo.test.ts | `node --test src/lib/clienteNoTitulo.test.ts && npm test` |

### Onda 2

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| CT2 | haiku | low | src/routes/_authenticated/index.tsx | `npx tsc --noEmit -p . && npm test` |
| CT3 | haiku | low | src/components/DemandaForm.tsx | `npx tsc --noEmit -p . && npm test` |

### Onda 3

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| CT4 | sonnet | medium | tools/auditoria-mobile/testar-cliente-no-titulo.mjs, tools/auditoria-mobile/README.md | `cd tools/auditoria-mobile && node testar-cliente-no-titulo.mjs http://localhost:5178/` |

### Onda 4

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| CT5 | sonnet | high | cofre, _memory, _decisions | `gh issue view 1 --json state -q .state` |

## Revisao

Depois que todas as ondas fecharem, um unico revisor (sonnet, esforco alto) le os relatorios, confere os arquivos, roda os checks e grava `REVISAO-2026-10-27-demandas-cliente-pelo-titulo.md` com um veredito por item (APROVADO, AJUSTADO ou REFAZER) e a linha final `RESULTADO: aprovados N, ajustados N, refazer N`. Aprovados e ajustados viram `[x]`; REFAZER volta a `[ ]` com `exec: sonnet`.

## Status por item

| Item | Estado | Executor | Relatorio | Descricao |
|---|---|---|---|---|
| CT1 | pendente | haiku | - | Task 1: criar a função e o teste exatamente como no plano; commit. |
| CT2 | pendente | haiku | - | Task 2: import e insert do handleQuickAdd com cliente_id/clientes_extras e select com join; commit. |
| CT3 | pendente | haiku | - | Task 3: useRef clientePeloTitulo, onChange do título, onEscolher encerra o automático; commit. |
| CT4 | pendente | sonnet | - | Task 4 steps 1-5: script de tela, servidor local único, rodar, limpar. |
| CT5 | pendente | sonnet | - | Task 4 steps 6-7: commit com Closes #1, push, conferir no site, cofre e comentário na issue. |
