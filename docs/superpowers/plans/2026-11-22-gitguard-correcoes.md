# Correções dos achados do GitGuard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir os 117 achados do relatório GitGuard (`docs/` fora do escopo do app) sem quebrar nenhuma funcionalidade do sistema.

**Architecture:** Atualização de dependências por `overrides` no `package.json` (uma versão por pacote), remoção de segredos do código versionado, correções pontuais de SAST. Verificação por build, testes e smoke test nas abas.

**Tech Stack:** npm (lockfile `package-lock.json`), Vite 7, TanStack Start, React, Supabase (edge functions Deno), Docker Swarm stacks (`infra/`), GitHub Actions (`.github/workflows/`).

**Spec:** `C:\Users\Andre\Downloads\gitguard-achados-oandrelopesz-gestao-de-operacao-117.md` (relatório GitGuard, scan `cmws778p502eq17cxkz55r858`, commit `daccc27`)

## Global Constraints

- Nada de reescrever o histórico do git (sem `filter-repo`, sem force push).
- Não rotacionar chaves nem tocar em serviços externos: rotação de JWT é decisão do André.
- Não alterar `supabase/migrations` já aplicadas: só remover o literal em migrations novas ou documentar.
- Versões exatas do relatório: `seroval>=1.5.3`, `browserslist>=4.28.7`, `js-yaml>=4.3.2` (4.x) e `>=3.15.2` (3.x), `sharp>=0.35.4`, `undici>=7.29.1` (7.x) / `>=8.9.0` (8.x), `ws>=8.21.0`, `nanoid>=3.3.18` (3.x) e `>=5.1.16` (5.x), `postcss>=8.5.23`, `vite>=7.3.5`, `baseline-browser-mapping>=2.11.0`, `@tanstack/start-server-core>=1.167.30`.
- Não tentar reconstruir segredo redigido.
- Dismissed do relatório: não corrigir (o relatório não traz a lista; confirmar com o André se algum achado for falso positivo conhecido).

---

### Task 1: Linha de base (antes de qualquer mudança)

**Files:**
- Test: nenhum arquivo novo

**Interfaces:**
- Consumes: nada
- Produces: registro em `docs/superpowers/plans/PROGRESSO-2026-11-22-gitguard.md` com resultado de `build`, `test`, `lint` antes da mudança

- [ ] **Step 1: Registrar estado do git**

Run: `git status --short && git rev-parse --short HEAD`
Expected: árvore limpa de arquivos rastreados; HEAD `daccc27`

- [ ] **Step 2: Instalar e rodar build, testes e lint**

Run: `npm ci && npm run build && npm test --if-present && npm run lint --if-present`
Expected: tudo verde. Se algo já falha, anotar no PROGRESSO antes de seguir (não é culpa desta correção).

- [ ] **Step 3: Anotar a linha de base**

Escrever no PROGRESSO a saída resumida de cada comando (sucesso/erro + nome do teste que falha, se houver).

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/plans/PROGRESSO-2026-11-22-gitguard.md
git commit -m "docs(seguranca): linha de base antes das correções do GitGuard

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Atualizar dependências transitivas vulneráveis

**Files:**
- Modify: `package.json` (bloco `overrides`, e `vite` se preciso)
- Modify: `package-lock.json` (regenerado pelo npm)

**Interfaces:**
- Consumes: linha de base da Task 1
- Produces: `package.json` com `overrides` para cada pacote do relatório, uma versão por pacote

- [ ] **Step 1: Ver quem puxa cada pacote**

Run: `npm ls seroval browserslist js-yaml sharp undici ws nanoid postcss vite baseline-browser-mapping @tanstack/start-server-core`
Expected: lista de dependentes. Anotar quais são diretos (no `package.json`) e quais são transitivos.

- [ ] **Step 2: Atualizar diretos**

Se `vite` estiver direto (`^7.3.1`), trocar para `^7.3.5` (ou versão ≥ 7.3.5 que já exista no registry).

- [ ] **Step 3: Adicionar `overrides` para transitivos**

Em `package.json`, bloco `overrides` com os pacotes do Global Constraints na versão mínima segura. Para `js-yaml`, duas linhas com seletor de major (`"js-yaml@3": "3.15.2"`, `"js-yaml@4": "4.3.2"`). Para `nanoid` e `undici`, o mesmo esquema por major.

- [ ] **Step 4: Regenerar lock e conferir**

Run: `npm install && npm ls seroval browserslist js-yaml sharp undici ws nanoid postcss vite`
Expected: versões ≥ as do Global Constraints; sem `invalid`/`ERR`.

- [ ] **Step 5: Build e testes**

Run: `npm run build && npm test --if-present`
Expected: mesma saída da linha de base (Task 1).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json
git commit -m "fix(deps): atualiza pacotes com CVE via overrides (GitGuard)

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Tirar JWTs do repositório

**Files:**
- Modify: `infra/transcritor/stack.yml:63`
- Modify: `infra/swipe-worker/stack.yml:15`
- Modify: `supabase/migrations/20261008000000_agendamentos_projeto_novo.sql:6` (somente se o arquivo ainda não foi aplicado; senão deixar e registrar)
- Modify: `supabase/migrations/20260429023356_fe14fc51-650c-45d4-851d-2de773dd7264.sql:7,17` (idem)
- Verify: `.env` (ignorado pelo `.gitignore`; confirmar `git ls-files .env` vazio)

**Interfaces:**
- Consumes: nada
- Produces: stacks lendo o token de variável/secret do Portainer; nenhum literal JWT em arquivo rastreado de código novo

- [ ] **Step 1: Confirmar o que está versionado**

Run: `git ls-files | grep -E "(^|/)\.env|stack.yml|migrations/"`
Expected: lista; anotar se `.env` está rastreado (ver Task 1 da conversa: `.env` raiz pode estar versionado).

- [ ] **Step 2: Trocar literal por referência**

Nos stacks, substituir o valor por `${NOME_DA_VARIAVEL}` (ou `secrets:` do Swarm, conforme o padrão já usado no stack). Nomes exatos vêm do próprio stack; não inventar.

- [ ] **Step 3: Migrations**

Se já aplicadas no banco (checar `list_migrations`), não editar: registrar no PROGRESSO que o JWT histórico exige rotação pelo André. Se não aplicadas, trocar pelo mesmo tipo de referência.

- [ ] **Step 4: Conferir que nada sobrou**

Run: `git grep -nE "eyJ[A-Za-z0-9_-]{10,}" -- ':!package-lock.json'`
Expected: vazio, ou só o que foi explicitamente deixado e registrado.

- [ ] **Step 5: Commit**

```bash
git add infra/transcritor/stack.yml infra/swipe-worker/stack.yml supabase/migrations
git commit -m "fix(seguranca): remove literais JWT dos stacks e migrations (GitGuard)

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Correções SAST de maior risco

**Files:**
- Modify: `tools/migracao/conexao.mjs:15` (TLS sem verificação)
- Modify: `worker/src/transcritor/uploads.js:30` (CORS)
- Modify: `src/lib/googleDrive.ts:281`, `src/lib/notas.ts:124`, `src/lib/pdfs.ts:137`, `src/routes/_authenticated/admin.tsx:257,356` e demais `node_insecure_random_generator` (trocar `Math.random` por `crypto.getRandomValues` ou `crypto.randomUUID` **só quando for id/token**)
- Test: teste mínimo de cada helper alterado (se houver lib de teste no repo)

**Interfaces:**
- Consumes: Task 2 (lock atualizado)
- Produces: helper de id seguro reutilizável, se mais de 2 lugares precisarem (ponytail: só extrair se houver ≥ 3 usos)

- [ ] **Step 1: Ler cada ponto e classificar**

Para cada linha, abrir o arquivo e decidir: id/token (corrigir) ou aleatório cosmético (manter e registrar como falso positivo). Não corrigir `Math.random` usado só em animação.

- [ ] **Step 2: Corrigir TLS em `tools/migracao/conexao.mjs`**

Trocar `rejectUnauthorized: false` por verificação com CA do Supabase. Se o CA não estiver disponível, usar `NODE_EXTRA_CA_CERTS` no script e documentar no PROGRESSO. Não deixar `false` como padrão.

- [ ] **Step 3: Corrigir CORS em `worker/src/transcritor/uploads.js`**

Restringir `origin` à lista já usada no Transcritor (`ORIGENS`). Teste: requisição de origem fora da lista não recebe `Access-Control-Allow-Origin`.

- [ ] **Step 4: Trocar aleatório de id/token**

Aplicar `crypto.randomUUID()` ou `crypto.getRandomValues()` nos pontos classificados em Step 1.

- [ ] **Step 5: Build e testes**

Run: `npm run build && npm test --if-present`
Expected: verde, igual à linha de base.

- [ ] **Step 6: Commit**

```bash
git add -A tools worker src
git commit -m "fix(seguranca): TLS, CORS e random de id (GitGuard)

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Hardening de infra e workflows

**Files:**
- Modify: `infra/swipe-worker/stack.yml:6` e `infra/transcritor/stack.yml:8,37,56` (`no-new-privileges`, `read_only`/`tmpfs` onde o app não escreve no disco)
- Modify: `.github/workflows/backup-banco.yml`, `.github/workflows/swipe-worker.yml` (pinar `uses:` em SHA completo)
- Modify: `bunfig.toml:1` (`minimumReleaseAge`, só se o Bun estiver em uso)

**Interfaces:**
- Consumes: nada
- Produces: stacks com `security_opt: [no-new-privileges:true]`; workflows com SHA

- [ ] **Step 1: Stacks**

Adicionar `security_opt: ["no-new-privileges:true"]` em cada serviço apontado. Para `writable-filesystem`, só marcar `read_only: true` depois de confirmar pelo log do container que não há escrita fora de `tmpfs`. Se houver escrita, deixar e registrar.

- [ ] **Step 2: Workflows**

Para cada `uses: owner/repo@tag`, resolver o SHA atual do tag e trocar. Commit de referência no comentário ao lado.

- [ ] **Step 3: Validar YAML**

Run: `npx --yes yaml-lint infra/**/stack.yml .github/workflows/*.yml` (ou `docker compose -f <stack> config` se disponível)
Expected: sem erro de sintaxe.

- [ ] **Step 4: Commit**

```bash
git add infra .github bunfig.toml
git commit -m "fix(infra): no-new-privileges e actions pinadas por SHA (GitGuard)

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Verificação integrada (o sistema todo de pé)

**Files:**
- Create: `docs/superpowers/plans/PROGRESSO-2026-11-22-gitguard.md` (atualizar)

**Interfaces:**
- Consumes: Tasks 2 a 5
- Produces: prova de funcionamento por aba e por função edge

- [ ] **Step 1: Build, testes, lint**

Run: `npm run build && npm test --if-present && npm run lint --if-present`
Expected: igual à linha de base (Task 1), sem regressão.

- [ ] **Step 2: Dev server e smoke nas abas**

Run: `npm run dev` (em background). Abrir cada rota de `src/routes/_authenticated/` no navegador (claude-in-chrome) e conferir que carrega sem erro no console. Lista de rotas vem do próprio diretório; não inventar.

- [ ] **Step 3: Edge functions**

Para cada função alterada ou com `regex` (ex.: `radar/validar.ts`, `conteudo/regras.ts`, `gmn/site.ts`), chamar a função com um caso válido via `supabase` MCP (`deploy_edge_function` só se o código mudou; antes checar com André se for deploy em produção).

- [ ] **Step 4: Worker e Transcritor**

Subir local e chamar o health endpoint de cada um. Expected: 200.

- [ ] **Step 5: Relatório**

Atualizar PROGRESSO com: o que mudou, o que ficou pendente (rotação de JWT, dismissed), e o resultado de cada verificação. Sem "deve funcionar": só o que foi observado.

- [ ] **Step 6: Commit**

```bash
git add docs/superpowers/plans/PROGRESSO-2026-11-22-gitguard.md
git commit -m "docs(seguranca): progresso e verificação das correções GitGuard

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>"
```

---

## Self-Review

1. **Cobertura:** dependências (Task 2), JWT (Task 3), SAST crítico (Task 4), infra/workflows (Task 5), verificação do sistema (Task 6). Achados de `livros.tsx`, `clientesService.ts`, `cursoCategorias.ts` (`node_username`) são falso positivo provável: tratados no Step 1 da Task 4 ou registrados como não-corrigidos.
2. **Placeholders:** `${NOME_DA_VARIAVEL}` e nomes exatos dependem do stack lido na hora; não inventar nome.
3. **Tipos/nomes:** versões mínimas idênticas às do Global Constraints.
