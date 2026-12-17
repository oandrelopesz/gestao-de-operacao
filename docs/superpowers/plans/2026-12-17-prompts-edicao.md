# Prompts para edição Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba `/prompts` para guardar, copiar, editar e apagar prompts de edição de vídeo por cliente, que somem no churn.

**Architecture:** Uma tabela `prompts_edicao` ligada a `clientes`. A leitura esconde cliente arquivado ou com churn encerrado usando `churnEncerrado`; sem gatilho nem cron. Uma rota só, no molde de `ver-depois.tsx`.

**Tech Stack:** TanStack Router, React, shadcn/ui, Supabase, Playwright (`tools/auditoria-mobile`).

**Spec:** `docs/superpowers/specs/2026-12-17-prompts-edicao-design.md`

## Global Constraints

- Textos em português do Brasil, sem travessão.
- Tabela nova com RLS `so_andre` e `revoke all from anon`.
- Migration idempotente, aplicada com `tools/migracao/aplicar-migration.mjs`.
- O texto é salvo e copiado sem `trim` nem alteração.
- Nenhum teste muda o status de cliente real.

---

### Task 1: Banco

**Files:**
- Create: `supabase/migrations/20261217120000_prompts_edicao.sql`

**Interfaces:**
- Produces: `public.prompts_edicao (id, cliente_id, titulo, conteudo, criado_em)`; `/prompts` na ordem salva do menu.

- [x] **Step 1:** Escrever a migration (tabela, RLS, `jsonb_insert` de `/prompts` depois de `/central` em `app_config`).
- [x] **Step 2:** Ensaiar numa transação desfeita, rodando o arquivo duas vezes, e conferir coluna, policy, privilégio do `anon` e ordem do menu.
- [x] **Step 3:** `node tools/migracao/aplicar-migration.mjs supabase/migrations/20261217120000_prompts_edicao.sql`. Esperado: `aplicada e registrada`.

### Task 2: Aba

**Files:**
- Create: `src/routes/_authenticated/prompts.tsx`, `tools/auditoria-mobile/testar-prompts.mjs`
- Modify: `src/lib/data.ts` (chave de cache, `loadPromptsEdicao`, pré-aquecimento), `src/lib/nav.tsx`, `src/lib/menuConfig.ts`

**Interfaces:**
- Consumes: `churnEncerrado` (`src/lib/churn.ts`), `loadClientesLite`, `CACHE_KEYS` (`src/lib/data.ts`), `ClienteSelect`, `useBusca`, `useEstadoF5`.
- Produces: `PromptEdicao { id, cliente_id, titulo, conteudo, cliente_nome, cliente_agencia }` e `loadPromptsEdicao(): Promise<PromptEdicao[]>`.

- [x] **Step 1:** Escrever `testar-prompts.mjs` (regra de churn simulada e CRUD com "[TESTE]") e ver falhar, porque a rota não existe.
- [x] **Step 2:** `loadPromptsEdicao` em `data.ts`, menu e rota.
- [x] **Step 3:** `npx tsc --noEmit -p tsconfig.json` e `npm test` sem falhas.
- [x] **Step 4:** Rodar `testar-prompts.mjs` no servidor local, desktop e `MOBILE=1`, e olhar os prints.
- [x] **Step 5:** Commit.

### Task 3: Publicar e registrar

- [x] **Step 1:** `git push origin main` e rodar `testar-prompts.mjs` no site no ar.
- [x] **Step 2:** Cofre: nota `_knowledge/modulos/prompts-edicao.md`, decisão, `current-state.md`, `historico.md`, `banco-de-dados.md`.
