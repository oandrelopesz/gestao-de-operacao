# Progresso (despachante Jev)

Plano: `2026-11-30-atendimento-grok.md` | gerado 2026-11-30T20:00:49.343Z

## Auditoria

- Itens: 8. Finais (revisados): 0. Aguardando revisao: 0. Pendentes de execucao: 8 (0% concluido).
- Ondas de execucao pendentes: 4. Maior onda: 3 itens simultaneos.
- Executores pendentes: haiku 3, sonnet 4, opus 1. Revisor padrao: opus alto.
- Revisao REFORCADA (risco alto): A3, A4, A8. O revisor relê tudo desses itens e roda o check antes de aprovar.

## Execucao (cada onda roda em paralelo, em background; a proxima so comeca quando a anterior fecha)

Cada executor grava `relatorios-2026-11-30-atendimento-grok/<ID>.md` (inicio, fim, arquivos, o que fez, resultado do check, duvidas) e muda o item para `[r]`. Nao marca `[x]`.

### Onda 1

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| A1 | haiku | low | supabase/functions/atendimento/regras.ts, supabase/functions/atendimento/regras.test.ts, package.json | `node --test supabase/functions/atendimento/regras.test.ts` |
| A2 | haiku | low | supabase/functions/_comum/evolution.ts, supabase/functions/relatorios-envio/index.ts | `grep -c instBusiness supabase/functions/relatorios-envio/index.ts` |
| A3 | sonnet | high | supabase/migrations/20261130120000_atendimento.sql | `ls supabase/migrations/20261130120000_atendimento.sql` |

### Onda 2

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| A4 | sonnet | high | supabase/functions/atendimento/index.ts, supabase/config.toml | `ls supabase/functions/atendimento/index.ts` |
| A6 | haiku | low | src/lib/relatoriosApi.ts, src/lib/atendimentoApi.ts | `npx tsc --noEmit -p .` |

### Onda 3

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| A5 | sonnet | medium | supabase/functions/atendimento/index.ts | `ls supabase/functions/atendimento/index.ts` |
| A7 | sonnet | high | src/components/atendimento/CartaoSugestao.tsx, src/components/atendimento/AlertasLista.tsx, src/routes/_authenticated/atendimento.tsx, src/lib/nav.tsx, src/routes/_authenticated.tsx, src/routeTree.gen.ts | `npx tsc --noEmit -p .` |

### Onda 4

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| A8 | opus | high | docs/ | `npm test` |

## Revisao

Depois que todas as ondas fecharem, um unico revisor (opus, esforco alto) le os relatorios, confere os arquivos, roda os checks e grava `REVISAO-2026-11-30-atendimento-grok.md` com um veredito por item (APROVADO, AJUSTADO ou REFAZER) e a linha final `RESULTADO: aprovados N, ajustados N, refazer N`. Aprovados e ajustados viram `[x]`; REFAZER volta a `[ ]` com `exec: sonnet`.

## Status por item

| Item | Estado | Executor | Relatorio | Descricao |
|---|---|---|---|---|
| A1 | pendente | haiku | - | Task 2 passos 1 a 5: gravar regras.ts e regras.test.ts exatamente como no plano, rodar o teste e aju |
| A2 | pendente | haiku | - | Task 3 passos 1 e 2: criar _comum/evolution.ts e fazer relatorios-envio usar evoBase(instBusiness()) |
| A3 | pendente | sonnet | - | Task 1: gravar a migration, aplicar no banco uajusldnvzgakffofkhl (MCP apply_migration) e conferir t |
| A4 | pendente | sonnet | - | Task 4 passos 1 e 2 (código); passos 3 a 5 (secrets, deploy e teste da porta do Grok) na sessão prin |
| A5 | pendente | sonnet | - | Task 5 passos 1 a 6 (agendar, cancelar, melhorar, enviarUma, tick, roteador); passos 7 e 8 na sessão |
| A6 | pendente | haiku | - | Task 6: exportar chamarFuncao em relatoriosApi.ts e criar atendimentoApi.ts exatamente como no plano |
| A7 | pendente | sonnet | - | Task 7 passos 1 a 5 (UI no padrão de links.tsx e EnvioRelatorios.tsx); passo 6 (playwright) na sessã |
| A8 | pendente | opus | - | Task 8: secrets, deploy das funções, E2E na trava, push, cofre e prompt do Grok. Segurança e deploy: |
