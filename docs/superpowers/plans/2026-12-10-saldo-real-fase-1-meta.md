# Saldo real, Fase 1 (Meta) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A aba Saldo passa a mostrar o saldo lido da Meta (a cada 10 min) e o WhatsApp avisa saldo baixo (< R$ 200), esgotado e falha de pagamento.

**Architecture:** Tabela `saldo_leituras` (uma linha por conta de `relatorios_contas`) gravada pela edge function `saldo-real` via pg_cron. A `saldo_ads_view` atual é renomeada para `saldo_ads_estimado_view`; uma view nova com o nome antigo lê a leitura fresca (< 2 h) e, sem ela, cai na estimativa por recarga. Alertas reais saem por RPCs novas (`alertas_saldo_real_pendentes/marcar`) e um segundo workflow do n8n; a RPC antiga passa a olhar só contas estimadas.

**Tech Stack:** Postgres/Supabase (migrations, pg_cron, pg_net), Deno edge function, node:test, React/TanStack (saldo.tsx), n8n + Evolution API.

**Spec:** `docs/superpowers/specs/2026-12-10-saldo-real-design.md` (Fases 2 Google e 3 TikTok ganham plano próprio depois).

## Global Constraints
- Meta só leitura (`ads_read`). Só a edge function chama a Graph API; Claude nunca chama a Meta (regra global). Token nunca em resposta, log, repositório ou cofre.
- Leitura vale se `lido_em` tem menos de 2 h; senão volta à estimativa por recarga.
- Limite do "saldo baixo": R$ 200 (convertido pela cotação da moeda da leitura).
- Alertas: baixo diário às 09:00; esgotado e pagamento a cada 15 min, sem repetir no mesmo ciclo.
- Tabela nova leva RLS com política `so_andre` (e-mail `contato@andrelopes.digital`) e `revoke all ... from anon`.
- Valores de `spend_cap`, `amount_spent` e `balance` da Meta vêm em centavos, como texto.
- Teste de WhatsApp só para o contato do André, nunca para grupo de cliente. Entrega visual conferida com `playwright-cli` em desktop e celular antes do commit.
- Migrations aplicadas pelo Supabase CLI (projeto `uajusldnvzgakffofkhl`). Sem travessão em textos.

## File Structure
- Create `supabase/functions/saldo-real/mapear.ts` e `mapear.test.ts`: conversão pura do JSON da Meta em `{tipo, saldo, pagamento}`.
- Create `supabase/functions/saldo-real/index.ts`: lê as contas por BM e grava pela RPC.
- Create `supabase/migrations/20261210100000_saldo_leituras.sql`: tabela, gravação, realtime.
- Create `supabase/migrations/20261210110000_saldo_view_real.sql`: view nova.
- Create `supabase/migrations/20261210120000_saldo_alertas_real.sql`: tabela e RPCs de alerta real, RPC antiga só para estimadas.
- Create `supabase/migrations/20261210130000_saldo_real_rotina.sql`: função e cron.
- Create `supabase/tests/saldo_real.sql`: testes SQL.
- Modify `supabase/config.toml`: `[functions.saldo-real]`.
- Modify `src/routes/_authenticated/saldo.tsx`, `src/components/NotificationBell.tsx`, `src/routes/_authenticated.tsx`: status `pagamento`, selo Real/Estimado.

---

### Task 1: Validar a fórmula do saldo pré-pago (bloqueante)

**Files:** nenhum arquivo do repositório (saída em `%TEMP%`).

**Interfaces:** Produces: decisão "fórmula confirmada" ou "fórmula errada" que libera ou muda as Tasks 2 a 6.

- [ ] **Step 1: Pedir ao André que rode a sonda (Claude não acessa a Meta)**

Pedir: `! node tools/saldo-meta/sondar.mjs > "$TEMP/sonda-meta.json"`. A sonda é só leitura e já foi autorizada por ele em 01/12.

- [ ] **Step 2: Listar 3 contas pré-pagas com `spend_cap` e `amount_spent`**

```bash
node -e 'const d=JSON.parse(require("fs").readFileSync(process.env.TEMP+"/sonda-meta.json","utf8"));
for(const c of d.filter(x=>x.campos&&x.campos.is_prepay_account===true).slice(0,6))
 console.log(c.name,"| cap",c.campos.spend_cap,"| gasto",c.campos.amount_spent,"| saldo calc R$",((c.campos.spend_cap-c.campos.amount_spent)/100).toFixed(2))'
```
Expected: 6 linhas com o saldo calculado.

- [ ] **Step 3: André confere no Gerenciador**

Pedir prints do "saldo disponível" dessas contas. Comparar com a coluna `saldo calc`.

- [ ] **Step 4: Decidir**

Bate (diferença menor que R$ 1): seguir para a Task 2. Não bate: PARAR, registrar no cofre e voltar ao brainstorming (fase 1 muda). Comentar o resultado na issue #6 com `gh issue comment 6`.

---

### Task 2: Conversão pura do JSON da Meta (TDD)

**Files:**
- Create: `supabase/functions/saldo-real/mapear.ts`
- Test: `supabase/functions/saldo-real/mapear.test.ts`

**Interfaces:**
- Produces: `lerConta(c: ContaMeta): Leitura` onde
  `type ContaMeta = { account_status?: number; spend_cap?: string | null; amount_spent?: string | null; is_prepay_account?: boolean }` e
  `type Leitura = { tipo: "prepago" | "cartao" | "orcamento_total"; saldo: number | null; pagamento: "ok" | "pendente" | "graca" | "desativada" }`.

- [ ] **Step 1: Write the failing test**

```ts
// rodar com: node --test supabase/functions/saldo-real/mapear.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { lerConta } from "./mapear.ts";

test("pré-pago: saldo = spend_cap - amount_spent, em reais", () => {
  assert.deepEqual(lerConta({ account_status: 1, spend_cap: "50000", amount_spent: "12345", is_prepay_account: true }),
    { tipo: "prepago", saldo: 376.55, pagamento: "ok" });
});
test("cap com gasto acima do cap não fica negativo", () => {
  assert.equal(lerConta({ spend_cap: "1000", amount_spent: "1500", is_prepay_account: true }).saldo, 0);
});
test("sem cap (0 ou ausente) é cartão e não tem saldo", () => {
  assert.deepEqual(lerConta({ account_status: 1, spend_cap: "0", amount_spent: "999", is_prepay_account: false }),
    { tipo: "cartao", saldo: null, pagamento: "ok" });
  assert.equal(lerConta({ account_status: 1 }).tipo, "cartao");
});
test("cap em conta não pré-paga é orçamento total", () => {
  const l = lerConta({ spend_cap: "20000", amount_spent: "5000", is_prepay_account: false });
  assert.deepEqual([l.tipo, l.saldo], ["orcamento_total", 150]);
});
test("status de pagamento: 3 pendente, 9 graça, 2 desativada, resto ok", () => {
  assert.equal(lerConta({ account_status: 3 }).pagamento, "pendente");
  assert.equal(lerConta({ account_status: 9 }).pagamento, "graca");
  assert.equal(lerConta({ account_status: 2 }).pagamento, "desativada");
  assert.equal(lerConta({ account_status: 1 }).pagamento, "ok");
  assert.equal(lerConta({ account_status: 101 }).pagamento, "ok");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test supabase/functions/saldo-real/mapear.test.ts`
Expected: FAIL (módulo `./mapear.ts` não existe).

- [ ] **Step 3: Write minimal implementation**

```ts
// Converte a conta de anúncio da Meta em leitura de saldo. Valores da Meta vêm em centavos, como texto.
export type ContaMeta = { account_status?: number; spend_cap?: string | null; amount_spent?: string | null; is_prepay_account?: boolean };
export type Leitura = { tipo: "prepago" | "cartao" | "orcamento_total"; saldo: number | null; pagamento: "ok" | "pendente" | "graca" | "desativada" };

// ponytail: só 3, 9 e 2 viram alerta de pagamento; outros status (ex.: 101 fechada) ficam "ok". Ampliar se a Meta mostrar outro caso real.
const PAGAMENTO: Record<number, Leitura["pagamento"]> = { 3: "pendente", 9: "graca", 2: "desativada" };

export function lerConta(c: ContaMeta): Leitura {
  const pagamento = PAGAMENTO[c.account_status ?? 1] ?? "ok";
  const cap = Number(c.spend_cap ?? 0);
  if (!(cap > 0)) return { tipo: "cartao", saldo: null, pagamento };
  const saldo = Math.max(0, Math.round(cap - Number(c.amount_spent ?? 0))) / 100;
  return { tipo: c.is_prepay_account ? "prepago" : "orcamento_total", saldo, pagamento };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test supabase/functions/saldo-real/mapear.test.ts`
Expected: 5 pass.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/saldo-real/mapear.ts supabase/functions/saldo-real/mapear.test.ts
git commit -m "feat(saldo): conversão do JSON da Meta em leitura de saldo"
```

---

### Task 3: Tabela de leituras e gravação

**Files:**
- Create: `supabase/migrations/20261210100000_saldo_leituras.sql`
- Test: `supabase/tests/saldo_real.sql` (bloco 1)

**Interfaces:**
- Produces: tabela `saldo_leituras(conta uuid pk → relatorios_contas.id, tipo, saldo, moeda, pagamento, lido_em, positivo_em, erro)`; `saldo_leitura_gravar(p_conta uuid, p_tipo text, p_saldo numeric, p_moeda text, p_pagamento text) returns void`; `saldo_leitura_erro(p_conta uuid, p_erro text) returns void`. As duas funções só para service role.

- [ ] **Step 1: Write the failing test** em `supabase/tests/saldo_real.sql`

```sql
-- Teste do saldo real. Rodar: supabase db query --linked -f supabase/tests/saldo_real.sql
-- Cada bloco termina com RAISE EXCEPTION: tudo é desfeito e o resultado vem no erro ("RESULTADO 1:true ...").
-- Usa uma conta Meta real ligada a cliente só como suporte (nada fica gravado).

-- BLOCO 1: gravação e positivo_em
DO $t$
DECLARE
    c UUID; res TEXT := ''; p1 TIMESTAMPTZ; p2 TIMESTAMPTZ; l RECORD;
BEGIN
    SELECT id INTO c FROM public.relatorios_contas WHERE plataforma = 'meta' AND ativa AND cliente_id IS NOT NULL LIMIT 1;
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '1:' || (l.saldo = 150 AND l.positivo_em IS NOT NULL) || ' ';
    p1 := l.positivo_em;
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '2:' || (l.saldo = 0 AND l.positivo_em = p1) || ' ';   -- zerou: mantém o último instante positivo
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '3:' || (l.saldo IS NULL AND l.pagamento = 'pendente' AND l.positivo_em = p1) || ' ';
    PERFORM public.saldo_leitura_erro(c, 'token expirou');
    SELECT * INTO l FROM public.saldo_leituras WHERE conta = c;
    res := res || '4:' || (l.erro = 'token expirou') || ' ';
    RAISE EXCEPTION 'RESULTADO % (esperado 1:true 2:true 3:true 4:true)', res;
END $t$;
```

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase db query --linked -f supabase/tests/saldo_real.sql`
Expected: erro `function public.saldo_leitura_gravar ... does not exist`.

- [ ] **Step 3: Write the migration**

```sql
-- Saldo real: última leitura de saldo por conta de anúncio (spec 2026-12-10-saldo-real-design.md). Idempotente.
create table if not exists public.saldo_leituras (
  conta uuid primary key references public.relatorios_contas(id) on delete cascade,
  tipo text not null check (tipo in ('prepago','cartao','orcamento_total')),
  saldo numeric,                                   -- na moeda da conta; nulo no cartão
  moeda text not null default 'BRL',
  pagamento text not null default 'ok' check (pagamento in ('ok','pendente','graca','desativada')),
  lido_em timestamptz not null default now(),
  positivo_em timestamptz,                         -- último instante com saldo > 0 (chave do ciclo do alerta "esgotado")
  erro text
);
alter table public.saldo_leituras enable row level security;
drop policy if exists so_andre on public.saldo_leituras;
create policy so_andre on public.saldo_leituras as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.saldo_leituras from anon;

create or replace function public.saldo_leitura_gravar(p_conta uuid, p_tipo text, p_saldo numeric, p_moeda text, p_pagamento text)
returns void language sql security definer set search_path = public as $$
  insert into public.saldo_leituras (conta, tipo, saldo, moeda, pagamento, lido_em, positivo_em, erro)
  values (p_conta, p_tipo, p_saldo, coalesce(p_moeda, 'BRL'), p_pagamento, now(), case when p_saldo > 0 then now() end, null)
  on conflict (conta) do update set tipo = excluded.tipo, saldo = excluded.saldo, moeda = excluded.moeda,
    pagamento = excluded.pagamento, lido_em = now(), erro = null,
    positivo_em = case when excluded.saldo > 0 then now() else public.saldo_leituras.positivo_em end;
$$;
-- ponytail: erro só marca conta que já tem leitura; conta nunca lida fica sem linha e o erro vai na resposta da função.
create or replace function public.saldo_leitura_erro(p_conta uuid, p_erro text)
returns void language sql security definer set search_path = public as $$
  update public.saldo_leituras set erro = left(p_erro, 300) where conta = p_conta;
$$;
revoke all on function public.saldo_leitura_gravar(uuid, text, numeric, text, text) from public, anon, authenticated;
revoke all on function public.saldo_leitura_erro(uuid, text) from public, anon, authenticated;

-- a aba Saldo atualiza sozinha quando chega leitura nova
alter publication supabase_realtime add table public.saldo_leituras;
```

- [ ] **Step 4: Apply and run test to verify it passes**

Run: `supabase db push --linked` e depois `supabase db query --linked -f supabase/tests/saldo_real.sql`
Expected: erro com `RESULTADO 1:true 2:true 3:true 4:true`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261210100000_saldo_leituras.sql supabase/tests/saldo_real.sql
git commit -m "feat(saldo): tabela saldo_leituras e gravação da leitura"
```

---

### Task 4: View que prefere a leitura real

**Files:**
- Create: `supabase/migrations/20261210110000_saldo_view_real.sql`
- Test: `supabase/tests/saldo_real.sql` (bloco 2, acrescentar ao fim)

**Interfaces:**
- Consumes: `saldo_leituras`, `relatorios_contas(cliente_id, plataforma, ativa)`, view atual (renomeada).
- Produces: `saldo_ads_view` com as mesmas colunas de antes (mesma ordem) mais `origem` (`'real'|'estimado'`), `lido_em`, `pagamento`, `positivo_em`. Status novo `pagamento`; contas reais usam `zerado` (saldo <= 0), `alerta` (< R$ 200) e `ok`. A moeda da leitura é convertida para a da operação.

- [ ] **Step 1: Write the failing test** (acrescentar a `supabase/tests/saldo_real.sql`)

```sql
-- BLOCO 2: view prefere leitura fresca (conta Meta real com saldo_ads ativo em BRL, não pausado)
DO $t$
DECLARE
    s UUID; c UUID; res TEXT := ''; v RECORD;
BEGIN
    SELECT sa.id, rc.id INTO s, c
    FROM public.saldo_ads sa
    JOIN public.saldo_ads_estimado_view e ON e.id = sa.id
    JOIN public.relatorios_contas rc ON rc.cliente_id = sa.cliente_id AND rc.plataforma = 'meta' AND rc.ativa
    WHERE lower(sa.plataformas[1]) = 'meta' AND e.moeda = 'BRL' AND e.status_alerta NOT IN ('pausado','inativo')
    LIMIT 1;
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '1:' || (v.origem = 'estimado') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '2:' || (v.origem = 'real' AND v.saldo_atual_estimado = 150 AND v.status_alerta = 'alerta') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '3:' || (v.status_alerta = 'zerado') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 5000, 'BRL', 'ok');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '4:' || (v.status_alerta = 'ok') || ' ';
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '5:' || (v.status_alerta = 'pagamento') || ' ';
    UPDATE public.saldo_leituras SET lido_em = now() - interval '3 hours' WHERE conta = c;
    SELECT * INTO v FROM public.saldo_ads_view WHERE id = s;
    res := res || '6:' || (v.origem = 'estimado') || ' ';   -- leitura velha: volta à estimativa
    RAISE EXCEPTION 'RESULTADO % (esperado 1..6 true)', res;
END $t$;
```

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase db query --linked -f supabase/tests/saldo_real.sql`
Expected: bloco 1 passa; bloco 2 falha com `relation "public.saldo_ads_estimado_view" does not exist`. (Se a CLI rodar só o primeiro bloco por arquivo, rodar o bloco 2 separado.)

- [ ] **Step 3: Write the migration**

```sql
-- Saldo real: a view antiga vira "estimada" e a view com o nome de sempre passa a preferir a leitura real fresca (< 2 h).
-- Mesmas colunas e ordem de antes; novas no fim. Só funções leem a antiga por nome (late binding), nenhuma view depende dela.
alter view public.saldo_ads_view rename to saldo_ads_estimado_view;

create view public.saldo_ads_view with (security_invoker = true) as
select
  e.id, e.user_id, e.cliente_id, e.cliente_nome, e.cliente_agencia, e.cliente_status_operacional, e.cliente_trafego_ativo,
  e.metodo_pagamento, e.plataformas, e.verba_diaria, e.ativo, e.observacoes, e.created_at, e.updated_at, e.alerta_dispensado_em,
  e.operacao_id, e.operacao_nome, e.operacao_ordem, e.moeda, e.cotacao_brl, e.verba_diaria_calc,
  e.saldo_total_acumulado, e.qtd_recargas, e.data_ultima_recarga, e.valor_ultima_recarga,
  case when r.saldo is not null then r.saldo_op else e.saldo_atual_estimado end as saldo_atual_estimado,
  case when r.saldo is not null then (case when e.verba_diaria_calc > 0 then r.saldo_op / e.verba_diaria_calc end) else e.dias_restantes end as dias_restantes,
  e.alerta_dispensado,
  case when r.saldo is not null then (case when e.verba_diaria_calc > 0 then current_date + floor(r.saldo_op / e.verba_diaria_calc)::int end) else e.data_prevista_fim end as data_prevista_fim,
  case
    when e.status_alerta in ('pausado', 'inativo') then e.status_alerta
    when r.conta is not null and r.pagamento <> 'ok' then 'pagamento'
    when r.saldo is not null then case when r.saldo <= 0 then 'zerado'
                                       when r.saldo_brl < 200 then 'alerta'   -- ponytail: limite fixo de R$ 200 (decisão do André); virar coluna se precisar variar por cliente
                                       else 'ok' end
    else e.status_alerta
  end as status_alerta,
  e.ultimo_ajuste, e.plataforma_pausada, e.plataforma_pausada_desde,
  case when r.conta is not null then 'real' else 'estimado' end as origem,
  r.lido_em, r.pagamento, r.positivo_em
from public.saldo_ads_estimado_view e
left join lateral (
  -- ponytail: casa por cliente + plataforma; cliente com 2 contas Meta em operações diferentes mostra a mesma leitura nas duas
  select sl.*,
         sl.saldo * public.cotacao_brl(sl.moeda) / nullif(e.cotacao_brl, 0) as saldo_op,
         sl.saldo * public.cotacao_brl(sl.moeda) as saldo_brl
  from public.saldo_leituras sl
  join public.relatorios_contas rc on rc.id = sl.conta
  where rc.ativa and rc.cliente_id = e.cliente_id and lower(rc.plataforma) = lower(e.plataformas[1])
    and sl.lido_em > now() - interval '2 hours'
  order by sl.lido_em desc limit 1
) r on true;

revoke all on public.saldo_ads_view from anon;
grant select on public.saldo_ads_view to authenticated, service_role;
```

- [ ] **Step 4: Apply and run test to verify it passes**

Run: `supabase db push --linked` e `supabase db query --linked -f supabase/tests/saldo_real.sql`
Expected: `RESULTADO 1:true 2:true 3:true 4:true 5:true 6:true`. Conferir também que a aba Saldo no dev server ainda carrega (`loadSaldo` lê a mesma view).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261210110000_saldo_view_real.sql supabase/tests/saldo_real.sql
git commit -m "feat(saldo): view prefere a leitura real fresca e cai na estimativa"
```

---

### Task 5: Alertas reais (RPCs) e RPC antiga só para estimadas

**Files:**
- Create: `supabase/migrations/20261210120000_saldo_alertas_real.sql`
- Test: `supabase/tests/saldo_real.sql` (bloco 3)

**Interfaces:**
- Consumes: `saldo_ads_view` com `origem`, `pagamento`, `lido_em`, `positivo_em`.
- Produces: `alertas_saldo_real_pendentes(p_tipos text[]) returns table (saldo_ads_id uuid, tipo text, ciclo text, mensagem text)`; `alertas_saldo_real_marcar(p_saldo_ads_id uuid, p_tipo text, p_ciclo text, p_mensagem text) returns void`. Tipos: `baixo`, `esgotado`, `pagamento`.

- [ ] **Step 1: Write the failing test** (acrescentar ao arquivo)

```sql
-- BLOCO 3: alertas reais (mesma conta de suporte do bloco 2)
DO $t$
DECLARE
    s UUID; c UUID; res TEXT := ''; n INT; m TEXT; ciclo TEXT;
BEGIN
    SELECT sa.id, rc.id INTO s, c
    FROM public.saldo_ads sa
    JOIN public.saldo_ads_estimado_view e ON e.id = sa.id
    JOIN public.relatorios_contas rc ON rc.cliente_id = sa.cliente_id AND rc.plataforma = 'meta' AND rc.ativa
    WHERE lower(sa.plataformas[1]) = 'meta' AND e.moeda = 'BRL' AND e.status_alerta NOT IN ('pausado','inativo') LIMIT 1;
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 150, 'BRL', 'ok');
    SELECT count(*), max(p.mensagem), max(p.ciclo) INTO n, m, ciclo FROM public.alertas_saldo_real_pendentes(ARRAY['baixo']) p WHERE p.saldo_ads_id = s;
    res := res || '1:' || (n = 1 AND m LIKE '%SALDO BAIXO%' AND m LIKE '%150,00%') || ' ';
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['esgotado','pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '2:' || (n = 0) || ' ';                        -- filtro por tipo
    PERFORM public.alertas_saldo_real_marcar(s, 'baixo', ciclo, m);
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['baixo']) p WHERE p.saldo_ads_id = s;
    res := res || '3:' || (n = 0) || ' ';                        -- marcado: não repete no ciclo
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');
    SELECT count(*), max(p.mensagem), max(p.ciclo) INTO n, m, ciclo FROM public.alertas_saldo_real_pendentes(ARRAY['esgotado']) p WHERE p.saldo_ads_id = s;
    res := res || '4:' || (n = 1 AND m LIKE '%ESGOTADO%') || ' ';
    PERFORM public.alertas_saldo_real_marcar(s, 'esgotado', ciclo, m);
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 500, 'BRL', 'ok');   -- recarga: novo positivo_em
    PERFORM public.saldo_leitura_gravar(c, 'prepago', 0, 'BRL', 'ok');     -- zerou de novo
    SELECT count(*) INTO n FROM public.alertas_saldo_real_pendentes(ARRAY['esgotado']) p WHERE p.saldo_ads_id = s;
    res := res || '5:' || (n = 1) || ' ';                        -- ciclo novo: avisa de novo
    PERFORM public.saldo_leitura_gravar(c, 'cartao', NULL, 'BRL', 'pendente');
    SELECT count(*), max(p.mensagem) INTO n, m FROM public.alertas_saldo_real_pendentes(ARRAY['pagamento']) p WHERE p.saldo_ads_id = s;
    res := res || '6:' || (n = 1 AND m LIKE '%FALHA DE PAGAMENTO%') || ' ';
    SELECT count(*) INTO n FROM public.alertas_saldo_pendentes() p WHERE p.saldo_ads_id = s;
    res := res || '7:' || (n = 0) || ' ';                        -- RPC antiga ignora conta com leitura real
    RAISE EXCEPTION 'RESULTADO % (esperado 1..7 true)', res;
END $t$;
```

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase db query --linked -f supabase/tests/saldo_real.sql`
Expected: bloco 3 falha: `function public.alertas_saldo_real_pendentes(text[]) does not exist`.

- [ ] **Step 3: Write the migration**

```sql
-- Saldo real: alertas de saldo baixo, esgotado e falha de pagamento (spec 2026-12-10). Idempotente.
create table if not exists public.alertas_saldo_real_enviados (
  id uuid primary key default gen_random_uuid(),
  saldo_ads_id uuid not null references public.saldo_ads(id) on delete cascade,
  tipo text not null check (tipo in ('baixo','esgotado','pagamento')),
  ciclo text not null,     -- baixo e pagamento: a data; esgotado: o último instante com saldo positivo
  mensagem text,
  enviado_em timestamptz not null default now(),
  unique (saldo_ads_id, tipo, ciclo)
);
alter table public.alertas_saldo_real_enviados enable row level security;
drop policy if exists so_andre on public.alertas_saldo_real_enviados;
create policy so_andre on public.alertas_saldo_real_enviados as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.alertas_saldo_real_enviados from anon;

create or replace function public.alertas_saldo_real_pendentes(p_tipos text[])
returns table (saldo_ads_id uuid, tipo text, ciclo text, mensagem text)
language sql stable as $$
  with c as (
    select v.id, v.cliente_nome, v.operacao_nome, v.plataformas[1] as plataforma, v.moeda,
           v.saldo_atual_estimado as saldo, v.pagamento, v.lido_em, v.positivo_em,
           case v.status_alerta when 'pagamento' then 'pagamento' when 'zerado' then 'esgotado' else 'baixo' end as tipo,
           (now() at time zone 'America/Sao_Paulo')::date::text as hoje
    from public.saldo_ads_view v
    where v.origem = 'real' and v.status_alerta in ('pagamento', 'zerado', 'alerta') and coalesce(v.alerta_dispensado, false) = false
  ), m as (
    select c.*, case c.tipo when 'esgotado' then coalesce(c.positivo_em::text, 'nunca') else c.hoje end as ciclo,
           c.cliente_nome || case when coalesce(c.operacao_nome, '') <> '' then ' (' || c.operacao_nome || ')' else '' end
             || ' · ' || coalesce(c.plataforma, '') as titulo
    from c
  )
  select m.id, m.tipo, m.ciclo,
    case m.tipo
      when 'baixo' then '⚠️ *SALDO BAIXO - ' || m.titulo || '*' || E'\n'
        || 'Saldo real: *' || public.formatar_moeda(m.saldo, m.moeda) || '* (lido há ' || round(extract(epoch from now() - m.lido_em) / 60) || ' min)' || E'\n'
        || 'Aviso quando fica abaixo de R$ 200.'
      when 'esgotado' then '🚨 *SALDO ESGOTADO - ' || m.titulo || '*' || E'\n'
        || 'A verba do *' || coalesce(m.plataforma, 'conta') || '* *acabou* (saldo real zerado).'
      else '💳 *FALHA DE PAGAMENTO - ' || m.titulo || '*' || E'\n'
        || 'A conta do *' || coalesce(m.plataforma, 'anúncios') || '* está com pagamento '
        || case m.pagamento when 'pendente' then 'pendente' when 'graca' then 'em período de graça' else 'desativada' end || '.'
    end
  from m
  where m.tipo = any (p_tipos)
    and not exists (select 1 from public.alertas_saldo_real_enviados e where e.saldo_ads_id = m.id and e.tipo = m.tipo and e.ciclo = m.ciclo)
  order by m.tipo, m.cliente_nome;
$$;

create or replace function public.alertas_saldo_real_marcar(p_saldo_ads_id uuid, p_tipo text, p_ciclo text, p_mensagem text default null)
returns void language sql as $$
  insert into public.alertas_saldo_real_enviados (saldo_ads_id, tipo, ciclo, mensagem)
  values (p_saldo_ads_id, p_tipo, p_ciclo, p_mensagem) on conflict do nothing;
$$;
revoke all on function public.alertas_saldo_real_pendentes(text[]) from public, anon, authenticated;
revoke all on function public.alertas_saldo_real_marcar(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.alertas_saldo_real_pendentes(text[]) to service_role;
grant execute on function public.alertas_saldo_real_marcar(uuid, text, text, text) to service_role;

-- A RPC antiga (estimada) passa a ignorar conta com leitura real: sem aviso duplicado. Edita a definição vigente no lugar (idempotente).
do $$
declare def text := pg_get_functiondef('public.alertas_saldo_pendentes()'::regprocedure);
begin
  if position('v.origem = ''estimado''' in def) = 0 then
    if position('WHERE v.status_alerta IN' in def) = 0 then raise exception 'trecho esperado não encontrado em alertas_saldo_pendentes'; end if;
    execute replace(def, 'WHERE v.status_alerta IN', 'WHERE v.origem = ''estimado'' AND v.status_alerta IN');
  end if;
end $$;
```

- [ ] **Step 4: Apply and run test to verify it passes**

Run: `supabase db push --linked` e `supabase db query --linked -f supabase/tests/saldo_real.sql`
Expected: `RESULTADO 1:true ... 7:true`. Rodar também `supabase/tests/saldo_ajuste.sql` (regressão do ajuste): continua `7:true`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261210120000_saldo_alertas_real.sql supabase/tests/saldo_real.sql
git commit -m "feat(saldo): alertas reais de saldo baixo, esgotado e pagamento"
```

---

### Task 6: Edge function `saldo-real` e cron

**Files:**
- Create: `supabase/functions/saldo-real/index.ts`
- Create: `supabase/migrations/20261210130000_saldo_real_rotina.sql`
- Modify: `supabase/config.toml` (junto de `[functions.relatorios-meta]`)

**Interfaces:**
- Consumes: `lerConta` (Task 2), `saldo_leitura_gravar` e `saldo_leitura_erro` (Task 3), `relatorios_meta_bms(bm, secret)`, `acessoLiberado` de `../_comum/acesso.ts`.
- Produces: `POST /functions/v1/saldo-real` com `{ bm?: string }` e cabeçalho `x-cron-key`; resposta `{ ok, bms: [{ bm, lidas, erros: [{conta, erro}] }] }`.

- [ ] **Step 1: Write the function**

```ts
// supabase/functions/saldo-real/index.ts
// Lê saldo e status de pagamento das contas Meta (só leitura) e grava em saldo_leituras. Chamada pelo pg_cron.
// POST { bm?: string }. Token por BM em secrets (nome em relatorios_meta_bms.secret); nunca sai desta função.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado } from "../_comum/acesso.ts";
import { type ContaMeta, lerConta } from "./mapear.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const API = `https://graph.facebook.com/${Deno.env.get("META_API_VERSION") || "v24.0"}`;
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

type Lido = ContaMeta & { currency?: string; error?: { message?: string } };

/** Até 50 contas por chamada (`?ids=act_1,act_2`). O token vai no cabeçalho e é apagado de qualquer erro. */
async function lerLote(token: string, ids: string[]): Promise<Record<string, Lido>> {
  const q = new URLSearchParams({ ids: ids.map((i) => `act_${i}`).join(","), fields: "account_status,spend_cap,amount_spent,is_prepay_account,currency" });
  const r = await fetch(`${API}/?${q}`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json();
  if (!r.ok) throw new Error(`Meta ${r.status} código ${j?.error?.code ?? "?"}: ${String(j?.error?.message ?? "sem detalhe").split(token).join("***")}`);
  return j;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "acesso negado" });
  const corpo = await req.json().catch(() => ({}));
  let q = sb.from("relatorios_meta_bms").select("bm,secret").eq("ativa", true);
  if (typeof corpo.bm === "string") q = q.eq("bm", corpo.bm);
  const { data: bms, error } = await q;
  if (error) return json(500, { ok: false, erro: error.message });

  const saida: { bm: string; lidas: number; erros: { conta: string; erro: string }[] }[] = [];
  for (const { bm, secret } of bms ?? []) {
    const r = { bm, lidas: 0, erros: [] as { conta: string; erro: string }[] };
    saida.push(r);
    const token = Deno.env.get(secret) ?? "";
    if (!token) { r.erros.push({ conta: "*", erro: `secret ${secret} não cadastrado` }); continue; }
    const { data: contas } = await sb.from("relatorios_contas").select("id,conta_id").eq("plataforma", "meta").eq("ativa", true).eq("grupo", bm).not("cliente_id", "is", null);
    for (let i = 0; i < (contas ?? []).length; i += 50) {
      const lote = contas!.slice(i, i + 50);
      try {
        const lidos = await lerLote(token, lote.map((c) => c.conta_id));
        for (const c of lote) {
          const d = lidos[`act_${c.conta_id}`];
          if (!d || d.error) { const e = d?.error?.message ?? "conta não veio na resposta"; r.erros.push({ conta: c.conta_id, erro: e }); await sb.rpc("saldo_leitura_erro", { p_conta: c.id, p_erro: e }); continue; }
          const l = lerConta(d);
          const { error: eg } = await sb.rpc("saldo_leitura_gravar", { p_conta: c.id, p_tipo: l.tipo, p_saldo: l.saldo, p_moeda: d.currency ?? "BRL", p_pagamento: l.pagamento });
          if (eg) r.erros.push({ conta: c.conta_id, erro: eg.message }); else r.lidas++;
        }
      } catch (e) {
        for (const c of lote) { r.erros.push({ conta: c.conta_id, erro: String((e as Error).message) }); await sb.rpc("saldo_leitura_erro", { p_conta: c.id, p_erro: String((e as Error).message) }); }
      }
    }
  }
  return json(200, { ok: true, bms: saida });
});
```

- [ ] **Step 2: Config e migration do cron**

Em `supabase/config.toml`, logo depois do bloco `[functions.relatorios-meta]`:

```toml
[functions.saldo-real]
verify_jwt = false
```

`supabase/migrations/20261210130000_saldo_real_rotina.sql`:

```sql
-- Saldo real: lê as contas de uma BM a cada 10 min (spec 2026-12-10). Mesmo padrão de relatorios_meta_rotina.
create or replace function public.saldo_real_rotina(p_bm text) returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/saldo-real',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
    timeout_milliseconds := 120000, body := jsonb_build_object('bm', p_bm));
end $$;
revoke all on function public.saldo_real_rotina(text) from public, anon, authenticated;

-- uma BM por minuto diferente, para não juntar as chamadas
select cron.schedule('saldo-real-alt',    '1-59/10 * * * *', $$select public.saldo_real_rotina('Alt Digital')$$);
select cron.schedule('saldo-real-effect', '3-59/10 * * * *', $$select public.saldo_real_rotina('Effect Digital Marketing')$$);
select cron.schedule('saldo-real-andre',  '5-59/10 * * * *', $$select public.saldo_real_rotina('André Lopes - Portfólio')$$);
select cron.schedule('saldo-real-spike',  '7-59/10 * * * *', $$select public.saldo_real_rotina('Spike & Co')$$);
```

- [ ] **Step 3: Deploy e aplicar**

Run: `supabase functions deploy saldo-real --project-ref uajusldnvzgakffofkhl` e `supabase db push --linked`
Expected: função publicada; cron criado.

- [ ] **Step 4: Verify (esperar o primeiro ciclo, sem chamar a Meta à mão)**

Esperar até 10 min e rodar: `supabase db query --linked "select count(*) lidas, count(erro) com_erro, min(lido_em), max(lido_em) from public.saldo_leituras"`
Expected: `lidas` perto de 38 (só contas ligadas a cliente), `com_erro` 0. Se houver erro, ver `select conta, erro from saldo_leituras where erro is not null` e `cron.job_run_details`.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/saldo-real supabase/config.toml supabase/migrations/20261210130000_saldo_real_rotina.sql
git commit -m "feat(saldo): função saldo-real lê a Meta a cada 10 min"
```

---

### Task 7: Aba Saldo, sino e barra global

**Files:**
- Modify: `src/routes/_authenticated/saldo.tsx` (lista de status ~l.110-124, `SaldoRow` ~l.126-160, cores ~l.600-620, badges ~l.945, menu da linha, canal realtime)
- Modify: `src/components/NotificationBell.tsx` (tipo l.29, query l.62, ordem l.136, grupos l.175-260)
- Modify: `src/routes/_authenticated.tsx` (query l.193, ordem l.201, cor l.242)

**Interfaces:**
- Consumes: colunas `origem`, `lido_em`, `pagamento` e status `pagamento` da `saldo_ads_view`.

- [ ] **Step 1: Ler cada trecho antes de editar** (`Read` com offset nas linhas acima) e confirmar os nomes locais (variável da linha do cliente, componente `Badge`).

- [ ] **Step 2: `saldo.tsx`**

Na lista de status (junto de `zerado`) acrescentar `{ id: "pagamento", label: "Pagamento pendente", weight: 4 },`; trocar `const ALERTING = ["alerta", "critico", "zerado"];` por `["alerta", "critico", "zerado", "pagamento"]`. Em `SaldoRow` acrescentar:

```ts
  /** 'real' = lido da plataforma há menos de 2 h; 'estimado' = cálculo por recargas */
  origem?: "real" | "estimado" | null;
  lido_em?: string | null;
  pagamento?: string | null;
```

Nos `switch` de cor (borda e bolinha) acrescentar `case "pagamento": return "border-l-red-600";` e `case "pagamento": return "bg-red-600";`. No `criticos` do resumo incluir `|| i.status_alerta === "pagamento"`. Ao lado dos selos de status (~l.947):

```tsx
{status === "pagamento" && <Badge className="text-[9px] h-4 py-0 bg-red-600">Pagamento pendente</Badge>}
{row.origem === "real" && row.lido_em && (
  <Badge variant="outline" className="text-[9px] h-4 py-0">
    Real · há {Math.max(0, Math.round((Date.now() - new Date(row.lido_em).getTime()) / 60000))} min
  </Badge>
)}
```
(trocar `row` pelo nome real da variável). No menu da linha, esconder "Adicionar recarga" e "Ajustar saldo" quando `row.origem === "real"`. No canal realtime da página acrescentar um `.on("postgres_changes", { event: "*", schema: "public", table: "saldo_leituras" }, recarregar)` igual ao dos outros (reaproveitar o callback já usado para `saldo_ads`).

- [ ] **Step 3: sino e barra global**

`NotificationBell.tsx`: acrescentar `'pagamento'` ao tipo de `status_alerta`, ao `.in("status_alerta", [...])` e a `statusOrder = { pagamento: 0, zerado: 0, critico: 1, alerta: 2 }`; criar o grupo "PAGAMENTO" copiando o bloco de `zerados` (rótulo `PAGAMENTO PENDENTE ({n})`, texto `💳 Pagamento com problema na conta`) filtrando `status_alerta === 'pagamento'`, e fazer o texto do bloco zerado ignorar esse status. `_authenticated.tsx`: acrescentar `"pagamento"` ao `.in(...)`, `pagamento: 0` ao `order`, e `if (status === "pagamento") return "bg-red-600";` junto da cor de `zerado`.

- [ ] **Step 4: Verificar**

Run: `rtk npx tsc --noEmit` (sem erros) e `npm test` (sem regressão).
Conferir com `playwright-cli` (skill) no dev server, desktop e celular: aba Saldo mostra o selo "Real · há N min" nas contas lidas, o card de uma conta de teste com pagamento pendente (Colégio UP One Anúncios, se ainda estiver em status 3) aparece com o selo vermelho, o sino lista o grupo novo e nada quebra no layout. Salvar os prints na pasta de scratchpad.

- [ ] **Step 5: Commit**

```bash
git add src/routes/_authenticated/saldo.tsx src/components/NotificationBell.tsx src/routes/_authenticated.tsx
git commit -m "feat(saldo): selo Real/Estimado, status Pagamento pendente no sino e na barra"
```

---

### Task 8: Workflow do n8n para os alertas reais

**Files:** nenhum no repositório (workflow no n8n; credenciais já existentes).

**Interfaces:**
- Consumes: RPCs `alertas_saldo_real_pendentes(p_tipos)` e `alertas_saldo_real_marcar(...)`.

- [ ] **Step 1: Clonar o workflow atual pelo REST interno do n8n**

Ler o workflow `ZP0YQNLhXLhWwii4` (`[SALDO] Alerta de saldo - WhatsApp`) pela API interna, como em `n8n-e-evolution` do cofre, e criar `[SALDO] Alerta de saldo real` com 2 gatilhos:
- cron `0 9 * * *` (America/Sao_Paulo) chama a RPC com `{"p_tipos":["baixo"]}`;
- cron `*/15 * * * *` chama a RPC com `{"p_tipos":["esgotado","pagamento"]}`.

Os dois seguem o mesmo ramo: POST `rpc/alertas_saldo_real_pendentes` → split por item → Evolution (instância "André Lopes - API", texto = `$json.mensagem`) → sucesso: POST `rpc/alertas_saldo_real_marcar` com `{p_saldo_ads_id: $json.saldo_ads_id, p_tipo: $json.tipo, p_ciclo: $json.ciclo, p_mensagem: $json.mensagem}`; falha: nó "Falhou - não marca" (volta no próximo ciclo). Mesmos cabeçalhos `apikey` e credencial do Supabase (service role) dos nós atuais.

- [ ] **Step 2: Teste com destino só do André**

Antes de ativar, trocar o destino do nó Evolution pelo número do André (nunca o grupo de cliente), executar à mão uma vez com `p_tipos` `["baixo","esgotado","pagamento"]`, conferir a mensagem no celular e que a 2ª execução não repete. Depois devolver o destino ao grupo ALERTA DE SALDO.

- [ ] **Step 3: Ativar pelo Publish**

Ativar só pelo botão Publish do n8n (regra do cofre). Conferir que o workflow antigo continua ativo.

- [ ] **Step 4: Commit**

Sem arquivos. Registrar o id do novo workflow no cofre (Task 9).

---

### Task 9: Fechamento (publicação e registro)

- [ ] **Step 1: Rodar tudo**

```bash
npm test
node --test supabase/functions/saldo-real/mapear.test.ts
supabase db query --linked -f supabase/tests/saldo_real.sql
supabase db query --linked -f supabase/tests/saldo_ajuste.sql
```
Expected: tudo verde (os dois SQL terminam em `RESULTADO ... true`).

- [ ] **Step 2: Publicar o front**

Run: `git push` (push na main publica no Cloudflare). Conferir a aba em `gestao.andrelopes.digital` com `playwright-cli`.

- [ ] **Step 3: Registrar no cofre**

Atualizar `_knowledge/modulos/saldo.md` (nova seção: leitura real, view, alertas, fórmula validada), `_knowledge/tecnico/banco-de-dados.md` (tabelas e views), `_knowledge/tecnico/n8n-e-evolution.md` (novo workflow), a decisão `_decisions/2026-11-26-saldo-real-e-novas-plataformas.md`, `_memory/current-state.md` (uma linha) e o topo de `_memory/historico.md`. Sem chaves ou tokens.

- [ ] **Step 4: Issue**

`gh issue comment 6` com o que foi feito, o que falta (Fase 2 Google, Fase 3 TikTok) e onde parou. Fechar a issue só quando as 3 fases estiverem entregues; para a Fase 1 deixar aberta.
