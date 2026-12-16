# Progresso (despachante Jev)

Plano: `2026-11-18-radar-ia-fase-1.md` | gerado 2026-11-18T03:35:55.307Z

## Auditoria

- Itens: 14. Finais (revisados): 0. Aguardando revisao: 0. Pendentes de execucao: 14 (0% concluido).
- Ondas de execucao pendentes: 4. Maior onda: 5 itens simultaneos.
- Executores pendentes: haiku 5, sonnet 6, opus 3. Revisor padrao: opus alto.
- Revisao REFORCADA (risco alto): M1. O revisor relê tudo desses itens e roda o check antes de aprovar.

## Execucao (cada onda roda em paralelo, em background; a proxima so comeca quando a anterior fecha)

Cada executor grava `relatorios-2026-11-18-radar-ia-fase-1/<ID>.md` (inicio, fim, arquivos, o que fez, resultado do check, duvidas) e muda o item para `[r]`. Nao marca `[x]`.

### Onda 1

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| V1 | sonnet | high | supabase/functions/radar/validar.ts, src/lib/radarValidar.test.ts | `node --test src/lib/radarValidar.test.ts` |
| L1 | haiku | low | src/lib/radar.ts, src/lib/radar.test.ts | `node --test src/lib/radar.test.ts` |
| U1 | haiku | low | src/components/ui/accordion.tsx | `npx tsc --noEmit` |
| M1 | opus | high | supabase/migrations/20261118120000_radar_ia.sql | `node tools/radar/conferir-migration.mjs` |
| T1 | sonnet | high | tools/radar/testar-api.mjs, tools/radar/payload-exemplo.json | `node --check tools/radar/testar-api.mjs` |

### Onda 2

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| F1 | opus | high | supabase/functions/radar/index.ts, supabase/config.toml, supabase/functions/_comum/acesso.ts | `npx tsc --noEmit` |
| D1 | sonnet | high | src/lib/radarDados.ts | `npx tsc --noEmit` |
| C1 | sonnet | high | src/components/radar/TextoWhatsapp.tsx, src/components/radar/CardAchado.tsx | `npx tsc --noEmit` |
| B1 | haiku | low | src/components/radar/BarraFiltros.tsx | `npx tsc --noEmit` |

### Onda 3

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| VD | sonnet | high | src/components/radar/VisaoDia.tsx | `npx tsc --noEmit` |
| VC | haiku | low | src/components/radar/VisaoCards.tsx, src/components/radar/VisaoTabela.tsx | `npx tsc --noEmit` |
| VCal | haiku | low | src/components/radar/VisaoCalendario.tsx | `npx tsc --noEmit` |
| VK | sonnet | high | src/components/radar/VisaoKanban.tsx | `npx tsc --noEmit` |

### Onda 4

| Item | Executor | Esforco | Arquivos | Check (aceite) |
|---|---|---|---|---|
| RT | opus | high | src/routes/_authenticated/radar.tsx, src/lib/nav.tsx, src/routeTree.gen.ts | `npx tsc --noEmit` |

## Revisao

Depois que todas as ondas fecharem, um unico revisor (opus, esforco alto) le os relatorios, confere os arquivos, roda os checks e grava `REVISAO-2026-11-18-radar-ia-fase-1.md` com um veredito por item (APROVADO, AJUSTADO ou REFAZER) e a linha final `RESULTADO: aprovados N, ajustados N, refazer N`. Aprovados e ajustados viram `[x]`; REFAZER volta a `[ ]` com `exec: sonnet`.

## Status por item

| Item | Estado | Executor | Relatorio | Descricao |
|---|---|---|---|---|
| V1 | pendente | sonnet | - | Validação do envelope da ingestão (seções 5.3 e 5.5 da especificação), módulo puro sem Deno nem impo |
| L1 | pendente | haiku | - | Implementar exatamente o contrato C-LIB deste plano (nomes, assinaturas e comportamento), com testes |
| U1 | pendente | haiku | - | Criar o componente Accordion padrão do shadcn/ui (Accordion, AccordionItem, AccordionTrigger, Accord |
| M1 | pendente | opus | - | Sessão principal. Migration da seção 3.1 da spec (tabelas, enums, triggers, permissões so_andre estr |
| F1 | pendente | opus | - | Sessão principal. Edge function radar (seção 3.2 da spec) e export de iguais. |
| T1 | pendente | sonnet | - | Script de testes de integração da função radar (seção 6 da spec, parte "Integração"), em Node 24 sem |
| D1 | pendente | sonnet | - | Implementar exatamente o contrato C-DADOS deste plano, usando os tipos e funções de src/lib/radar.ts |
| C1 | pendente | sonnet | - | TextoWhatsapp e CardAchado do contrato C-UI, conforme seção 7.4 da especificação. Card: borda esquer |
| B1 | pendente | haiku | - | BarraFiltros do contrato C-UI (seção 7.2 da especificação). Desktop (lg): botões alternáveis de clas |
| VD | pendente | sonnet | - | VisaoDia do contrato C-UI (seção 7.3 item 1 e 7.5 da especificação). data = filtros.dia ?? hojeSP(). |
| VC | pendente | haiku | - | VisaoCards e VisaoTabela do contrato C-UI (seção 7.3 itens 2 e 3 da especificação). Cards: agrupar p |
| VCal | pendente | haiku | - | VisaoCalendario do contrato C-UI (seção 7.3 item 4). Mês corrente a partir de filtros.dia ou hojeSP( |
| VK | pendente | sonnet | - | VisaoKanban do contrato C-UI (seção 7.3 item 5). Colunas Novo, Lido, Testando, Aplicado, Descartado  |
| RT | pendente | opus | - | Sessão principal. Rota /radar (validateSearch com lerFiltros/filtrosParaSearch, Tabs de visões, Barr |
