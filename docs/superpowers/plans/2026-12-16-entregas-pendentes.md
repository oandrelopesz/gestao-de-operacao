# Entregas pendentes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba `/entregas` onde o André guarda texto, áudio, arquivo e pasta (opcionalmente de um cliente), agenda o envio em escada pelo WhatsApp e usa a mesma aba para passar arquivos entre aparelhos, tudo temporário.

**Architecture:** Duas tabelas novas (`entregas`, `entrega_passos`) e arquivos no R2 (módulo novo `entregas`). O envio não ganha motor novo: cada passo vira uma linha em `atendimento_sugestoes` (estado `agendada`), que o `tick` do Atendimento já envia. Três ações novas na função `atendimento` (agendar, cancelar, reordenar passos) mais uma de faxina chamada por `pg_cron`. Um trigger apaga o passo (e a entrega vazia) quando a sugestão vira `enviada`.

**Tech Stack:** React + TanStack Router, Supabase (Postgres, RLS, pg_cron, edge function Deno), Cloudflare R2 via função `r2`, `@dnd-kit`, `fflate`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-16-entregas-pendentes-design.md` (ler antes de começar).

## Global Constraints

- Falar e escrever texto de tela em português do Brasil, sem travessão nos textos.
- Tabelas novas com RLS e policy `so_andre` (e-mail `contato@andrelopes.digital`), como `radar_*`.
- Validade padrão 2 dias, escolha de 1 a 15 dias (`VALIDADE_MAX = 15` em `src/lib/transcritorTexto.ts`), renovável, sem lixeira.
- Limite de 100 MB por arquivo; acima de 16 MB sai como documento (mesma regra do Atendimento).
- Teste real de envio SÓ para o grupo de teste ou o contato do André, com cliente `[TESTE] ...`, nunca grupo de cliente. Trava `ATENDIMENTO_LIBERADO` e `ENVIO_TESTE_JIDS` continuam valendo.
- Enviado = apagado: passo e arquivo somem logo após o envio; quando o último passo sai, a entrega some.
- Cancelar passo: volta a rascunho e o arquivo é mantido (o cancelar do Atendimento passa a ignorar chaves `entregas/`).
- Entrega com passo `agendada` ou `enviando` nunca é apagada pela faxina.
- Layout mobile: uma coluna, alvos de toque de 40 px, `max-lg:` como no guia mobile. Colar só no desktop.
- Conferir visual com `playwright-cli` (desktop e celular) antes de cada commit de tela.
- Registrar no cofre do Obsidian ao fim (Task 9).

## File Structure

- Create `supabase/migrations/20261216120000_entregas.sql`: tabelas, RLS, trigger.
- Create `supabase/migrations/20261216130000_entregas_limpar_cron.sql`: job de hora em hora.
- Modify `src/lib/r2Chaves.ts`, `src/lib/r2Chaves.test.ts`, `supabase/functions/r2/index.ts`: módulo `entregas`.
- Modify `supabase/functions/atendimento/regras.ts` (+ `regras.test.ts`): `CHAVE_ANEXO` aceita `entregas/`.
- Create `supabase/functions/atendimento/entregas.ts` (+ `entregas.test.ts`): regras puras de horário e validade.
- Modify `supabase/functions/atendimento/index.ts`: ações `entrega_agendar`, `entrega_cancelar`, `entrega_reordenar`, `limpar_entregas`; `liberarAnexos` com parâmetro.
- Create `src/lib/entregasRegras.ts` (+ `entregasRegras.test.ts`): estado derivado, nomes de chave, validade.
- Create `src/lib/entregas.ts`: banco, R2, funções da edge, download, zip.
- Create `src/lib/entregasArrastar.ts`: lê pasta arrastada (`webkitGetAsEntry`).
- Create `src/components/ValidadeEscolha.tsx` (extraído de `ListaTranscricoes.tsx`).
- Create `src/routes/_authenticated/entregas.tsx` e `src/components/entregas/{ListaEntregas,CartaoEntrega,Escada,AdicionarPasso,EnviarEntrega}.tsx`.
- Modify `src/lib/nav.tsx`, `src/lib/menuConfig.ts`: item no menu.
- Create `tools/auditoria-mobile/testar-entregas.mjs`.

---

### Task 1: Banco, módulo R2 e chave de anexo

**Files:**
- Create: `supabase/migrations/20261216120000_entregas.sql`
- Modify: `src/lib/r2Chaves.ts:6-14`, `src/lib/r2Chaves.test.ts:8`, `supabase/functions/r2/index.ts:38`
- Modify: `supabase/functions/atendimento/regras.ts:171` (`CHAVE_ANEXO`), `supabase/functions/atendimento/regras.test.ts`

**Interfaces:**
- Produces: tabelas `entregas(id, titulo, cliente_id, validade_dias, expira_em, criado_em, atualizado_em)` e `entrega_passos(id, entrega_id, ordem, tipo, texto, anexo, sugestao_id, criado_em)`; módulo R2 `"entregas"`; `validarAnexos` aceita chave `entregas/<uuid>/<uuid>-<nome>`.

- [ ] **Step 1: Teste da chave de anexo (falha antes)**

Em `supabase/functions/atendimento/regras.test.ts`, no fim do arquivo (já importa `validarAnexos`? se não, acrescente `validarAnexos` ao import de `./regras.ts`):

```ts
test("validarAnexos: aceita chave de entregas e recusa caminho fora do formato", () => {
  const base = { nome: "a.pdf", mime: "application/pdf", tamanho: 10, documento: true };
  const id = "11111111-1111-1111-1111-111111111111";
  assert.equal(validarAnexos([{ ...base, chave: `entregas/${id}/${id}-a.pdf` }]).ok, true);
  assert.equal(validarAnexos([{ ...base, chave: `entregas/${id}/../x` }]).ok, false);
  assert.equal(validarAnexos([{ ...base, chave: "entregas/solta.pdf" }]).ok, false);
  assert.equal(validarAnexos([{ ...base, chave: "atendimento/ok.pdf" }]).ok, true);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test supabase/functions/atendimento/regras.test.ts`
Expected: FAIL no novo teste (a primeira asserção, `entregas/...` recusado).

- [ ] **Step 3: Ajustar `CHAVE_ANEXO`**

Em `supabase/functions/atendimento/regras.ts` troque a linha da constante:

```ts
const CHAVE_ANEXO = /^(atendimento\/[A-Za-z0-9._-]{1,150}|entregas\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,150})$/;
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test supabase/functions/atendimento/regras.test.ts`
Expected: PASS.

- [ ] **Step 5: Módulo R2 `entregas`**

`src/lib/r2Chaves.ts`: acrescente `entregas: "entregas",` ao fim de `MODULOS_R2` (depois de `atendimento`).
`src/lib/r2Chaves.test.ts` linha 8: acrescente `, entregas: "entregas"` ao objeto esperado.
`supabase/functions/r2/index.ts` linha 38: acrescente `, entregas: "entregas"` ao objeto `MODULOS`.
Run: `node --test src/lib/r2Chaves.test.ts` → PASS.

- [ ] **Step 6: Migration**

Crie `supabase/migrations/20261216120000_entregas.sql`:

```sql
-- Entregas pendentes (16/12/2026). Spec: docs/superpowers/specs/2026-12-16-entregas-pendentes-design.md
-- Idempotente. Só objetos novos; atendimento_sugestoes só ganha um trigger.
create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null default '',
  cliente_id uuid references public.clientes(id) on delete set null,
  validade_dias int not null default 2 check (validade_dias between 1 and 15),
  expira_em timestamptz not null default (now() + interval '2 days'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.entrega_passos (
  id uuid primary key default gen_random_uuid(),
  entrega_id uuid not null references public.entregas(id) on delete cascade,
  ordem int not null,
  tipo text not null check (tipo in ('texto','audio','arquivo')),
  texto text,
  anexo jsonb,
  sugestao_id uuid references public.atendimento_sugestoes(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists entrega_passos_entrega on public.entrega_passos (entrega_id, ordem);
create index if not exists entrega_passos_sugestao on public.entrega_passos (sugestao_id) where sugestao_id is not null;
create index if not exists entregas_expira on public.entregas (expira_em);

alter table public.entregas enable row level security;
alter table public.entrega_passos enable row level security;
do $$
declare t text;
begin
  foreach t in array array['entregas','entrega_passos'] loop
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($f$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$f$, t);
  end loop;
end $$;
revoke all on public.entregas, public.entrega_passos from anon;
grant select, insert, update, delete on public.entregas, public.entrega_passos to authenticated;
grant all on public.entregas, public.entrega_passos to service_role;

-- Enviado = apagado: quando a sugestão vira 'enviada', o passo some; se a entrega ficou sem passos, ela também.
create or replace function public.entrega_passo_enviado() returns trigger language plpgsql security definer set search_path = public as $$
declare ent uuid;
begin
  delete from public.entrega_passos where sugestao_id = new.id returning entrega_id into ent;
  if ent is not null and not exists (select 1 from public.entrega_passos where entrega_id = ent) then
    delete from public.entregas where id = ent;
  end if;
  return new;
end $$;
revoke all on function public.entrega_passo_enviado() from public, anon, authenticated;
drop trigger if exists entrega_passo_enviado on public.atendimento_sugestoes;
create trigger entrega_passo_enviado after update of estado on public.atendimento_sugestoes
  for each row when (new.estado = 'enviada' and old.estado is distinct from 'enviada') execute function public.entrega_passo_enviado();
```

- [ ] **Step 7: Aplicar e testar o trigger**

Run: `npx supabase db push` (aplica a migration). Depois, no editor SQL (chamada `cloud/query` ou MCP `execute_sql`), numa transação que termina em `rollback`:

```sql
begin;
insert into entregas (id, titulo) values ('00000000-0000-0000-0000-0000000000e1', 'T');
insert into atendimento_sugestoes (id, rodada, cliente, agencia, etiqueta, chat_nome, chat_tipo, texto, texto_original, motivo, estado)
  values ('00000000-0000-0000-0000-0000000000a1','t','T','pessoais','pessoal','x','privado','a','a','Mensagem avulsa','agendada');
insert into entrega_passos (entrega_id, ordem, tipo, texto, sugestao_id) values ('00000000-0000-0000-0000-0000000000e1',0,'texto','a','00000000-0000-0000-0000-0000000000a1');
update atendimento_sugestoes set estado='enviada' where id='00000000-0000-0000-0000-0000000000a1';
select (select count(*) from entrega_passos where entrega_id='00000000-0000-0000-0000-0000000000e1') as passos,
       (select count(*) from entregas where id='00000000-0000-0000-0000-0000000000e1') as entregas;
rollback;
```
Expected: `passos = 0`, `entregas = 0`. (Se a tabela `atendimento_sugestoes` tiver outra coluna `not null` sem default, acrescente-a no insert.)

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/20261216120000_entregas.sql src/lib/r2Chaves.ts src/lib/r2Chaves.test.ts supabase/functions/r2/index.ts supabase/functions/atendimento/regras.ts supabase/functions/atendimento/regras.test.ts
git commit -m "feat(entregas): tabelas, trigger de envio e modulo R2 entregas"
```

---

### Task 2: Regras puras (borda e tela)

**Files:**
- Create: `supabase/functions/atendimento/entregas.ts`, `supabase/functions/atendimento/entregas.test.ts`
- Create: `src/lib/entregasRegras.ts`, `src/lib/entregasRegras.test.ts`

**Interfaces:**
- Produces (`entregas.ts`, sem imports):
  - `SEGUNDOS_ENTRE_PASSOS = 3`
  - `horariosDosPassos(quando: Date, n: number): string[]` (ISO, `quando + i*3s`)
  - `reordenarHorarios(passos: { id: string; agendadaPara: string | null }[]): Map<string, string>` (passos já na NOVA ordem; só os com `agendadaPara`; base = menor horário; o i-ésimo agendado recebe `base + i*3s`)
  - `validadeAposAgendar(expiraEm: Date, quando: Date): Date` (se `quando > expiraEm` devolve `quando + 2 dias`, senão `expiraEm`)
- Produces (`entregasRegras.ts`, sem imports):
  - `type AnexoEntrega = { chave: string; nome: string; mime: string; tamanho: number; documento: boolean }`
  - `type PassoDb = { id: string; entrega_id: string; ordem: number; tipo: "texto"|"audio"|"arquivo"; texto: string | null; anexo: AnexoEntrega | null; sugestao_id: string | null; sugestao?: { estado: string; agendada_para: string | null; erro: string | null } | null }`
  - `estadoDoPasso(p): "rascunho"|"agendado"|"enviando"|"falhou"`
  - `estadoDaEntrega(clienteId: string | null, passos: PassoDb[]): "pessoal"|"rascunho"|"agendada"|"com_falha"`
  - `podeCancelar(p): boolean` (só `agendado`), `podeEditar(p): boolean` (`rascunho` ou `falhou`)
  - `diasRestantes(expiraEm: string, agora?: number): number`
  - `nomeChave(nome: string): string`, `caminhoDoPasso(entregaId: string, passoId: string, nome: string): string` (caminho SEM o módulo)
  - `amanhaAs9(agora?: Date): string` (valor para `<input type="datetime-local">`, hora local)

- [ ] **Step 1: Testes da borda**

`supabase/functions/atendimento/entregas.test.ts`:

```ts
// rodar com: node --test supabase/functions/atendimento/entregas.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { horariosDosPassos, reordenarHorarios, validadeAposAgendar } from "./entregas.ts";

test("horariosDosPassos: um passo a cada 3 s a partir de quando", () => {
  const h = horariosDosPassos(new Date("2026-12-17T12:00:00.000Z"), 3);
  assert.deepEqual(h, ["2026-12-17T12:00:00.000Z", "2026-12-17T12:00:03.000Z", "2026-12-17T12:00:06.000Z"]);
});

test("reordenarHorarios: só os agendados, a partir do menor horário, na nova ordem", () => {
  const m = reordenarHorarios([
    { id: "c", agendadaPara: "2026-12-17T12:00:06.000Z" },
    { id: "r", agendadaPara: null },
    { id: "a", agendadaPara: "2026-12-17T12:00:00.000Z" },
  ]);
  assert.equal(m.size, 2);
  assert.equal(m.get("c"), "2026-12-17T12:00:00.000Z");
  assert.equal(m.get("a"), "2026-12-17T12:00:03.000Z");
  assert.equal(m.has("r"), false);
});

test("validadeAposAgendar: estende para quando + 2 dias só se passar da validade", () => {
  const exp = new Date("2026-12-18T10:00:00.000Z");
  assert.equal(validadeAposAgendar(exp, new Date("2026-12-17T09:00:00.000Z")).toISOString(), exp.toISOString());
  assert.equal(validadeAposAgendar(exp, new Date("2026-12-20T09:00:00.000Z")).toISOString(), "2026-12-22T09:00:00.000Z");
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test supabase/functions/atendimento/entregas.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar**

`supabase/functions/atendimento/entregas.ts`:

```ts
// Regras puras das Entregas pendentes (sem imports: roda na função e no node --test).
export const SEGUNDOS_ENTRE_PASSOS = 3;
const MS = SEGUNDOS_ENTRE_PASSOS * 1000;

/** Horário de cada passo: mantém a ordem pelo `agendada_para` que o tick já respeita. */
export function horariosDosPassos(quando: Date, n: number): string[] {
  return Array.from({ length: n }, (_, i) => new Date(quando.getTime() + i * MS).toISOString());
}

/** `passos` já na nova ordem. Só os agendados mudam: a partir do menor horário, 3 s entre eles. */
export function reordenarHorarios(passos: { id: string; agendadaPara: string | null }[]): Map<string, string> {
  const ag = passos.filter((p) => p.agendadaPara);
  const base = Math.min(...ag.map((p) => new Date(p.agendadaPara!).getTime()));
  return new Map(ag.map((p, i) => [p.id, new Date(base + i * MS).toISOString()]));
}

/** Entrega agendada para depois da validade: a validade vira quando + 2 dias, para ela não sumir antes de sair. */
export function validadeAposAgendar(expiraEm: Date, quando: Date): Date {
  return quando.getTime() > expiraEm.getTime() ? new Date(quando.getTime() + 2 * 86400e3) : expiraEm;
}
```

- [ ] **Step 4: Passar**

Run: `node --test supabase/functions/atendimento/entregas.test.ts` → PASS.

- [ ] **Step 5: Testes da tela**

`src/lib/entregasRegras.test.ts`:

```ts
// rodar com: node --test src/lib/entregasRegras.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { amanhaAs9, caminhoDoPasso, diasRestantes, estadoDaEntrega, estadoDoPasso, nomeChave, podeCancelar, podeEditar, type PassoDb } from "./entregasRegras.ts";

const p = (o: Partial<PassoDb> = {}): PassoDb => ({ id: "p", entrega_id: "e", ordem: 0, tipo: "texto", texto: "oi", anexo: null, sugestao_id: null, sugestao: null, ...o });

test("estadoDoPasso: sem sugestão é rascunho; senão segue a sugestão; descartada volta a rascunho", () => {
  assert.equal(estadoDoPasso(p()), "rascunho");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "agendada", agendada_para: null, erro: null } })), "agendado");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "enviando", agendada_para: null, erro: null } })), "enviando");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "falhou", agendada_para: null, erro: "x" } })), "falhou");
  assert.equal(estadoDoPasso(p({ sugestao_id: "s", sugestao: { estado: "descartada", agendada_para: null, erro: null } })), "rascunho");
});

test("estadoDaEntrega: pessoal, rascunho, agendada, com_falha", () => {
  const ag = p({ sugestao_id: "s", sugestao: { estado: "agendada", agendada_para: null, erro: null } });
  const fa = p({ sugestao_id: "s", sugestao: { estado: "falhou", agendada_para: null, erro: "x" } });
  assert.equal(estadoDaEntrega(null, [ag]), "pessoal");
  assert.equal(estadoDaEntrega("c", [p()]), "rascunho");
  assert.equal(estadoDaEntrega("c", [p(), ag]), "agendada");
  assert.equal(estadoDaEntrega("c", [ag, fa]), "com_falha");
});

test("podeCancelar só agendado; podeEditar rascunho ou falhou", () => {
  const ag = p({ sugestao_id: "s", sugestao: { estado: "agendada", agendada_para: null, erro: null } });
  const en = p({ sugestao_id: "s", sugestao: { estado: "enviando", agendada_para: null, erro: null } });
  assert.equal(podeCancelar(ag), true);
  assert.equal(podeCancelar(en), false);
  assert.equal(podeEditar(p()), true);
  assert.equal(podeEditar(ag), false);
});

test("diasRestantes arredonda para cima e nunca é negativo", () => {
  const agora = Date.parse("2026-12-16T12:00:00Z");
  assert.equal(diasRestantes("2026-12-18T11:00:00Z", agora), 2);
  assert.equal(diasRestantes("2026-12-16T13:00:00Z", agora), 1);
  assert.equal(diasRestantes("2026-12-15T13:00:00Z", agora), 0);
});

test("nomeChave tira caminho, acento e símbolo; caminhoDoPasso monta <entrega>/<passo>-<nome>", () => {
  assert.equal(nomeChave("Relatório final (v2).pdf"), "Relatorio_final__v2_.pdf");
  assert.equal(nomeChave("pasta/sub/foto 1.png"), "foto_1.png");
  assert.equal(nomeChave(""), "arquivo");
  assert.equal(caminhoDoPasso("E", "P", "a b.pdf"), "E/P-a_b.pdf");
});

test("amanhaAs9 devolve amanhã 09:00 no formato do datetime-local", () => {
  assert.equal(amanhaAs9(new Date(2026, 11, 16, 22, 30)), "2026-12-17T09:00");
});
```

- [ ] **Step 6: Rodar e ver falhar; implementar**

Run: `node --test src/lib/entregasRegras.test.ts` → FAIL. Depois crie `src/lib/entregasRegras.ts`:

```ts
// Regras puras da aba Entregas pendentes: sem imports, rodam no navegador e no node --test.
export type AnexoEntrega = { chave: string; nome: string; mime: string; tamanho: number; documento: boolean };
export type PassoDb = {
  id: string; entrega_id: string; ordem: number; tipo: "texto" | "audio" | "arquivo"; texto: string | null; anexo: AnexoEntrega | null;
  sugestao_id: string | null; sugestao?: { estado: string; agendada_para: string | null; erro: string | null } | null;
};
export type EstadoPasso = "rascunho" | "agendado" | "enviando" | "falhou";
export type EstadoEntrega = "pessoal" | "rascunho" | "agendada" | "com_falha";

/** Sem sugestão (ou com sugestão descartada) é rascunho. Passo enviado não existe: o trigger apaga. */
export function estadoDoPasso(p: PassoDb): EstadoPasso {
  const e = p.sugestao_id ? p.sugestao?.estado : undefined;
  return e === "agendada" ? "agendado" : e === "enviando" ? "enviando" : e === "falhou" ? "falhou" : "rascunho";
}
export function estadoDaEntrega(clienteId: string | null, passos: PassoDb[]): EstadoEntrega {
  if (!clienteId) return "pessoal";
  const e = passos.map(estadoDoPasso);
  return e.includes("falhou") ? "com_falha" : e.some((x) => x === "agendado" || x === "enviando") ? "agendada" : "rascunho";
}
export const podeCancelar = (p: PassoDb) => estadoDoPasso(p) === "agendado";
export const podeEditar = (p: PassoDb) => ["rascunho", "falhou"].includes(estadoDoPasso(p));
export const diasRestantes = (expiraEm: string, agora = Date.now()) => Math.max(0, Math.ceil((Date.parse(expiraEm) - agora) / 86400e3));

/** Nome seguro para a chave do R2 (sem caminho, sem acento, só A-Z a-z 0-9 . _ -). */
export function nomeChave(nome: string): string {
  const base = nome.split("/").pop() ?? "";
  const limpo = base.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]/g, "_").slice(-100);
  return limpo || "arquivo";
}
/** Caminho dentro do módulo `entregas` (a chave completa é `entregas/<isto>`). */
export const caminhoDoPasso = (entregaId: string, passoId: string, nome: string) => `${entregaId}/${passoId}-${nomeChave(nome)}`;

/** Valor para <input type="datetime-local">: amanhã às 09:00, hora local. */
export function amanhaAs9(agora = new Date()): string {
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 9, 0);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}
```

- [ ] **Step 7: Passar e commit**

Run: `node --test src/lib/entregasRegras.test.ts supabase/functions/atendimento/entregas.test.ts` → PASS.

```bash
git add supabase/functions/atendimento/entregas.ts supabase/functions/atendimento/entregas.test.ts src/lib/entregasRegras.ts src/lib/entregasRegras.test.ts
git commit -m "feat(entregas): regras puras de estado, chave, horarios e validade"
```

---

### Task 3: Ações na função `atendimento` e faxina

**Files:**
- Modify: `supabase/functions/atendimento/index.ts` (import, `liberarAnexos` ~l.279, `cancelar` ~l.186-193, novas funções, `Deno.serve` ~l.432)
- Create: `supabase/migrations/20261216130000_entregas_limpar_cron.sql`

**Interfaces:**
- Consumes: `horariosDosPassos`, `reordenarHorarios`, `validadeAposAgendar` (Task 2); `validarAnexos`, `norm` (já em `regras.ts`); `banco()`, `json()`, `r2()` já existentes no `index.ts`.
- Produces (corpo JSON → resposta):
  - `{ acao: "entrega_agendar", entrega_id, quando: ISO|null }` → `{ ok, agendadas: number, sem_destino: boolean }`
  - `{ acao: "entrega_cancelar", passo_ids: string[] }` → `{ ok, canceladas: number }`
  - `{ acao: "entrega_reordenar", entrega_id, ordem: string[] }` → `{ ok }`
  - `{ acao: "limpar_entregas" }` → `{ ok, apagadas: number }`

- [ ] **Step 1: Import e `liberarAnexos` com parâmetro**

No topo de `index.ts`, depois do import de `./regras.ts`:

```ts
import { horariosDosPassos, reordenarHorarios, validadeAposAgendar } from "./entregas.ts";
```

Troque a assinatura e o começo de `liberarAnexos`:

```ts
async function liberarAnexos(sb: any, anexos: Anexo[], manterPrefixo?: string) {
  try {
    const livres: string[] = [];
    for (const a of new Set(anexos.map((x) => x.chave).filter((k) => !manterPrefixo || !k.startsWith(manterPrefixo)))) {
```
(o resto da função fica igual). No `cancelar`, troque a linha `await liberarAnexos(sb, (av ?? []).flatMap(...))` por:

```ts
  await liberarAnexos(sb, (av ?? []).flatMap((x: any) => x.anexos ?? []), "entregas/"); // passo de entrega cancelado volta a rascunho e precisa do arquivo
```

- [ ] **Step 2: Funções novas**

Antes de `const SISTEMA_MELHORAR`, acrescente:

```ts
// ---- Entregas pendentes: cada passo vira uma sugestão agendada; o tick envia. Spec 2026-12-16-entregas-pendentes-design.md
const estadosLivres = ["falhou", "descartada", "pendente"];

async function entregaAgendar(c: any): Promise<Response> {
  const entregaId = typeof c.entrega_id === "string" ? c.entrega_id : "";
  const quando = c.quando == null ? new Date() : new Date(c.quando);
  if (!entregaId || Number.isNaN(quando.getTime())) return json(400, { ok: false, erro: "Informe a entrega e uma data válida." });
  const sb = banco();
  const { data: e } = await sb.from("entregas").select("id, titulo, cliente_id, expira_em").eq("id", entregaId).maybeSingle();
  if (!e?.cliente_id) return json(400, { ok: false, erro: "Escolha o cliente da entrega." });
  const [k, d, ps] = await Promise.all([
    sb.from("clientes").select("id, nome, agencia").eq("id", e.cliente_id).eq("arquivado", false).maybeSingle(),
    sb.from("relatorios_envio_destinos").select("jid, nome, tipo").eq("cliente_id", e.cliente_id).maybeSingle(),
    sb.from("entrega_passos").select("*, sugestao:atendimento_sugestoes(estado)").eq("entrega_id", entregaId).order("ordem"),
  ]);
  if (!k.data) return json(404, { ok: false, erro: "Cliente não encontrado." });
  if (!d.data) return json(200, { ok: true, agendadas: 0, sem_destino: true });
  const livres = (ps.data ?? []).filter((p: any) => !p.sugestao_id || estadosLivres.includes(p.sugestao?.estado));
  if (!livres.length) return json(400, { ok: false, erro: "Não há passo para agendar." });
  const horas = horariosDosPassos(quando, livres.length);
  const lote = crypto.randomUUID(), agencia = k.data.agencia ?? "pessoais";
  const etiqueta = ["effect", "spike", "alt"].includes(norm(agencia)) ? norm(agencia) : "pessoal";
  const linhas: any[] = [];
  for (let i = 0; i < livres.length; i++) {
    const p = livres[i];
    let texto = "", anexos: Anexo[] = [];
    if (p.tipo === "texto") texto = String(p.texto ?? "").trim().slice(0, 4000);
    else {
      const v = validarAnexos([{ ...p.anexo, ...(p.texto?.trim() ? { legenda: p.texto.trim() } : {}) }]);
      if (!v.ok) return json(400, { ok: false, erro: `Passo ${i + 1}: ${v.erro}` });
      anexos = v.valor;
    }
    if (!texto && !anexos.length) return json(400, { ok: false, erro: `Passo ${i + 1} está vazio.` });
    linhas.push({
      id: crypto.randomUUID(), rodada: `entrega-${entregaId}`, cliente: k.data.nome, cliente_id: k.data.id, agencia, etiqueta,
      chat_nome: d.data.nome, chat_tipo: d.data.tipo === "grupo" ? "grupo" : "privado", jid: d.data.jid, texto, texto_original: texto, anexos,
      motivo: "Mensagem avulsa", estado: "agendada", agendada_para: horas[i], lote,
    });
  }
  const antigas = livres.map((p: any) => p.sugestao_id).filter(Boolean);
  if (antigas.length) await sb.from("atendimento_sugestoes").update({ estado: "descartada", atualizado_em: new Date().toISOString() }).in("id", antigas).in("estado", estadosLivres);
  const { error } = await sb.from("atendimento_sugestoes").insert(linhas);
  if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  await Promise.all(livres.map((p: any, i: number) => sb.from("entrega_passos").update({ sugestao_id: linhas[i].id }).eq("id", p.id)));
  const nova = validadeAposAgendar(new Date(e.expira_em), quando);
  if (nova.toISOString() !== new Date(e.expira_em).toISOString()) await sb.from("entregas").update({ expira_em: nova.toISOString(), atualizado_em: new Date().toISOString() }).eq("id", entregaId);
  return json(200, { ok: true, lote, agendadas: linhas.length, sem_destino: false });
}

async function entregaCancelar(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.passo_ids) ? c.passo_ids.filter((x: unknown) => typeof x === "string").slice(0, 100) : [];
  if (!ids.length) return json(400, { ok: false, erro: "Informe os passos." });
  const sb = banco();
  const { data: ps } = await sb.from("entrega_passos").select("id, sugestao_id").in("id", ids).not("sugestao_id", "is", null);
  const sugIds = (ps ?? []).map((p: any) => p.sugestao_id);
  if (!sugIds.length) return json(200, { ok: true, canceladas: 0 });
  // Só o que ainda está 'agendada' cancela (enviando já saiu). Arquivo fica: o passo volta a rascunho.
  const { data: desc, error } = await sb.from("atendimento_sugestoes").update({ estado: "descartada", atualizado_em: new Date().toISOString() }).in("id", sugIds).eq("estado", "agendada").select("id");
  if (error) return json(500, { ok: false, erro: error.message });
  const idsDesc = (desc ?? []).map((x: any) => x.id);
  if (idsDesc.length) await sb.from("entrega_passos").update({ sugestao_id: null }).in("sugestao_id", idsDesc);
  return json(200, { ok: true, canceladas: idsDesc.length });
}

async function entregaReordenar(c: any): Promise<Response> {
  const entregaId = typeof c.entrega_id === "string" ? c.entrega_id : "";
  const ordem: string[] = Array.isArray(c.ordem) ? c.ordem.filter((x: unknown) => typeof x === "string") : [];
  const sb = banco();
  const { data: ps } = await sb.from("entrega_passos").select("id, sugestao_id, sugestao:atendimento_sugestoes(estado, agendada_para)").eq("entrega_id", entregaId);
  const atuais = new Set((ps ?? []).map((p: any) => p.id));
  if (!entregaId || ordem.length !== atuais.size || !ordem.every((id) => atuais.has(id))) return json(400, { ok: false, erro: "A ordem não bate com os passos da entrega." });
  await Promise.all(ordem.map((id, i) => sb.from("entrega_passos").update({ ordem: i }).eq("id", id)));
  const porId = new Map<string, any>((ps ?? []).map((p: any) => [p.id, p]));
  const horas = reordenarHorarios(ordem.map((id) => { const p = porId.get(id); return { id, agendadaPara: p.sugestao?.estado === "agendada" ? p.sugestao.agendada_para : null }; }));
  await Promise.all([...horas].map(([id, h]) => sb.from("atendimento_sugestoes").update({ agendada_para: h }).eq("id", porId.get(id).sugestao_id).eq("estado", "agendada")));
  return json(200, { ok: true });
}

/** Faxina de hora em hora: apaga entregas vencidas (e os arquivos), menos as que ainda têm passo por sair. */
async function limparEntregas(): Promise<Response> {
  const sb = banco();
  const { data: vencidas } = await sb.from("entregas").select("id").lt("expira_em", new Date().toISOString()).limit(100);
  let apagadas = 0;
  for (const e of vencidas ?? []) {
    const { data: ps } = await sb.from("entrega_passos").select("sugestao_id").eq("entrega_id", e.id).not("sugestao_id", "is", null);
    const sugIds = (ps ?? []).map((p: any) => p.sugestao_id);
    if (sugIds.length) {
      const { count } = await sb.from("atendimento_sugestoes").select("id", { count: "exact", head: true }).in("id", sugIds).in("estado", ["agendada", "enviando"]);
      if (count) continue;
    }
    try {
      const { chaves } = await r2({ acao: "listar", prefixo: `entregas/${e.id}/` });
      if (chaves?.length) await r2({ acao: "apagar", chaves });
    } catch (err) { console.error("limpar entregas:", (err as Error).message); continue; } // sem apagar o arquivo, não apaga a linha: tenta de novo na próxima hora
    await sb.from("entregas").delete().eq("id", e.id);
    apagadas++;
  }
  return json(200, { ok: true, apagadas });
}
```

No `Deno.serve`, depois de `if (acao === "avulsa") ...`:

```ts
  if (acao === "entrega_agendar") return await entregaAgendar(corpo);
  if (acao === "entrega_cancelar") return await entregaCancelar(corpo);
  if (acao === "entrega_reordenar") return await entregaReordenar(corpo);
  if (acao === "limpar_entregas") return await limparEntregas();
```
Atualize o cabeçalho do arquivo (comentário "Aba (login Google): agendar | cancelar | melhorar") acrescentando `entrega_*`, e "Cron: tick | limpar_entregas".

- [ ] **Step 3: Checar tipos e testes**

Run: `deno check supabase/functions/atendimento/index.ts` (se `deno` não existir, `npm test` já cobre as regras puras e o deploy do passo 5 valida a sintaxe).
Run: `npm test` → tudo PASS.

- [ ] **Step 4: Migration do cron**

`supabase/migrations/20261216130000_entregas_limpar_cron.sql` (mesmo padrão de `20261211120000_grupos_atualizar_cron.sql`):

```sql
-- Faxina das entregas vencidas, de hora em hora (a função atendimento apaga arquivos no R2 e a linha).
create or replace function public.entregas_limpar_tick() returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  if exists (select 1 from public.entregas where expira_em < now()) then
    perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/atendimento',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
      timeout_milliseconds := 10000, body := jsonb_build_object('acao', 'limpar_entregas'));
  end if;
end $$;
revoke all on function public.entregas_limpar_tick() from public, anon, authenticated;
select cron.schedule('entregas-limpar', '7 * * * *', $$select public.entregas_limpar_tick()$$);
```

- [ ] **Step 5: Publicar a função, aplicar o cron e testar a faxina**

Run: `npx supabase functions deploy atendimento` e `npx supabase functions deploy r2` e `npx supabase db push`.
Teste da faxina por SQL: insira uma entrega com `expira_em = now() - interval '1 hour'` e um passo texto sem sugestão; chame `select public.entregas_limpar_tick();`; em seguida `select count(*) from entregas where id = '<id>'` deve dar 0 (aguarde 5 s). Repita com um passo ligado a uma sugestão `agendada` (use o insert do Task 1 passo 7, sem rollback, e apague depois): a entrega deve **continuar** existindo. Apague as linhas de teste.

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/atendimento/index.ts supabase/migrations/20261216130000_entregas_limpar_cron.sql
git commit -m "feat(entregas): acoes de agendar, cancelar, reordenar e faxina na funcao atendimento"
```

---

### Task 4: Camada de dados do front

**Files:**
- Create: `src/lib/entregas.ts`, `src/lib/entregasArrastar.ts`

**Interfaces:**
- Consumes: `PassoDb`, `AnexoEntrega`, `caminhoDoPasso` (Task 2); ações da Task 3; `enviarR2`, `apagarR2`, `baixarComReserva` de `@/lib/r2`; `chamarFuncao` de `@/lib/relatoriosApi`.
- Produces (`entregas.ts`):
  - `interface Entrega { id; titulo; cliente_id: string | null; validade_dias: number; expira_em: string; criado_em: string; passos: PassoDb[] }`
  - `listarEntregas(): Promise<Entrega[]>`
  - `criarEntrega(titulo: string, clienteId: string | null): Promise<string>`
  - `atualizarEntrega(id: string, campos: { titulo?: string; cliente_id?: string | null }): Promise<void>`
  - `prolongar(id: string, dias: number): Promise<void>`
  - `apagarEntrega(e: Entrega): Promise<void>`
  - `adicionarTexto(entregaId: string, texto: string, ordem: number): Promise<void>`
  - `adicionarArquivo(entregaId: string, arquivo: File, nome: string, ordem: number, onProgresso?: (f: number) => void): Promise<void>`
  - `salvarTextoPasso(id: string, texto: string): Promise<void>`
  - `apagarPasso(p: PassoDb): Promise<void>`
  - `agendarEntrega(entregaId: string, quando: Date | null): Promise<{ agendadas: number; sem_destino: boolean }>`
  - `cancelarPassos(ids: string[]): Promise<void>`, `reordenarPassos(entregaId: string, ids: string[]): Promise<void>`
  - `baixarPasso(p: PassoDb): Promise<void>`, `baixarTudo(e: Entrega): Promise<void>`, `copiarTexto(t: string): Promise<void>`
- Produces (`entregasArrastar.ts`): `arquivosDoDrop(dt: DataTransfer): Promise<{ file: File; nome: string }[]>` (`nome` com o caminho relativo da pasta).

- [ ] **Step 1: `src/lib/entregas.ts`**

```ts
// Entregas pendentes: banco (RLS so_andre), arquivos no R2 (módulo `entregas`) e ações da função `atendimento`.
import { zipSync } from "fflate";
import { supabase } from "@/integrations/supabase/client";
import { chamarFuncao } from "@/lib/relatoriosApi";
import { apagarR2, baixarComReserva, enviarR2 } from "@/lib/r2";
import { caminhoDoPasso, type PassoDb } from "@/lib/entregasRegras";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };
const agora = () => new Date().toISOString();
const MAX_BYTES = 100 * 1024 * 1024, LIMITE_MIDIA = 16 * 1024 * 1024;
const PREFIXO = "entregas/";
const caminhoDe = (p: PassoDb) => p.anexo!.chave.slice(PREFIXO.length);

export interface Entrega { id: string; titulo: string; cliente_id: string | null; validade_dias: number; expira_em: string; criado_em: string; passos: PassoDb[] }

export async function listarEntregas(): Promise<Entrega[]> {
  const { data, error } = await t("entregas").select("*, passos:entrega_passos(*, sugestao:atendimento_sugestoes(estado, agendada_para, erro))").order("criado_em", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((e: any) => ({ ...e, passos: [...e.passos].sort((a: PassoDb, b: PassoDb) => a.ordem - b.ordem) }));
}
export async function criarEntrega(titulo: string, clienteId: string | null): Promise<string> {
  const { data, error } = await t("entregas").insert({ titulo, cliente_id: clienteId, validade_dias: 2, expira_em: new Date(Date.now() + 2 * 86400e3).toISOString() }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}
export async function atualizarEntrega(id: string, campos: { titulo?: string; cliente_id?: string | null }) { ok(await t("entregas").update({ ...campos, atualizado_em: agora() }).eq("id", id)); }
export async function prolongar(id: string, dias: number) { ok(await t("entregas").update({ validade_dias: dias, expira_em: new Date(Date.now() + dias * 86400e3).toISOString(), atualizado_em: agora() }).eq("id", id)); }
export async function apagarEntrega(e: Entrega) {
  const caminhos = e.passos.filter((p) => p.anexo).map(caminhoDe);
  if (caminhos.length) await apagarR2("entregas", caminhos);
  ok(await t("entregas").delete().eq("id", e.id));
}

export async function adicionarTexto(entregaId: string, texto: string, ordem: number) {
  ok(await t("entrega_passos").insert({ entrega_id: entregaId, ordem, tipo: "texto", texto }));
}
/** Sobe para o R2 e cria o passo. Áudio (audio/*) vira passo `audio`; o resto, `arquivo`. `nome` pode levar o caminho da pasta. */
export async function adicionarArquivo(entregaId: string, arquivo: File, nome: string, ordem: number, onProgresso?: (f: number) => void) {
  if (arquivo.size > MAX_BYTES) throw new Error(`${nome} passa de 100 MB.`);
  const id = crypto.randomUUID(), caminho = caminhoDoPasso(entregaId, id, nome), mime = (arquivo.type || "application/octet-stream").toLowerCase();
  await enviarR2("entregas", caminho, arquivo, mime, onProgresso);
  const anexo = { chave: `${PREFIXO}${caminho}`, nome, mime, tamanho: arquivo.size, documento: arquivo.size > LIMITE_MIDIA };
  const r = await t("entrega_passos").insert({ id, entrega_id: entregaId, ordem, tipo: mime.startsWith("audio/") ? "audio" : "arquivo", anexo });
  if (r.error) { void apagarR2("entregas", [caminho]).catch(() => {}); throw new Error(r.error.message); }
}
export async function salvarTextoPasso(id: string, texto: string) { ok(await t("entrega_passos").update({ texto }).eq("id", id)); }
export async function apagarPasso(p: PassoDb) {
  if (p.anexo) await apagarR2("entregas", [caminhoDe(p)]);
  ok(await t("entrega_passos").delete().eq("id", p.id));
}

export async function agendarEntrega(entregaId: string, quando: Date | null): Promise<{ agendadas: number; sem_destino: boolean }> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "entrega_agendar", entrega_id: entregaId, quando: quando ? quando.toISOString() : null }), "application/json", "Não foi possível agendar.");
  return { agendadas: j.agendadas as number, sem_destino: !!j.sem_destino };
}
export async function cancelarPassos(ids: string[]) { await chamarFuncao("atendimento", JSON.stringify({ acao: "entrega_cancelar", passo_ids: ids }), "application/json", "Não foi possível cancelar."); }
export async function reordenarPassos(entregaId: string, ids: string[]) { await chamarFuncao("atendimento", JSON.stringify({ acao: "entrega_reordenar", entrega_id: entregaId, ordem: ids }), "application/json", "Não foi possível reordenar."); }

function salvarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function baixarPasso(p: PassoDb) {
  if (p.anexo) return salvarBlob(await baixarComReserva("entregas", caminhoDe(p)), p.anexo.nome.split("/").pop() || "arquivo");
  salvarBlob(new Blob([p.texto ?? ""], { type: "text/plain;charset=utf-8" }), "texto.txt");
}
/** .zip com todos os arquivos (nome com a pasta, quando veio de pasta) e os textos como texto-N.txt. */
export async function baixarTudo(e: Entrega) {
  const itens: Record<string, Uint8Array> = {};
  for (const [i, p] of e.passos.entries()) {
    const prefixo = String(i + 1).padStart(2, "0");
    if (p.anexo) itens[`${prefixo}-${p.anexo.nome}`] = new Uint8Array(await (await baixarComReserva("entregas", caminhoDe(p))).arrayBuffer());
    else if (p.texto) itens[`${prefixo}-texto.txt`] = new TextEncoder().encode(p.texto);
  }
  salvarBlob(new Blob([zipSync(itens, { level: 0 })], { type: "application/zip" }), `${(e.titulo || "entrega").replace(/[\\/:*?"<>|]/g, "_")}.zip`);
}
export const copiarTexto = (texto: string) => navigator.clipboard.writeText(texto);
```

- [ ] **Step 2: `src/lib/entregasArrastar.ts`**

```ts
// Lê o que o navegador entrega num arrastar-e-soltar, incluindo pastas (webkitGetAsEntry). `nome` leva o caminho relativo.
async function lerEntrada(e: any, base: string, saida: { file: File; nome: string }[]): Promise<void> {
  if (e.isFile) {
    const file: File = await new Promise((res, rej) => e.file(res, rej));
    saida.push({ file, nome: base + file.name });
  } else if (e.isDirectory) {
    const leitor = e.createReader();
    for (;;) { // readEntries devolve em lotes até vir vazio
      const lote: any[] = await new Promise((res, rej) => leitor.readEntries(res, rej));
      if (!lote.length) break;
      for (const f of lote) await lerEntrada(f, `${base}${e.name}/`, saida);
    }
  }
}
export async function arquivosDoDrop(dt: DataTransfer): Promise<{ file: File; nome: string }[]> {
  const saida: { file: File; nome: string }[] = [];
  const entradas = Array.from(dt.items ?? []).map((i) => (i as any).webkitGetAsEntry?.()).filter(Boolean);
  if (entradas.length) for (const e of entradas) await lerEntrada(e, "", saida);
  else for (const file of Array.from(dt.files)) saida.push({ file, nome: file.name });
  return saida;
}
```

- [ ] **Step 3: Tipos e commit**

Run: `npx tsc --noEmit` → sem erros nos arquivos novos.
```bash
git add src/lib/entregas.ts src/lib/entregasArrastar.ts
git commit -m "feat(entregas): camada de dados, R2, zip e leitura de pasta arrastada"
```

---

### Task 5: Rota, menu, lista e cartão da entrega

**Files:**
- Create: `src/components/ValidadeEscolha.tsx`; Modify: `src/components/transcritor/ListaTranscricoes.tsx:38-62` (remover a função local e importar)
- Create: `src/routes/_authenticated/entregas.tsx`, `src/components/entregas/ListaEntregas.tsx`, `src/components/entregas/CartaoEntrega.tsx`
- Modify: `src/lib/nav.tsx` (depois do item "Central de arquivos", linha ~102), `src/lib/menuConfig.ts:42` (grupo "Meu cérebro": acrescentar `"/entregas"` depois de `"/arquivos"`)

**Interfaces:**
- Consumes: Task 4; `ClienteSelect` (`src/components/ClienteSelect.tsx`, props: ler o arquivo e usar as mesmas que `MensagensLista`/outra tela usa); `useBusca`, `MensagemBusca`.
- Produces: `ValidadeEscolha({ onAplicar: (dias:number)=>Promise<void>; children })` exportado; `<CartaoEntrega entrega clientes aberta onAbrir onMudou />` (o corpo com a escada vem nas Tasks 6 e 7: aqui o cartão tem cabeçalho e um `{children}` onde elas entram).

- [ ] **Step 1: Extrair `ValidadeEscolha`**

Mova a função `ValidadeEscolha` (e os imports que só ela usa: `Popover*`, `Select*`, `Loader2`, `VALIDADE_MAX`) de `ListaTranscricoes.tsx` para `src/components/ValidadeEscolha.tsx` com `export function`. Em `ListaTranscricoes.tsx` troque pelo `import { ValidadeEscolha } from "@/components/ValidadeEscolha";`. Run: `npx tsc --noEmit` → sem erro. Abra `/transcritor` e confira que o botão de validade ainda abre.

- [ ] **Step 2: Rota e menu**

`src/routes/_authenticated/entregas.tsx`:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { PackageCheck } from "lucide-react";
import { ListaEntregas } from "@/components/entregas/ListaEntregas";

// Entregas pendentes: escada de passos (texto, áudio, arquivo) para enviar a um cliente depois, ou transferir entre aparelhos. Tudo temporário.
export const Route = createFileRoute("/_authenticated/entregas")({ component: EntregasPage });

function EntregasPage() {
  return (
    <div className="p-4 md:p-6 space-y-4">
      <h1 className="text-2xl font-bold flex items-center gap-2"><PackageCheck size={24} /> Entregas pendentes</h1>
      <ListaEntregas />
    </div>
  );
}
```

`nav.tsx`: importe `PackageCheck` de `lucide-react` e acrescente depois da "Central de arquivos":
```tsx
      { label: "Entregas pendentes", icon: <PackageCheck size={17} />, to: "/entregas", palavras: ["enviar depois", "agendar envio", "transferir arquivo", "mac", "macbook", "celular", "pdf", "áudio", "whatsapp", "entrega"] },
```

- [ ] **Step 3: `ListaEntregas`**

Carrega `listarEntregas()` (useQuery com chave `["entregas"]`, `refetchInterval: 30_000` para ver o estado dos envios), os clientes ativos (`supabase.from("clientes").select("id, nome, agencia").eq("arquivado", false).order("nome")`), busca tolerante por título e nome do cliente com `useBusca(entregas, busca, (e) => [e.titulo, nomeCliente(e.cliente_id)])` e `<MensagemBusca resultado={...} />` (copie o uso de outra lista, por exemplo `ListaTranscricoes.tsx`). Botão "Nova entrega" cria com `criarEntrega("", null)`, abre o cartão novo e invalida a query. Duas seções: **Para clientes** (`cliente_id` preenchido) e **Pessoais** (sem cliente), cada uma com um texto vazio curto ("Nada pendente."). Estado `aberta: string | null` guarda o cartão aberto (só um por vez). Passe `onMudou = () => qc.invalidateQueries({ queryKey: ["entregas"] })`.

- [ ] **Step 4: `CartaoEntrega` (cabeçalho)**

Cartão com: título (Input, salva no `onBlur` com `atualizarEntrega`; placeholder "Título da entrega"), `ClienteSelect` opcional (valor `cliente_id`, opção "Sem cliente (pessoal)", salva com `atualizarEntrega`), selo de estado (`estadoDaEntrega`: Pessoal, Rascunho, Agendada, Com falha), contador `diasRestantes(e.expira_em)` ("vence em N dias") dentro de `<ValidadeEscolha onAplicar={(d) => prolongar(e.id, d).then(onMudou)}>` com um `Button variant="outline" size="sm"` como trigger, botão apagar (Trash2) com confirmação em duas etapas dentro do cartão (sem `confirm()`), e o contador de passos. Quando `aberta`, renderiza `{children}`. Alvos de toque `h-10` em `max-lg:`. Textos em português sem travessão.

- [ ] **Step 5: Conferir e commit**

Run: `npx tsc --noEmit` e `npm test`. Suba o dev (`npm run dev`), abra `/entregas` com `playwright-cli` no desktop e a 390 px: criar entrega, trocar título e cliente, ver o contador, prolongar para 5 dias, apagar. Sem rolagem lateral no celular.
```bash
git add -A src/components/ValidadeEscolha.tsx src/components/transcritor/ListaTranscricoes.tsx src/routes/_authenticated/entregas.tsx src/components/entregas src/lib/nav.tsx src/lib/menuConfig.ts src/routeTree.gen.ts
git commit -m "feat(entregas): aba com lista, busca, cliente opcional e validade"
```

---

### Task 6: Escada e adição de passos

**Files:**
- Create: `src/components/entregas/Escada.tsx`, `src/components/entregas/AdicionarPasso.tsx`
- Modify: `src/components/entregas/CartaoEntrega.tsx` (renderiza `<AdicionarPasso/>` e `<Escada/>` dentro do `children`/área aberta)

**Interfaces:**
- Consumes: Task 4 (`adicionarTexto`, `adicionarArquivo`, `salvarTextoPasso`, `apagarPasso`, `reordenarPassos`, `baixarPasso`, `baixarTudo`, `copiarTexto`, `arquivosDoDrop`); Task 2 (`estadoDoPasso`, `podeEditar`); `GravadorAudio({ onGravado, onGravando, disabled })`; `useSensoresArrastar(distancia)`.
- Produces: `<Escada entrega onMudou />` e `<AdicionarPasso entrega onMudou />`.

- [ ] **Step 1: `Escada.tsx`**

Copie a ligação do `DndContext`/`SortableContext`/`useSortable` de `src/components/checklist/EditorPassos.tsx` (mesmos imports de `@dnd-kit`, `useSensoresArrastar(6)`, `restrictToParentElement`, `restrictToVerticalAxis`, `GripVertical` como alça, `arrayMove`). Em `onDragEnd`: calcule a nova ordem de ids, atualize o estado local na hora (otimista) e chame `reordenarPassos(entrega.id, ids)` com `toast.error` em caso de falha e `onMudou()` no fim.
Cada linha (`PassoLinha`): alça; ícone do tipo (texto, áudio, arquivo); conteúdo: texto (`Textarea` auto-altura, salva no `onBlur` com `salvarTextoPasso` se `podeEditar`, senão só leitura), áudio (`<audio controls>` com URL assinada: use `baixarComReserva` uma vez ao clicar em "Ouvir" para criar `URL.createObjectURL`, evita expor chave), arquivo (nome, tamanho em MB, campo curto "Legenda" que salva em `texto` no `onBlur`); selo do estado (`estadoDoPasso`: "Agendado", "Enviando", "Falhou: <erro>", rascunho sem selo); botões Copiar (só passo texto), Baixar, Apagar (`apagarPasso` + `onMudou`; desabilitado se `estado` é `agendado` ou `enviando`: cancelar vem antes, Task 7). No rodapé do cartão: "Baixar tudo (.zip)" (`baixarTudo`) quando houver ao menos um arquivo. Em `max-lg:` os botões ficam em uma linha com `h-10 w-10`.

- [ ] **Step 2: `AdicionarPasso.tsx`**

Estado `subindo: { nome: string; fracao: number }[]` e `ocupado`. Funções:
- `proximaOrdem = () => Math.max(-1, ...entrega.passos.map((p) => p.ordem)) + 1`, atualizada a cada passo criado dentro do mesmo lote (use um contador local `let o = proximaOrdem()`).
- `subir(lista: { file: File; nome: string }[])`: sequencial; para cada, `adicionarArquivo(entrega.id, file, nome, o++, (f) => atualizar barra)`; `toast.error` por arquivo que falhar sem parar os outros; no fim `onMudou()`.
- Botões: **Texto** (abre um `Textarea` inline com "Adicionar" que chama `adicionarTexto`), **Gravar áudio** (`<GravadorAudio onGravado={(f) => subir([{ file: f, nome: f.name }])} onGravando={setOcupado} />`), **Arquivo** (`<input type="file" multiple hidden>`), **Pasta** (`<input type="file" webkitdirectory hidden>`; nome = `file.webkitRelativePath || file.name`).
- Arrastar: o contêiner do cartão aberto recebe `onDragOver={(e) => e.preventDefault()}` e `onDrop={async (e) => { e.preventDefault(); subir(await arquivosDoDrop(e.dataTransfer)); }}`; destaque visual com borda tracejada enquanto `dragover`.
- Colar: `useEffect` com `window.addEventListener("paste", ...)` só enquanto o cartão está aberto; ignora se `document.activeElement` é `input`, `textarea` ou `contenteditable`; se `clipboardData.files.length` sobe os arquivos (imagem colada vem como `image.png`: dê o nome `print-<hora>.png`); senão, se há `text/plain` não vazio, cria passo texto. Dica na tela (só desktop, `max-lg:hidden`): "Cole com Ctrl+V ou Cmd+V, ou arraste arquivos e pastas aqui."
- Barras de progresso das subidas listadas abaixo dos botões; botões desabilitados enquanto `ocupado`.

- [ ] **Step 3: Conferir e commit**

Run: `npx tsc --noEmit`. No navegador (dev, logado), conferir: adicionar texto; subir 2 arquivos; arrastar uma pasta com subpasta (ver nomes com caminho); colar um print; gravar áudio de 5 s; reordenar arrastando (no celular, toque longo); editar texto; Copiar; Baixar; "Baixar tudo" (abrir o .zip e conferir 01-, 02-). **Atenção:** o R2 só aceita upload vindo do site publicado; se o upload falhar no `localhost` com erro de CORS, deixe a conferência de upload para a Task 9 e confira aqui só texto, reordenar e apagar.
```bash
git add src/components/entregas
git commit -m "feat(entregas): escada de passos com texto, audio, arquivo, pasta, colar e reordenar"
```

---

### Task 7: Enviar, agendar e cancelar

**Files:**
- Create: `src/components/entregas/EnviarEntrega.tsx`
- Modify: `src/components/entregas/CartaoEntrega.tsx` e `Escada.tsx` (botão Cancelar por passo)

**Interfaces:**
- Consumes: `agendarEntrega`, `cancelarPassos` (Task 4); `estadoDoPasso`, `podeCancelar`, `amanhaAs9` (Task 2).
- Produces: `<EnviarEntrega entrega onMudou />`.

- [ ] **Step 1: `EnviarEntrega.tsx`**

Só aparece se `entrega.cliente_id`. Estado `quando` (string `datetime-local`, começa em `amanhaAs9()`) e `ocupado`.
- Passos enviáveis: `entrega.passos.filter((p) => ["rascunho", "falhou"].includes(estadoDoPasso(p)))`. Se `0`, mostra só o resumo ("N passos agendados") e o botão **Cancelar tudo** (chama `cancelarPassos` com os ids `podeCancelar`).
- Botões: **Enviar agora** (`agendarEntrega(id, null)`) e **Agendar** (`<Input type="datetime-local" min=agora>` + botão; exige data futura de pelo menos 1 minuto, senão `toast.error("Escolha um horário futuro.")`).
- Resultado: `sem_destino` → `toast.warning("Este cliente não tem grupo ou contato ligado. Ligue na aba Atendimento, subaba Clientes.")` com `Link to="/atendimento"`; senão `toast.success(agendadas === 1 ? "Enviando…" : "N passos agendados")`. Sempre `onMudou()`.
- Confirmação antes de "Enviar agora" no próprio botão (primeiro clique muda o rótulo para "Confirmar envio ao cliente", segundo envia; volta ao normal em 4 s). Sem `confirm()`.
- Texto de apoio: "Os passos saem na ordem da escada, com pausa entre eles. O que sai é apagado daqui."

- [ ] **Step 2: Cancelar um passo**

Em `PassoLinha`, quando `podeCancelar(p)`: botão **Cancelar envio** (`cancelarPassos([p.id])`, depois `onMudou()`; o passo volta a rascunho com o arquivo mantido). Quando `estado === "enviando"`: sem botões de ação, só o selo.

- [ ] **Step 3: Conferir e commit**

Run: `npx tsc --noEmit`. No navegador, crie o cliente `[TESTE] Entregas` ligado ao grupo de teste do André (subaba Clientes do Atendimento), confirme que a trava de destinos só libera esse grupo (`ENVIO_TESTE_JIDS`), e teste: 3 passos (texto, áudio, arquivo), **Agendar** para daqui a 2 min, reordenar o agendado, cancelar o do meio, ver voltar a rascunho, **Agendar** de novo, esperar o envio e conferir no WhatsApp a ordem; os passos enviados somem da escada e a entrega some quando o último sai. Faça isso com playwright-cli no desktop e celular.
```bash
git add src/components/entregas
git commit -m "feat(entregas): enviar agora, agendar e cancelar passo ou entrega"
```

---

### Task 8: Publicar

**Files:** nenhum novo.

- [ ] **Step 1: Verificação completa**

Run: `npm test`, `npx tsc --noEmit`, `npm run build`. Expected: tudo verde.

- [ ] **Step 2: Publicar**

Run: `git push` (o push é o deploy do site na Cloudflare). A função `atendimento`/`r2` e as duas migrations já foram aplicadas nas Tasks 1 e 3. Aguarde o deploy e abra `https://gestao.andrelopes.digital/entregas`.

---

### Task 9: Teste de tela no site publicado e registro no cofre

**Files:**
- Create: `tools/auditoria-mobile/testar-entregas.mjs` (copie o login e o boot do Playwright de `tools/auditoria-mobile/repro-prod.mjs`)
- Modify (cofre `C:\Users\Andre\Sistemas\Gestão de Operação\Obsidian Gestão de Operação\Gestão de Operação`): `_memory/current-state.md` (linha curta, até 8.000 caracteres), topo de `_memory/historico.md`, nova `_knowledge/modulos/entregas.md`, `_knowledge/projects.md`, `_knowledge/tecnico/` (nota do R2: módulo `entregas`), `_decisions/2026-12-16-entregas-pendentes-aba-e-escada-de-envio.md` (já existe: marcar como no ar)

- [ ] **Step 1: Script de tela**

`testar-entregas.mjs` roda em desktop (1440x900) e celular (390x844) contra o site publicado e confere: abrir `/entregas` sem erro de console; criar entrega; adicionar texto; subir um arquivo pequeno por `setInputFiles`; colar texto (desktop); reordenar dois passos; `document.documentElement.scrollWidth <= innerWidth` no celular; cliente `[TESTE] Entregas` + **Agendar** para 2 min depois; esperar o envio; confirmar que a entrega some; apagar o que sobrou. Saída: lista de checagens OK/FALHOU e prints em `tools/auditoria-mobile/prints/`.

- [ ] **Step 2: Rodar**

Run: `node tools/auditoria-mobile/testar-entregas.mjs`
Expected: todas as checagens OK. Confira no WhatsApp do grupo de teste a ordem (texto, depois arquivo). Apague o cliente `[TESTE] Entregas` e qualquer entrega de teste.

- [ ] **Step 3: Cofre**

Registre no cofre, seguindo o `CLAUDE.md` dele: nota do módulo `entregas` (como funciona, tabelas, ações da função, faxina, armadilhas: `CHAVE_ANEXO` aceita `entregas/`, cancelar do Atendimento ignora `entregas/`, upload só pelo site publicado), linha em `current-state.md` e `projects.md` (feito), topo de `historico.md`, nota técnica do R2 e da função `atendimento`. Sem chaves, tokens ou segredos. Sem travessão.

- [ ] **Step 4: Commit**

```bash
git add tools/auditoria-mobile/testar-entregas.mjs docs/superpowers/plans/2026-12-16-entregas-pendentes.md
git commit -m "test(entregas): teste de tela no site publicado"
```

---

## Self-Review (feito)

- **Cobertura da spec:** dados e trigger (T1); módulo R2 e chave de anexo (T1); regras puras e testes (T2); agendar, cancelar, reordenar, faxina, extensão de validade, `liberarAnexos` ignorando `entregas/` no cancelar (T3); lista, busca, validade 1 a 15 com `ValidadeEscolha` extraído, cliente opcional (T5); escada, arrastar, colar, pasta, áudio, copiar, baixar, zip (T4/T6); enviar agora, agendar, aviso sem destino, cancelar passo (T7); testes e cofre (T9). Não há tarefa para "iPhone Compartilhar", recorrência ou edição de mídia: fora de escopo da spec.
- **Nomes consistentes:** `estadoDoPasso`, `podeCancelar`, `caminhoDoPasso`, `agendarEntrega`, `cancelarPassos`, `reordenarPassos` e as ações `entrega_agendar/cancelar/reordenar`, `limpar_entregas` aparecem iguais nas tasks.
- **Pontos a verificar na execução (não são lacunas, dependem do código vivo):** colunas `not null` extras de `atendimento_sugestoes` no teste SQL do trigger; props exatas de `ClienteSelect` e de `MensagemBusca`; CORS do R2 no `localhost` (por isso o teste de upload é no site publicado).

---

## Itens Jev (execução)

Cada item executa a Task de mesmo número do plano acima, copiando o código dado. Executores NÃO fazem push, deploy, `supabase db push` nem `functions deploy`: o orquestrador aplica isso entre as ondas.

- [r] E1 | files: supabase/migrations/20261216120000_entregas.sql,src/lib/r2Chaves.ts,src/lib/r2Chaves.test.ts,supabase/functions/r2/index.ts,supabase/functions/atendimento/regras.ts,supabase/functions/atendimento/regras.test.ts | check: node --test supabase/functions/atendimento/regras.test.ts src/lib/r2Chaves.test.ts | exec: sonnet | Task 1 do plano, passos 1 a 6 (so arquivos, sem aplicar a migration): teste e CHAVE_ANEXO aceitando entregas/, modulo R2 entregas, migration entregas e entrega_passos com RLS so_andre e trigger entrega_passo_enviado
- [r] E2 | files: supabase/functions/atendimento/entregas.ts,supabase/functions/atendimento/entregas.test.ts,src/lib/entregasRegras.ts,src/lib/entregasRegras.test.ts | check: node --test supabase/functions/atendimento/entregas.test.ts src/lib/entregasRegras.test.ts | exec: haiku | Task 2 do plano: criar os 4 arquivos exatamente com o codigo e os testes do plano (regras puras de horarios, validade, estado do passo, chave e amanha as 9h)
- [r] E3 | files: supabase/functions/atendimento/index.ts,supabase/migrations/20261216130000_entregas_limpar_cron.sql | after: E1,E2 | check: npm test | exec: sonnet | Task 3 do plano, passos 1 a 4: acoes entrega_agendar, entrega_cancelar, entrega_reordenar e limpar_entregas na funcao atendimento, liberarAnexos com manterPrefixo no cancelar, migration do cron de faxina
- [r] E4 | files: src/lib/entregas.ts,src/lib/entregasArrastar.ts | after: E2 | check: npx tsc --noEmit | exec: haiku | Task 4 do plano: criar src/lib/entregas.ts e src/lib/entregasArrastar.ts com o codigo do plano; se tsc acusar assinatura divergente de enviarR2, apagarR2, baixarComReserva ou chamarFuncao, ajuste a chamada ao codigo real e reporte
- [ ] E5 | files: src/components/ValidadeEscolha.tsx,src/components/transcritor/ListaTranscricoes.tsx,src/routes/_authenticated/entregas.tsx,src/components/entregas/ListaEntregas.tsx,src/components/entregas/CartaoEntrega.tsx,src/lib/nav.tsx,src/lib/menuConfig.ts,src/routeTree.gen.ts | after: E4 | check: npx tsc --noEmit | exec: sonnet | Task 5 do plano: rota /entregas, item no menu, ValidadeEscolha extraida, lista com busca tolerante, secoes Para clientes e Pessoais, cartao com titulo, cliente opcional, validade prolongavel e apagar
- [ ] E6 | files: src/components/entregas/Escada.tsx,src/components/entregas/AdicionarPasso.tsx,src/components/entregas/CartaoEntrega.tsx | after: E5 | check: npx tsc --noEmit | exec: sonnet | Task 6 do plano: escada com arrastar para reordenar, adicionar texto, audio gravado, arquivo, pasta, arrastar e colar, copiar, baixar, baixar tudo em zip
- [ ] E7 | files: src/components/entregas/EnviarEntrega.tsx,src/components/entregas/CartaoEntrega.tsx,src/components/entregas/Escada.tsx | after: E6 | check: npx tsc --noEmit | exec: sonnet | Task 7 do plano, passos 1 e 2: botoes Enviar agora e Agendar com confirmacao, aviso de cliente sem destino, Cancelar tudo e cancelar passo
- [ ] E8 | files: tools/auditoria-mobile/testar-entregas.mjs | after: E7 | check: node --check tools/auditoria-mobile/testar-entregas.mjs | exec: sonnet | Task 9 do plano, passo 1: escrever o script de teste de tela (nao rodar; o orquestrador roda no site publicado depois do push)
