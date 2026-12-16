# Progresso (despachante Jev)

Plano: `2026-10-12-conteudo-kit-automatico.md` | gerado 2026-10-12T16:37:23.979Z

## Auditoria

- Itens: 9. Finais (revisados): 0. Aguardando revisao: 0. Pendentes de execucao: 9 (0% concluido).
- Ondas de execucao pendentes: 5. Maior onda: 3 itens simultaneos.
- Executores pendentes: haiku 2, sonnet 6, opus 1. Revisor padrao: opus alto.
- Revisao REFORCADA (risco alto): K9. O revisor relê tudo desses itens e roda o check antes de aprovar.

## Execucao (cada onda roda em paralelo, em background; a proxima so comeca quando a anterior fecha)

Cada executor grava `relatorios-2026-10-12-conteudo-kit-automatico/<ID>.md` (inicio, fim, arquivos, o que fez, resultado do check, duvidas) e muda o item para `[r]`. Nao marca `[x]`.

### Onda 1

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| K1 | sonnet | high | supabase/migrations/20261012180000_conteudo_oculto.sql | `node --env-file=.env -e "fetch(process.env.VITE_SUPABASE_URL+'/rest/v1/conteudo_clientes?select=oculto&limit=1',{headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY}}).then(r=>console.log(r.status))"` |
| K2 | sonnet | medium | supabase/functions/conteudo/regras.ts, src/lib/conteudoRegras.test.ts | `node --test src/lib/conteudoRegras.test.ts` |

### Onda 2

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| K3 | haiku | low | supabase/functions/conteudo/prompts.ts, src/lib/conteudoRegras.test.ts | `node --test src/lib/conteudoRegras.test.ts` |
| K4 | sonnet | high | supabase/functions/conteudo/render.ts, supabase/functions/conteudo/montagem.ts | `npx -y deno@2 check --node-modules-dir=none --no-lock supabase/functions/conteudo/montagem.ts` |
| K6 | sonnet | medium | tools/cofre-sync/sync.mjs | `node --check tools/cofre-sync/sync.mjs` |

### Onda 3

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| K5 | sonnet | high | supabase/functions/conteudo/index.ts | `npx -y deno@2 check --node-modules-dir=none --no-lock supabase/functions/conteudo/index.ts` |
| K7 | haiku | low | src/lib/conteudo.ts | `npx tsc --noEmit -p .` |

### Onda 4

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| K8 | sonnet | high | src/components/conteudo/Clientes.tsx, src/components/conteudo/AbaKit.tsx | `npx tsc --noEmit -p .` |

### Onda 5

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| K9 | opus | high | (exclusivo) | `curl -s https://uajusldnvzgakffofkhl.supabase.co/functions/v1/conteudo` |

## Revisao

Depois que todas as ondas fecharem, um unico revisor (opus, esforco alto) le os relatorios, confere os arquivos, roda os checks e grava `REVISAO-2026-10-12-conteudo-kit-automatico.md` com um veredito por item (APROVADO, AJUSTADO ou REFAZER) e a linha final `RESULTADO: aprovados N, ajustados N, refazer N`. Aprovados e ajustados viram `[x]`; REFAZER volta a `[ ]` com `exec: sonnet`.

## Status por item

| Item | Estado | Executor | Relatorio | Descricao |
|---|---|---|---|---|
| K1 | pendente | sonnet | - | Migration idempotente: ALTER TABLE public.conteudo_clientes ADD COLUMN IF NOT EXISTS oculto boolean  |
| K2 | pendente | sonnet | - | Contratos de regras.ts acima, com os testes; rodar também npm test e npx tsc --noEmit -p . |
| K3 | pendente | haiku | - | Contrato de prompts.ts acima (ESQUEMA_KIT, SYSTEM_KIT) e o teste do esquema; rodar também npx tsc -- |
| K4 | pendente | sonnet | - | Contrato de render.ts e montagem.ts acima (cssFontshare, resolverFonte, fontshare no carregarRecurso |
| K5 | pendente | sonnet | - | Contrato de index.ts acima (cofre_sync binário, kit_do_cofre, semana sem ocultos e sem aviso de quem |
| K6 | pendente | sonnet | - | Contrato do script acima (logos de Anexos em binário); não rodar o script |
| K7 | pendente | haiku | - | Contrato de src/lib/conteudo.ts acima (oculto, kitDoCofre, ocultarClientes) |
| K8 | pendente | sonnet | - | Contrato da tela acima (lista com busca, ocultar um a um e em massa, ligar ao abrir com kit do cofre |
| K9 | pendente | opus | - | Sessão principal: publicar a função, rodar o script do cofre, "Puxar tudo do cofre" na Kobe, conferi |
