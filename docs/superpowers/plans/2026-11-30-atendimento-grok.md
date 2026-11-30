# Atendimento (Grok Bot no sistema) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Grok Bot entrega sugestões de mensagem e alertas por POST; o André aprova, edita, melhora com IA, agenda e dispara pela Evolution na aba nova `/atendimento`.

**Architecture:** Uma edge function `atendimento` com três portas (Grok com `x-atendimento-key`, aba com login Google, cron com `x-cron-key`). Regras puras em `regras.ts` testadas com `node --test`. Envio por fila (`agendada` → cron a cada minuto → um runner com lease e pausa aleatória de 20 a 60 s entre mensagens). Aba lê e edita direto no banco (RLS `so_andre`) e chama a função só para agendar, cancelar e melhorar.

**Tech Stack:** Supabase (Postgres, pg_cron, pg_net, Deno edge functions), Evolution API, Anthropic SDK (`claude-sonnet-5-5`), TanStack Router + React + shadcn, `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-30-atendimento-grok-design.md`

## Global Constraints

- Falar e escrever textos de interface em português do Brasil. Sem travessão nos textos.
- Tabelas novas com RLS `so_andre` (e-mail `contato@andrelopes.digital`), `revoke all ... from anon`. Tabela nova sem `so_andre` fica inacessível.
- Envio pela instância Business (`EVOLUTION_INSTANCE`/`EVOLUTION_INSTANCE_KEY`). Avisos pela instância API (`RESUMO_INSTANCE`/`RESUMO_INSTANCE_KEY`), nunca pela Business.
- **Nunca enviar para grupo ou contato de cliente nos testes.** Sem o secret `ATENDIMENTO_LIBERADO=sim`, só vai para `ENVIO_TESTE_JIDS`. Este plano nunca cadastra `ATENDIMENTO_LIBERADO`; quem libera é o André, depois.
- Pausa entre mensagens: 20 000 a 60 000 ms, sorteada, valendo entre execuções do cron.
- Segredos só em `%USERPROFILE%\.gestao\` e nos secrets do Supabase. Nunca no repositório nem no cofre.
- Nunca acessar a Meta. Nunca usar `vitest` (não está instalado): testes em `node:test`.
- Supabase do app: projeto `uajusldnvzgakffofkhl`. Site: `https://gestao.andrelopes.digital` (push em `main` faz o deploy).
- Visual conferido com `playwright-cli` no desktop e no celular antes do commit da aba.
- Registrar tudo no cofre do Obsidian ao fim de cada entrega.

## Ajustes ao spec descobertos ao planejar

- `atendimento_sugestoes` ganha `agencia text not null` (id da agência, ex.: `effect`), gravada pela função: agência do cliente casado pelo nome em `clientes`, senão a da etiqueta (`effect`→`effect`, `pessoal`→`pessoais`, `spike`, `alt`). Evita o front casar nomes.
- Índice único de pendente é por (`lower(cliente)`, `lower(chat_nome)`), não só por cliente: um cliente pode ter grupo e privado na mesma rodada.
- Tabela `atendimento_fila` (1 linha): `ate` (lease do runner) e `proximo_em` (quando a próxima mensagem pode sair). É o que faz a pausa aleatória valer entre execuções do cron sem duas execuções se atropelarem.
- `enviando` com lease vencido NÃO volta para a fila: vira `falhou` com "interrompida: confira no WhatsApp antes de reenviar" (reenviar sem checar pode duplicar).
- O resumo do lote só sai quando o lote tem mais de uma mensagem. Falha de envio individual aparece em vermelho no cartão.

## File Structure

| Arquivo | Papel |
|---|---|
| `supabase/migrations/20261130120000_atendimento.sql` | tabelas, índices, RLS, cron `atendimento-tick` |
| `supabase/functions/atendimento/regras.ts` | regras puras (validar, jid, menções, duplicado, textos, pausa) |
| `supabase/functions/atendimento/regras.test.ts` | testes `node:test` das regras |
| `supabase/functions/_comum/evolution.ts` | `evo()` por instância, compartilhado |
| `supabase/functions/relatorios-envio/index.ts` | passa a usar `_comum/evolution.ts` (mudança mínima) |
| `supabase/functions/atendimento/index.ts` | as três portas, envio, aviso, IA, fila |
| `supabase/config.toml` | `[functions.atendimento] verify_jwt = false` |
| `src/lib/atendimentoApi.ts` | acesso ao banco e à função pela aba |
| `src/components/atendimento/CartaoSugestao.tsx` | cartão de sugestão |
| `src/components/atendimento/AlertasLista.tsx` | lista de alertas |
| `src/routes/_authenticated/atendimento.tsx` | a aba (duas subabas, filtros, massa) |
| `src/lib/nav.tsx`, `src/routes/_authenticated.tsx` | item de menu e contador |
| `package.json` | `test` passa a incluir `supabase/functions/*/*.test.ts` |

---

### Task 1: Migration

**Files:**
- Create: `supabase/migrations/20261130120000_atendimento.sql`

**Interfaces:**
- Produces: tabelas `atendimento_sugestoes`, `atendimento_alertas`, `atendimento_contatos`, `atendimento_fila`; função `atendimento_tick()`; cron `atendimento-tick` (a cada minuto). Colunas exatamente como abaixo (as próximas tasks dependem dos nomes).

- [ ] **Step 1: Escrever a migration**

```sql
-- Atendimento: sugestões e alertas do Grok Bot no sistema (30/11/2026).
create table if not exists public.atendimento_sugestoes (
  id uuid primary key default gen_random_uuid(),
  rodada text not null,
  cliente text not null,
  cliente_id uuid references public.clientes(id) on delete set null,
  agencia text not null,
  etiqueta text not null check (etiqueta in ('effect','pessoal','spike','alt')),
  chat_nome text not null,
  chat_tipo text not null check (chat_tipo in ('grupo','privado')),
  telefone text,
  jid text,
  texto text not null,
  texto_original text not null,
  texto_antes_ia text,
  motivo text not null default '',
  estado text not null default 'pendente' check (estado in ('pendente','agendada','enviando','enviada','descartada','falhou','substituida')),
  erro text,
  aviso_mencao text,
  agendada_para timestamptz,
  lote uuid,
  enviando_ate timestamptz,
  enviada_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists atendimento_sugestoes_pendente
  on public.atendimento_sugestoes (lower(cliente), lower(chat_nome)) where estado = 'pendente';
create index if not exists atendimento_sugestoes_fila on public.atendimento_sugestoes (estado, agendada_para);
create index if not exists atendimento_sugestoes_dup on public.atendimento_sugestoes (jid, enviada_em desc) where estado = 'enviada';

create table if not exists public.atendimento_alertas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('sem_resposta','privado','pedido_spike','pedido_alt')),
  cliente text not null,
  etiqueta text not null check (etiqueta in ('effect','pessoal','spike','alt')),
  chat_nome text not null,
  chat_tipo text not null check (chat_tipo in ('grupo','privado')),
  telefone text,
  jid text,
  ultima_msg_em timestamptz,
  trecho text not null default '',
  estado text not null default 'aberto' check (estado in ('aberto','resolvido')),
  resolvido_por text,
  resolvido_em timestamptz,
  criado_em timestamptz not null default now()
);
create unique index if not exists atendimento_alertas_aberto
  on public.atendimento_alertas (tipo, lower(chat_nome)) where estado = 'aberto';

create table if not exists public.atendimento_contatos (
  chat_nome text primary key,           -- minúsculo, espaços normalizados
  jid text not null,
  atualizado_em timestamptz not null default now()
);

-- Uma linha só. ate = lease de quem está enviando; proximo_em = quando a próxima mensagem pode sair.
create table if not exists public.atendimento_fila (
  id int primary key default 1 check (id = 1),
  ate timestamptz not null default 'epoch',
  proximo_em timestamptz not null default 'epoch'
);
insert into public.atendimento_fila (id) values (1) on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['atendimento_sugestoes','atendimento_alertas','atendimento_contatos','atendimento_fila'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($p$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$p$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- A cada minuto, se há mensagem agendada vencida (ou em envio), acorda a função. Sem nada na fila, não chama.
create or replace function public.atendimento_tick() returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  if exists (select 1 from public.atendimento_sugestoes where (estado = 'agendada' and agendada_para <= now()) or estado = 'enviando') then
    perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/atendimento',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
      timeout_milliseconds := 10000, body := jsonb_build_object('acao', 'tick'));
  end if;
end $$;
revoke all on function public.atendimento_tick() from public, anon, authenticated;
select cron.schedule('atendimento-tick', '* * * * *', $$select public.atendimento_tick()$$);

-- Limpeza: sugestões e alertas fechados há mais de 30 dias saem.
create or replace function public.atendimento_limpar() returns void language sql security definer set search_path = public as $$
  delete from public.atendimento_sugestoes where estado in ('enviada','descartada','substituida','falhou') and atualizado_em < now() - interval '30 days';
  delete from public.atendimento_alertas where estado = 'resolvido' and resolvido_em < now() - interval '30 days';
$$;
revoke all on function public.atendimento_limpar() from public, anon, authenticated;
select cron.schedule('atendimento-limpar', '40 3 * * *', $$select public.atendimento_limpar()$$);
```

- [ ] **Step 2: Aplicar no banco** (via MCP `apply_migration` no projeto `uajusldnvzgakffofkhl`, nome `atendimento`)

- [ ] **Step 3: Conferir**

Rodar no banco: `select table_name from information_schema.tables where table_name like 'atendimento_%' order by 1;` → 4 tabelas.
`select jobname, schedule from cron.job where jobname like 'atendimento-%';` → `atendimento-tick` e `atendimento-limpar`.
`select count(*) from pg_policies where tablename like 'atendimento_%' and policyname='so_andre';` → 4.
`select * from atendimento_fila;` → 1 linha.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261130120000_atendimento.sql
git commit -m "feat(atendimento): tabelas, fila e cron

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Regras puras com testes

**Files:**
- Create: `supabase/functions/atendimento/regras.ts`
- Create: `supabase/functions/atendimento/regras.test.ts`
- Modify: `package.json` (script `test`)

**Interfaces:**
- Produces (todas exportadas de `regras.ts`):
  - `type Etiqueta = "effect"|"pessoal"|"spike"|"alt"`; `type TipoAlerta = "sem_resposta"|"privado"|"pedido_spike"|"pedido_alt"`
  - `norm(s: string): string`
  - `jidDeTelefone(t: unknown): string | null`
  - `agenciaDaEtiqueta: Record<Etiqueta, string>`
  - `casarCliente<T extends {nome: string}>(nome: string, clientes: T[]): T | null`
  - `validarSugestoes(c: any): Validado<{ rodada: "effect"|"pessoais"; itens: ItemSugestao[] }>`
  - `validarAlerta(c: any): Validado<ItemAlerta>`; `validarResolvido(c: any): Validado<{ chat: string; tipo: TipoAlerta | null; por: string; em: string | null }>`
  - `casarMencoes(texto: string, parts: {jid: string; nome: string}[]): { texto: string; mentioned: string[]; sem: string[] }` (`mentioned` são jids)
  - `duplicado(enviadas: {jid: string; texto: string; enviada_em: string}[], jid: string, texto: string, agoraMs: number): boolean`
  - `LINK`, `avisoRodada(rodada, n)`, `avisoAlerta(a, agoraMs)`, `resumoLote(ok, falhou)`
  - `pausaAleatoria(rand?: () => number): number` (20000..60000), `esperaAte(proximoEm: string | null, agoraMs: number): number`

- [ ] **Step 1: Escrever os testes**

```ts
// rodar com: node --test supabase/functions/atendimento/regras.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  norm, jidDeTelefone, casarCliente, validarSugestoes, validarAlerta, validarResolvido, casarMencoes,
  duplicado, avisoRodada, avisoAlerta, resumoLote, pausaAleatoria, esperaAte, LINK,
} from "./regras.ts";

test("norm: minúsculo, espaços colapsados e pontas limpas", () => {
  assert.equal(norm("  Effect   | Dra. ANA "), "effect | dra. ana");
});

test("jidDeTelefone: com e sem 55, com máscara, inválido", () => {
  assert.equal(jidDeTelefone("(61) 99117-2965"), "5561991172965@s.whatsapp.net");
  assert.equal(jidDeTelefone("+55 61 99117-2965"), "5561991172965@s.whatsapp.net");
  assert.equal(jidDeTelefone("556133334444"), "556133334444@s.whatsapp.net");
  assert.equal(jidDeTelefone("123"), null);
  assert.equal(jidDeTelefone(undefined), null);
});

test("casarCliente: nome igual sem diferença de caixa; senão null", () => {
  const cl = [{ nome: "Neuza Silva", id: 1 }, { nome: "VDS", id: 2 }];
  assert.equal(casarCliente(" vds ", cl)?.id, 2);
  assert.equal(casarCliente("Neuza", cl), null);
});

const item = { cliente: "Neuza", etiqueta: "effect", chat: "Neuza | Effect", tipo: "grupo", texto: "Oi!", motivo: "semana" };

test("validarSugestoes: aceita corpo bom e normaliza", () => {
  const r = validarSugestoes({ rodada: "effect", itens: [{ ...item, telefone: " " }] });
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.valor.itens[0].telefone, null); assert.equal(r.valor.itens.length, 1); }
});

test("validarSugestoes: erros apontam o campo", () => {
  const e = (c: unknown) => { const r = validarSugestoes(c); return r.ok ? "" : r.erro; };
  assert.match(e({ rodada: "x", itens: [item] }), /rodada/);
  assert.match(e({ rodada: "effect", itens: [] }), /itens/);
  assert.match(e({ rodada: "effect", itens: [{ ...item, etiqueta: "zzz" }] }), /itens\[0\]\.etiqueta/);
  assert.match(e({ rodada: "effect", itens: [item, { ...item, texto: " " }] }), /itens\[1\]\.texto/);
  assert.match(e({ rodada: "effect", itens: [{ ...item, tipo: "canal" }] }), /itens\[0\]\.tipo/);
});

test("validarAlerta e validarResolvido", () => {
  const a = validarAlerta({ tipo: "sem_resposta", cliente: "Neuza", etiqueta: "effect", chat: "G", tipo_chat: "grupo", ultima_msg_em: "2026-12-01T14:10:00-03:00", trecho: "oi" });
  assert.ok(a.ok);
  assert.ok(!validarAlerta({ tipo: "x", cliente: "N", etiqueta: "effect", chat: "G", tipo_chat: "grupo" }).ok);
  assert.ok(!validarAlerta({ tipo: "privado", cliente: "N", etiqueta: "effect", chat: "G", tipo_chat: "grupo", ultima_msg_em: "ontem" }).ok);
  const r = validarResolvido({ chat: "G", por: "Marcos" });
  assert.ok(r.ok && r.valor.tipo === null);
  assert.ok(!validarResolvido({ por: "Marcos" }).ok);
});

test("casarMencoes: casa, troca por @número e lista o que não casou", () => {
  const parts = [{ jid: "5561999990001@s.whatsapp.net", nome: "Marcos" }, { jid: "5561999990002@s.whatsapp.net", nome: "Ana Paula" }];
  const r = casarMencoes("Oi @marcos e @Ana Paula, falei com @Fulano", parts);
  assert.deepEqual(r.mentioned, ["5561999990001@s.whatsapp.net", "5561999990002@s.whatsapp.net"]);
  assert.equal(r.texto, "Oi @5561999990001 e @5561999990002, falei com @Fulano");
  assert.deepEqual(r.sem, ["@Fulano"]);
  assert.deepEqual(casarMencoes("sem menção", parts), { texto: "sem menção", mentioned: [], sem: [] });
});

test("duplicado: mesmo jid e texto em 24 h", () => {
  const agora = Date.parse("2026-12-01T12:00:00Z");
  const env = [{ jid: "g@g.us", texto: "Oi  tudo bem", enviada_em: "2026-12-01T01:00:00Z" }];
  assert.equal(duplicado(env, "g@g.us", "oi tudo bem", agora), true);
  assert.equal(duplicado(env, "outro@g.us", "oi tudo bem", agora), false);
  assert.equal(duplicado(env, "g@g.us", "outro texto", agora), false);
  assert.equal(duplicado(env, "g@g.us", "oi tudo bem", agora + 24 * 3600e3), false);
});

test("textos de aviso", () => {
  assert.equal(avisoRodada("effect", 19), `📥 19 sugestões Effect esperando aprovação\n${LINK}`);
  assert.equal(avisoRodada("pessoais", 1), `📥 1 sugestão Pessoais esperando aprovação\n${LINK}`);
  const agora = Date.parse("2026-12-01T15:15:00Z");
  assert.equal(avisoAlerta({ tipo: "sem_resposta", cliente: "Neuza", ultima_msg_em: "2026-12-01T14:10:00Z" }, agora), `⏰ Neuza há 1h05 sem resposta\n${LINK}`);
  assert.equal(avisoAlerta({ tipo: "sem_resposta", cliente: "Neuza", ultima_msg_em: "2026-12-01T14:45:00Z" }, agora), `⏰ Neuza há 30 min sem resposta\n${LINK}`);
  assert.match(avisoAlerta({ tipo: "privado", cliente: "Neuza", ultima_msg_em: null }, agora), /^📩 Neuza/);
  assert.match(avisoAlerta({ tipo: "pedido_spike", cliente: "X", ultima_msg_em: null }, agora), /^🔷 X/);
  assert.match(avisoAlerta({ tipo: "pedido_alt", cliente: "X", ultima_msg_em: null }, agora), /^🟣 X/);
  assert.equal(resumoLote(18, 1), `✅ 18 enviadas · ⚠ 1 falhou\n${LINK}`);
  assert.equal(resumoLote(1, 0), `✅ 1 enviada\n${LINK}`);
});

test("pausaAleatoria fica entre 20 e 60 s; esperaAte nunca é negativa", () => {
  assert.equal(pausaAleatoria(() => 0), 20_000);
  assert.equal(pausaAleatoria(() => 0.999999), 60_000);
  for (let i = 0; i < 200; i++) { const p = pausaAleatoria(); assert.ok(p >= 20_000 && p <= 60_000); }
  assert.equal(esperaAte(null, 1000), 0);
  assert.equal(esperaAte("2026-12-01T12:00:10Z", Date.parse("2026-12-01T12:00:00Z")), 10_000);
  assert.equal(esperaAte("2026-12-01T11:00:00Z", Date.parse("2026-12-01T12:00:00Z")), 0);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test supabase/functions/atendimento/regras.test.ts`
Expected: FAIL (`Cannot find module './regras.ts'` ou export ausente)

- [ ] **Step 3: Implementar `regras.ts`**

```ts
// Regras puras do Atendimento (sem Deno nem rede), para testar com node --test.
// deno-lint-ignore-file no-explicit-any
export type Etiqueta = "effect" | "pessoal" | "spike" | "alt";
export type TipoAlerta = "sem_resposta" | "privado" | "pedido_spike" | "pedido_alt";
export const ETIQUETAS: Etiqueta[] = ["effect", "pessoal", "spike", "alt"];
export const TIPOS_ALERTA: TipoAlerta[] = ["sem_resposta", "privado", "pedido_spike", "pedido_alt"];
export const agenciaDaEtiqueta: Record<Etiqueta, string> = { effect: "effect", pessoal: "pessoais", spike: "spike", alt: "alt" };
export const LINK = "https://gestao.andrelopes.digital/atendimento";

export type Validado<T> = { ok: true; valor: T } | { ok: false; erro: string };
const falha = (erro: string): { ok: false; erro: string } => ({ ok: false, erro });
const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export const norm = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export function jidDeTelefone(t: unknown): string | null {
  let d = String(t ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return /^55\d{10,11}$/.test(d) ? `${d}@s.whatsapp.net` : null;
}

export function casarCliente<T extends { nome: string }>(nome: string, clientes: T[]): T | null {
  const n = norm(nome);
  return clientes.find((c) => norm(c.nome) === n) ?? null;
}

export interface ItemSugestao { cliente: string; etiqueta: Etiqueta; chat: string; tipo: "grupo" | "privado"; telefone: string | null; texto: string; motivo: string }
export function validarSugestoes(c: any): Validado<{ rodada: "effect" | "pessoais"; itens: ItemSugestao[] }> {
  if (c?.rodada !== "effect" && c?.rodada !== "pessoais") return falha("rodada deve ser effect ou pessoais");
  if (!Array.isArray(c.itens) || !c.itens.length) return falha("itens vazio");
  if (c.itens.length > 60) return falha("itens: máximo 60 por envio");
  const itens: ItemSugestao[] = [];
  for (let i = 0; i < c.itens.length; i++) {
    const x = c.itens[i], p = `itens[${i}]`;
    const cliente = txt(x?.cliente); if (!cliente) return falha(`${p}.cliente vazio`);
    if (!ETIQUETAS.includes(x?.etiqueta)) return falha(`${p}.etiqueta inválida (effect, pessoal, spike ou alt)`);
    const chat = txt(x?.chat); if (!chat) return falha(`${p}.chat vazio`);
    if (x?.tipo !== "grupo" && x?.tipo !== "privado") return falha(`${p}.tipo deve ser grupo ou privado`);
    const texto = txt(x?.texto); if (!texto) return falha(`${p}.texto vazio`);
    if (texto.length > 4000) return falha(`${p}.texto passa de 4000 caracteres`);
    itens.push({ cliente, etiqueta: x.etiqueta, chat, tipo: x.tipo, telefone: txt(x?.telefone) || null, texto, motivo: txt(x?.motivo).slice(0, 1000) });
  }
  return { ok: true, valor: { rodada: c.rodada, itens } };
}

export interface ItemAlerta { tipo: TipoAlerta; cliente: string; etiqueta: Etiqueta; chat: string; chat_tipo: "grupo" | "privado"; telefone: string | null; ultima_msg_em: string | null; trecho: string }
export function validarAlerta(c: any): Validado<ItemAlerta> {
  if (!TIPOS_ALERTA.includes(c?.tipo)) return falha("tipo inválido (sem_resposta, privado, pedido_spike ou pedido_alt)");
  const cliente = txt(c.cliente); if (!cliente) return falha("cliente vazio");
  if (!ETIQUETAS.includes(c?.etiqueta)) return falha("etiqueta inválida");
  const chat = txt(c.chat); if (!chat) return falha("chat vazio");
  if (c?.tipo_chat !== "grupo" && c?.tipo_chat !== "privado") return falha("tipo_chat deve ser grupo ou privado");
  let ultima: string | null = null;
  if (c.ultima_msg_em != null && c.ultima_msg_em !== "") {
    if (Number.isNaN(Date.parse(c.ultima_msg_em))) return falha("ultima_msg_em não é uma data ISO");
    ultima = new Date(c.ultima_msg_em).toISOString();
  }
  return { ok: true, valor: { tipo: c.tipo, cliente, etiqueta: c.etiqueta, chat, chat_tipo: c.tipo_chat, telefone: txt(c.telefone) || null, ultima_msg_em: ultima, trecho: txt(c.trecho).slice(0, 500) } };
}

export function validarResolvido(c: any): Validado<{ chat: string; tipo: TipoAlerta | null; por: string; em: string | null }> {
  const chat = txt(c?.chat); if (!chat) return falha("chat vazio");
  const tipo = c?.tipo == null ? null : c.tipo;
  if (tipo !== null && !TIPOS_ALERTA.includes(tipo)) return falha("tipo inválido");
  const em = c?.em && !Number.isNaN(Date.parse(c.em)) ? new Date(c.em).toISOString() : null;
  return { ok: true, valor: { chat, tipo, por: txt(c?.por).slice(0, 80) || "equipe", em } };
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Troca "@Nome" por "@número" (é assim que o WhatsApp desenha a marcação) e devolve os jids marcados. O que não casou vai em `sem`. */
export function casarMencoes(texto: string, parts: { jid: string; nome: string }[]): { texto: string; mentioned: string[]; sem: string[] } {
  const mentioned: string[] = [];
  let saida = texto;
  for (const p of [...parts].filter((x) => x.nome.trim()).sort((a, b) => b.nome.length - a.nome.length)) {
    const re = new RegExp(`@${escapar(p.nome.trim())}(?![\\p{L}\\p{N}])`, "giu");
    if (re.test(saida)) {
      saida = saida.replace(re, `@${p.jid.split("@")[0]}`);
      if (!mentioned.includes(p.jid)) mentioned.push(p.jid);
    }
  }
  const sem = [...new Set(saida.match(/@\p{L}[\p{L}\p{N}_.-]*/gu) ?? [])];
  return { texto: saida, mentioned, sem };
}

export function duplicado(enviadas: { jid: string; texto: string; enviada_em: string }[], jid: string, texto: string, agoraMs: number): boolean {
  const t = norm(texto);
  return enviadas.some((e) => e.jid === jid && norm(e.texto) === t && agoraMs - Date.parse(e.enviada_em) < 24 * 3600e3);
}

const duracao = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`);
export const avisoRodada = (rodada: "effect" | "pessoais", n: number) =>
  `📥 ${n} ${n === 1 ? "sugestão" : "sugestões"} ${rodada === "effect" ? "Effect" : "Pessoais"} esperando aprovação\n${LINK}`;
export function avisoAlerta(a: { tipo: TipoAlerta; cliente: string; ultima_msg_em: string | null }, agoraMs: number): string {
  const min = a.ultima_msg_em ? Math.max(1, Math.round((agoraMs - Date.parse(a.ultima_msg_em)) / 60_000)) : null;
  const corpo = a.tipo === "sem_resposta" ? `⏰ ${a.cliente}${min ? ` há ${duracao(min)}` : ""} sem resposta`
    : a.tipo === "privado" ? `📩 ${a.cliente}: mensagem nova no privado`
    : a.tipo === "pedido_spike" ? `🔷 ${a.cliente} (Spike) pediu algo e ninguém pegou`
    : `🟣 ${a.cliente} (Alt) pediu algo e ninguém pegou`;
  return `${corpo}\n${LINK}`;
}
export const resumoLote = (ok: number, falhou: number) =>
  `✅ ${ok} ${ok === 1 ? "enviada" : "enviadas"}${falhou ? ` · ⚠ ${falhou} ${falhou === 1 ? "falhou" : "falharam"}` : ""}\n${LINK}`;

export const pausaAleatoria = (rand: () => number = Math.random) => 20_000 + Math.floor(rand() * 40_001);
export const esperaAte = (proximoEm: string | null, agoraMs: number) => (proximoEm ? Math.max(0, Date.parse(proximoEm) - agoraMs) : 0);
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test supabase/functions/atendimento/regras.test.ts`
Expected: todos PASS. Se `casarMencoes` falhar em "@Ana Paula", conferir a ordem por tamanho do nome.

- [ ] **Step 5: Incluir no `npm test`**

Em `package.json`, trocar `"test": "node --test src/lib/*.test.ts"` por `"test": "node --test src/lib/*.test.ts supabase/functions/*/*.test.ts"`.
Run: `npm test` → tudo passa (981 antigos + os novos).

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/atendimento/regras.ts supabase/functions/atendimento/regras.test.ts package.json
git commit -m "feat(atendimento): regras puras com testes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `evo()` compartilhado

**Files:**
- Create: `supabase/functions/_comum/evolution.ts`
- Modify: `supabase/functions/relatorios-envio/index.ts:23-27`

**Interfaces:**
- Produces: `type Inst = { instancia: string; chave: string }`; `instBusiness(): Inst`; `instAviso(): Inst | null`; `evo(i: Inst, caminho: string, init?: RequestInit): Promise<Response>` (`{i}` no caminho vira a instância).

- [ ] **Step 1: Criar `_comum/evolution.ts`**

```ts
// Chamada à Evolution API por instância. "{i}" no caminho vira o nome da instância.
export interface Inst { instancia: string; chave: string }
export const instBusiness = (): Inst => ({ instancia: Deno.env.get("EVOLUTION_INSTANCE")!, chave: Deno.env.get("EVOLUTION_INSTANCE_KEY")! });
/** Instância "André Lopes - API", só para avisar o André (nunca para cliente). */
export function instAviso(): Inst | null {
  const instancia = Deno.env.get("RESUMO_INSTANCE"), chave = Deno.env.get("RESUMO_INSTANCE_KEY");
  return instancia && chave ? { instancia, chave } : null;
}
export const evo = (i: Inst, caminho: string, init: RequestInit = {}) =>
  fetch(`${Deno.env.get("EVOLUTION_URL")}${caminho.replace("{i}", encodeURIComponent(i.instancia))}`, {
    ...init,
    headers: { apikey: i.chave, "Content-Type": "application/json" },
  });
```

- [ ] **Step 2: `relatorios-envio` usa o helper**

Em `relatorios-envio/index.ts`, trocar o bloco

```ts
const evo = (caminho: string, init: RequestInit = {}) =>
  fetch(`${Deno.env.get("EVOLUTION_URL")}${caminho.replace("{i}", encodeURIComponent(Deno.env.get("EVOLUTION_INSTANCE")!))}`, {
    ...init,
    headers: { apikey: Deno.env.get("EVOLUTION_INSTANCE_KEY")!, "Content-Type": "application/json" },
  });
```

por

```ts
const evo = (caminho: string, init: RequestInit = {}) => evoBase(instBusiness(), caminho, init);
```

e adicionar no topo, junto dos outros imports: `import { evo as evoBase, instBusiness } from "../_comum/evolution.ts";`.
Os demais usos de `evo(...)` nesse arquivo seguem iguais.

- [ ] **Step 3: Publicar `relatorios-envio` e conferir** (MCP `deploy_edge_function`, `verify_jwt` false, incluindo `_comum/evolution.ts`, `_comum/acesso.ts`, `gerar.ts` e `_shared/*` que ela importa)

Conferir: chamar `{ "acao": "atualizar_grupos" }` com a sessão/chave e depois `select max(atualizado_em) from relatorios_envio_grupos;` → horário de agora (a Evolution leva ~2 min).

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/_comum/evolution.ts supabase/functions/relatorios-envio/index.ts
git commit -m "refactor(relatorios-envio): evo() por instância em _comum/evolution

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Função `atendimento`, porta do Grok

**Files:**
- Create: `supabase/functions/atendimento/index.ts`
- Modify: `supabase/config.toml` (acrescentar)

**Interfaces:**
- Consumes: tudo de `regras.ts` (Task 2), `evo/instAviso` (Task 3), tabelas (Task 1).
- Produces: `POST /functions/v1/atendimento` com `x-atendimento-key` aceitando `sugestoes`, `alerta`, `resolvido`. Respostas: `sugestoes` → `{ ok, gravadas, substituidas, sem_destino: string[], falta_telefone: string[], aviso: "ok" | "falhou: ..." | "sem destino do aviso" }`; `alerta` → `{ ok, novo: boolean, aviso }`; `resolvido` → `{ ok, fechados: number }`. As portas da aba e do cron entram na Task 5 neste mesmo arquivo (`index.ts` exporta o `Deno.serve` só no fim; mantenha o roteador num `switch` para a Task 5 acrescentar casos).

- [ ] **Step 1: `config.toml`**

```toml
[functions.atendimento]
verify_jwt = false
```

- [ ] **Step 2: Escrever `index.ts` (parte do Grok, base compartilhada)**

```ts
// supabase/functions/atendimento/index.ts
// Atendimento: sugestões e alertas do Grok Bot no sistema. Três portas na mesma função:
//  Grok  (x-atendimento-key = ATENDIMENTO_KEY): sugestoes | alerta | resolvido
//  Aba   (login Google):                         agendar | cancelar | melhorar
//  Cron  (x-cron-key):                           tick
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { acessoLiberado, iguais } from "../_comum/acesso.ts";
import { evo, instAviso, instBusiness } from "../_comum/evolution.ts";
import {
  agenciaDaEtiqueta, avisoAlerta, avisoRodada, casarCliente, jidDeTelefone, norm,
  validarAlerta, validarResolvido, validarSugestoes,
} from "./regras.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key, x-atendimento-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
export const banco = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
export const lista = (k: string) => (Deno.env.get(k) || "").split(",").map((x) => x.trim()).filter(Boolean);

/** Aviso curto no grupo "Mensagens semanais", pela instância API. Falha não desfaz nada: devolve o texto da falha. */
export async function avisar(texto: string): Promise<string> {
  const jid = Deno.env.get("ATENDIMENTO_AVISO_JID"), inst = instAviso();
  if (!jid || !inst) return "sem destino do aviso";
  const r = await evo(inst, "/message/sendText/{i}", { method: "POST", body: JSON.stringify({ number: jid, text: texto }) }).catch((e) => e);
  return r instanceof Response && r.ok ? "ok" : `falhou: ${r instanceof Response ? r.status : r?.message}`;
}

const chaveGrokOk = (req: Request) => {
  const k = Deno.env.get("ATENDIMENTO_KEY") || "", e = req.headers.get("x-atendimento-key") || "";
  return k.length >= 32 && !!e && iguais(e, k);
};

async function porSugestoes(c: any): Promise<Response> {
  const v = validarSugestoes(c);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const { rodada, itens } = v.valor;
  const sb = banco();
  const [gr, cl, ct] = await Promise.all([
    sb.from("relatorios_envio_grupos").select("jid, nome"),
    sb.from("clientes").select("id, nome, agencia").eq("arquivado", false),
    sb.from("atendimento_contatos").select("chat_nome, jid"),
  ]);
  const grupos = new Map<string, string[]>();
  for (const g of gr.data ?? []) grupos.set(norm(g.nome), [...(grupos.get(norm(g.nome)) ?? []), g.jid]);
  const contatos = new Map<string, string>((ct.data ?? []).map((x: any) => [x.chat_nome, x.jid]));
  const semDestino: string[] = [], faltaTelefone: string[] = [];
  const linhas: any[] = [];
  for (const it of itens) {
    let jid: string | null = null;
    if (it.tipo === "grupo") {
      const achados = grupos.get(norm(it.chat)) ?? [];
      jid = achados.length === 1 ? achados[0] : null;
      if (!jid) semDestino.push(it.chat);
    } else {
      jid = jidDeTelefone(it.telefone) ?? contatos.get(norm(it.chat)) ?? null;
      if (!jid) faltaTelefone.push(it.chat);
      else if (it.telefone) await sb.from("atendimento_contatos").upsert({ chat_nome: norm(it.chat), jid, atualizado_em: new Date().toISOString() });
    }
    const cli = casarCliente(it.cliente, cl.data ?? []);
    linhas.push({
      rodada: `${rodada}-${new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}`,
      cliente: it.cliente, cliente_id: cli?.id ?? null, agencia: cli?.agencia ?? agenciaDaEtiqueta[it.etiqueta], etiqueta: it.etiqueta,
      chat_nome: it.chat, chat_tipo: it.tipo, telefone: it.telefone, jid,
      texto: it.texto, texto_original: it.texto, motivo: it.motivo, estado: "pendente",
    });
  }
  // Sugestão nova do mesmo cliente e chat substitui a pendente antiga.
  let substituidas = 0;
  for (const l of linhas) {
    const { data } = await sb.from("atendimento_sugestoes").update({ estado: "substituida", atualizado_em: new Date().toISOString() })
      .eq("estado", "pendente").ilike("cliente", l.cliente.replace(/[%_]/g, "\\$&")).ilike("chat_nome", l.chat_nome.replace(/[%_]/g, "\\$&")).select("id");
    substituidas += data?.length ?? 0;
  }
  const { error } = await sb.from("atendimento_sugestoes").insert(linhas);
  if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  const aviso = await avisar(avisoRodada(rodada, linhas.length));
  return json(200, { ok: true, gravadas: linhas.length, substituidas, sem_destino: semDestino, falta_telefone: faltaTelefone, aviso });
}

async function porAlerta(c: any): Promise<Response> {
  const v = validarAlerta(c);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const a = v.valor, sb = banco();
  const jid = a.chat_tipo === "privado" ? (jidDeTelefone(a.telefone) ?? null) : null;
  const { data: aberto } = await sb.from("atendimento_alertas").select("id").eq("estado", "aberto").eq("tipo", a.tipo).ilike("chat_nome", a.chat.replace(/[%_]/g, "\\$&")).limit(1);
  if (aberto?.length) {
    await sb.from("atendimento_alertas").update({ ultima_msg_em: a.ultima_msg_em, trecho: a.trecho }).eq("id", aberto[0].id);
    return json(200, { ok: true, novo: false, aviso: "sem aviso (alerta já aberto)" });
  }
  const { error } = await sb.from("atendimento_alertas").insert({
    tipo: a.tipo, cliente: a.cliente, etiqueta: a.etiqueta, chat_nome: a.chat, chat_tipo: a.chat_tipo, telefone: a.telefone, jid, ultima_msg_em: a.ultima_msg_em, trecho: a.trecho,
  });
  if (error) return json(500, { ok: false, erro: `Não consegui gravar: ${error.message}` });
  return json(200, { ok: true, novo: true, aviso: await avisar(avisoAlerta(a, Date.now())) });
}

async function porResolvido(c: any): Promise<Response> {
  const v = validarResolvido(c);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const { chat, tipo, por, em } = v.valor;
  let q = banco().from("atendimento_alertas")
    .update({ estado: "resolvido", resolvido_por: por, resolvido_em: em ?? new Date().toISOString() })
    .eq("estado", "aberto").ilike("chat_nome", chat.replace(/[%_]/g, "\\$&"));
  if (tipo) q = q.eq("tipo", tipo);
  const { data, error } = await q.select("id");
  if (error) return json(500, { ok: false, erro: error.message });
  return json(200, { ok: true, fechados: data?.length ?? 0 });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, erro: "Use POST." });
  const corpo = await req.json().catch(() => ({}));
  const acao = corpo?.acao;
  if (acao === "sugestoes" || acao === "alerta" || acao === "resolvido") {
    if (!chaveGrokOk(req)) return json(401, { ok: false, erro: "Chave inválida." });
    return acao === "sugestoes" ? await porSugestoes(corpo) : acao === "alerta" ? await porAlerta(corpo) : await porResolvido(corpo);
  }
  if (!(await acessoLiberado(req))) return json(401, { ok: false, erro: "Acesso negado." });
  // Portas da aba e do cron: Task 5.
  return json(400, { ok: false, erro: "Ação desconhecida." });
});
```

Nota: o `ilike` com `\\` escapa `%` e `_` do nome do chat; nomes de grupo têm `|`, `_` e emojis. Se o PostgREST rejeitar o escape, trocar por `.eq` em colunas `lower(...)`-normalizadas (guardar `chat_chave text` normalizada) e registrar no cofre.

- [ ] **Step 3: Segredos**

Gerar `ATENDIMENTO_KEY` (48 caracteres aleatórios) e guardar em `%USERPROFILE%\.gestao\atendimento.env` (`ATENDIMENTO_KEY=...`). Cadastrar no Supabase os secrets `ATENDIMENTO_KEY` e `ATENDIMENTO_AVISO_JID` (JID do grupo "Mensagens semanais": `select jid, nome from relatorios_envio_grupos where nome ilike '%mensagens semanais%';`). **Não** cadastrar `ATENDIMENTO_LIBERADO`. Conferir que `ENVIO_TESTE_JIDS`, `RESUMO_INSTANCE`, `RESUMO_INSTANCE_KEY`, `EVOLUTION_*` já existem (lista de secrets).

- [ ] **Step 4: Publicar e testar a porta do Grok** (MCP `deploy_edge_function`, `verify_jwt` false; arquivos `index.ts`, `regras.ts`, `../_comum/*`)

Com `curl` e a chave de `atendimento.env`:
- sem header → 401.
- `{"acao":"sugestoes","rodada":"effect","itens":[]}` → 400 `itens vazio`.
- Sugestão de teste com `chat` = nome exato do grupo de teste ("teste de relatorios"; confirmar o nome no banco), `cliente` "Teste Atendimento", → 200 com `gravadas:1`, `sem_destino:[]`, `aviso:"ok"` e a mensagem "📥 1 sugestão Effect esperando aprovação" aparece no "Mensagens semanais".
- Mesma sugestão de novo → `substituidas:1`; no banco só 1 `pendente`.
- `{"acao":"alerta","tipo":"sem_resposta","cliente":"Teste Atendimento","etiqueta":"effect","chat":"teste de relatorios","tipo_chat":"grupo","ultima_msg_em":"<1h atrás>","trecho":"oi"}` → `novo:true`; de novo → `novo:false`.
- `{"acao":"resolvido","chat":"teste de relatorios","por":"Marcos"}` → `fechados:1`.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/atendimento/index.ts supabase/config.toml
git commit -m "feat(atendimento): função com a porta do Grok (sugestões, alertas, resolvido)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Função `atendimento`, aba e cron (agendar, cancelar, melhorar, tick)

**Files:**
- Modify: `supabase/functions/atendimento/index.ts`

**Interfaces:**
- Consumes: Task 4 (`json`, `banco`, `lista`, `avisar`, `Deno.serve`), `regras.ts` (`casarMencoes`, `duplicado`, `pausaAleatoria`, `esperaAte`, `resumoLote`, `norm`), `numerosNovos` de `../relatorios-ia/travar.ts`.
- Produces: ações da aba `{acao:"agendar", ids, quando: iso|null}` → `{ok, lote, agendadas}`; `{acao:"cancelar", ids}` → `{ok, canceladas}`; `{acao:"melhorar", id, pedido?}` → `{ok, texto}`; do cron `{acao:"tick"}` → `{ok, enviadas, falhas}`.

- [ ] **Step 1: Imports novos no topo**

```ts
import Anthropic from "npm:@anthropic-ai/sdk@0.133.0";
import { numerosNovos } from "../relatorios-ia/travar.ts";
```
e em `regras.ts` imports já existentes acrescentar `casarMencoes, duplicado, esperaAte, pausaAleatoria, resumoLote`.

- [ ] **Step 2: Agendar e cancelar**

```ts
async function agendar(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.ids) ? c.ids.filter((x: unknown) => typeof x === "string").slice(0, 100) : [];
  if (!ids.length) return json(400, { ok: false, erro: "Informe as sugestões." });
  const quando = c.quando == null ? new Date() : new Date(c.quando);
  if (Number.isNaN(quando.getTime())) return json(400, { ok: false, erro: "Data inválida." });
  const lote = crypto.randomUUID();
  const { data, error } = await banco().from("atendimento_sugestoes")
    .update({ estado: "agendada", agendada_para: quando.toISOString(), lote, erro: null, atualizado_em: new Date().toISOString() })
    .in("id", ids).in("estado", ["pendente", "falhou"]).not("jid", "is", null).select("id");
  if (error) return json(500, { ok: false, erro: error.message });
  return json(200, { ok: true, lote, agendadas: data?.length ?? 0 });
}

async function cancelar(c: any): Promise<Response> {
  const ids: string[] = Array.isArray(c.ids) ? c.ids.filter((x: unknown) => typeof x === "string").slice(0, 100) : [];
  const { data, error } = await banco().from("atendimento_sugestoes")
    .update({ estado: "pendente", agendada_para: null, lote: null, atualizado_em: new Date().toISOString() }).in("id", ids).eq("estado", "agendada").select("id");
  if (error) return json(500, { ok: false, erro: error.message });
  return json(200, { ok: true, canceladas: data?.length ?? 0 });
}
```

Sem `jid` não agenda (a aba exige escolher o grupo antes). `falhou` pode ser reagendada (botão "Tentar de novo").

- [ ] **Step 3: Melhorar com IA**

```ts
const SISTEMA_MELHORAR = `Você reescreve uma mensagem de WhatsApp que o André, gestor de tráfego pago, vai mandar a um cliente.
Regras:
- Português do Brasil, tom humano, próximo e profissional, como mensagem de WhatsApp: frases curtas, sem texto de e-mail.
- Corrija ortografia, pontuação e clareza. Não invente fatos, promessas, prazos, valores ou números.
- Mantenha todos os números e valores exatamente como estão. Nunca acrescente número que não esteja no texto ou no pedido.
- Mantenha menções (@Nome), emojis e quebras de linha que já existam. Não acrescente saudação ou despedida que não esteja no texto.
- Se vier um PEDIDO do André, aplique-o ao texto.
- Devolva só a mensagem pronta, sem comentários, sem aspas e sem título.`;

async function melhorar(c: any): Promise<Response> {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json(500, { ok: false, erro: "Falta o secret ANTHROPIC_API_KEY." });
  const id = typeof c.id === "string" ? c.id : "", pedido = typeof c.pedido === "string" ? c.pedido.trim().slice(0, 500) : "";
  const sb = banco();
  const { data: s } = await sb.from("atendimento_sugestoes").select("id, texto, estado").eq("id", id).maybeSingle();
  if (!s) return json(404, { ok: false, erro: "Sugestão não encontrada." });
  if (!["pendente", "falhou"].includes(s.estado)) return json(409, { ok: false, erro: "Só dá para melhorar sugestão pendente ou que falhou." });
  const material = pedido ? `MENSAGEM:\n${s.texto}\n\nPEDIDO DO ANDRÉ:\n${pedido}` : s.texto;
  try {
    const r: any = await new Anthropic({ maxRetries: 1, timeout: 60_000 }).messages.create({
      model: Deno.env.get("CLAUDE_MODELO") || "claude-sonnet-5-5", max_tokens: 1200, system: SISTEMA_MELHORAR, messages: [{ role: "user", content: material }],
    });
    const novo = (r.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
    if (!novo) return json(502, { ok: false, erro: "A IA devolveu um texto vazio." });
    const sobra = numerosNovos(material, [novo]);
    if (sobra.length) return json(422, { ok: false, erro: `A IA acrescentou número que não estava no texto (${sobra.join(", ")}). Descartado.` });
    // texto_antes_ia guarda a versão anterior só na primeira melhora, para o Desfazer voltar ao texto do André.
    await sb.from("atendimento_sugestoes").update({ texto: novo, texto_antes_ia: s.texto, atualizado_em: new Date().toISOString() }).eq("id", id);
    return json(200, { ok: true, texto: novo });
  } catch (e) {
    console.error("atendimento melhorar:", (e as any)?.status, (e as any)?.message);
    return json(502, { ok: false, erro: "Não foi possível falar com o Claude agora." });
  }
}
```

Cada melhora regrava `texto_antes_ia` com a versão imediatamente anterior (Desfazer volta um passo). O texto novo já fica salvo, e a aba mostra e permite editar.

- [ ] **Step 4: Envio de uma mensagem (menções, trava, duplicado)**

```ts
async function participantes(jid: string): Promise<{ jid: string; nome: string }[]> {
  const inst = instBusiness();
  const r = await evo(inst, `/group/participants/{i}?groupJid=${encodeURIComponent(jid)}`);
  if (!r.ok) throw new Error(`participantes ${r.status}`);
  const j = await r.json();
  const brutos: any[] = j?.participants ?? (Array.isArray(j) ? j : []);
  return await Promise.all(brutos.map(async (p) => {
    const id: string = p.id ?? p.jid ?? "";
    let nome: string = p.name ?? p.pushName ?? "";
    if (!nome && id) {
      // ponytail: uma chamada por participante sem nome; se o grupo for grande, trocar por um findContacts em lote.
      const f = await evo(inst, "/chat/findContacts/{i}", { method: "POST", body: JSON.stringify({ where: { remoteJid: id } }) }).then((x) => x.json()).catch(() => null);
      nome = (Array.isArray(f) ? f[0]?.pushName : f?.pushName) ?? "";
    }
    return { jid: id, nome };
  }));
}

/** Envia uma sugestão. Devolve o que gravar na linha. Nunca lança. */
async function enviarUma(sb: any, s: any): Promise<{ estado: "enviada" | "falhou"; erro?: string; aviso_mencao?: string | null }> {
  if (!s.jid) return { estado: "falhou", erro: "sem destino: escolha o grupo no cartão" };
  if (Deno.env.get("ATENDIMENTO_LIBERADO") !== "sim" && !lista("ENVIO_TESTE_JIDS").includes(s.jid)) return { estado: "falhou", erro: "trava de teste: destino não liberado" };
  const { data: enviadas } = await sb.from("atendimento_sugestoes").select("jid, texto, enviada_em").eq("estado", "enviada").eq("jid", s.jid)
    .gte("enviada_em", new Date(Date.now() - 24 * 3600e3).toISOString());
  if (duplicado(enviadas ?? [], s.jid, s.texto, Date.now())) return { estado: "falhou", erro: "duplicado: o mesmo texto já foi enviado a este chat nas últimas 24 h" };
  let texto: string = s.texto, mentioned: string[] = [], aviso: string | null = null;
  if (s.chat_tipo === "grupo" && texto.includes("@")) {
    try {
      const m = casarMencoes(texto, await participantes(s.jid));
      texto = m.texto; mentioned = m.mentioned;
      if (m.sem.length) aviso = `menção sem correspondência: ${m.sem.join(", ")}`;
    } catch (e: any) { aviso = `menções não verificadas (${String(e?.message || e).slice(0, 80)})`; }
  }
  try {
    const r = await evo(instBusiness(), "/message/sendText/{i}", { method: "POST", body: JSON.stringify({ number: s.jid, text: texto, ...(mentioned.length ? { mentioned: mentioned.map((j) => j.split("@")[0]) } : {}) }) });
    if (!r.ok) return { estado: "falhou", erro: `Evolution ${r.status}: ${(await r.text()).slice(0, 200)}`, aviso_mencao: aviso };
    return { estado: "enviada", aviso_mencao: aviso };
  } catch (e: any) { return { estado: "falhou", erro: String(e?.message || e).slice(0, 300), aviso_mencao: aviso }; }
}
```

- [ ] **Step 5: O tick (fila com lease e pausa aleatória)**

```ts
const JANELA_MS = 100_000; // cada execução trabalha até ~100 s; a próxima (1 min depois) continua de onde parou
const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tick(): Promise<Response> {
  const sb = banco();
  const agora = () => new Date().toISOString();
  // lease: só um runner por vez
  const { data: lease } = await sb.from("atendimento_fila").update({ ate: new Date(Date.now() + 130_000).toISOString() }).eq("id", 1).lt("ate", agora()).select("proximo_em");
  if (!lease?.length) return json(200, { ok: true, enviadas: 0, falhas: 0, obs: "outro runner ativo" });
  const fim = Date.now() + JANELA_MS;
  let enviadas = 0, falhas = 0, proximoEm: string | null = lease[0].proximo_em;
  try {
    // 'enviando' com lease vencido: não reenvia sozinho (pode já ter saído)
    await sb.from("atendimento_sugestoes").update({ estado: "falhou", erro: "interrompida: confira no WhatsApp antes de reenviar", atualizado_em: agora() }).eq("estado", "enviando").lt("enviando_ate", agora());
    while (Date.now() < fim) {
      const espera = esperaAte(proximoEm, Date.now());
      if (Date.now() + espera > fim) break;
      if (espera) await dorme(espera);
      const { data: prox } = await sb.from("atendimento_sugestoes").select("*").eq("estado", "agendada").lte("agendada_para", agora()).order("agendada_para").order("criado_em").limit(1);
      if (!prox?.length) break;
      const { data: pego } = await sb.from("atendimento_sugestoes").update({ estado: "enviando", enviando_ate: new Date(Date.now() + 180_000).toISOString() }).eq("id", prox[0].id).eq("estado", "agendada").select("*");
      if (!pego?.length) continue;
      const s = pego[0];
      const r = await enviarUma(sb, s);
      await sb.from("atendimento_sugestoes").update({ estado: r.estado, erro: r.erro ?? null, aviso_mencao: r.aviso_mencao ?? null, enviada_em: r.estado === "enviada" ? agora() : null, enviando_ate: null, atualizado_em: agora() }).eq("id", s.id);
      r.estado === "enviada" ? enviadas++ : falhas++;
      proximoEm = new Date(Date.now() + pausaAleatoria()).toISOString();
      await sb.from("atendimento_fila").update({ proximo_em: proximoEm }).eq("id", 1);
      await fecharLote(sb, s.lote);
    }
  } finally {
    await sb.from("atendimento_fila").update({ ate: "epoch" }).eq("id", 1);
  }
  return json(200, { ok: true, enviadas, falhas });
}

// Resumo do lote quando acabou o último item (só para lotes de mais de uma mensagem).
async function fecharLote(sb: any, lote: string | null) {
  if (!lote) return;
  const { data } = await sb.from("atendimento_sugestoes").select("estado").eq("lote", lote);
  const todas = data ?? [];
  if (todas.length < 2 || todas.some((x: any) => x.estado === "agendada" || x.estado === "enviando")) return;
  const ok = todas.filter((x: any) => x.estado === "enviada").length, falhou = todas.filter((x: any) => x.estado === "falhou").length;
  const aviso = await avisar(resumoLote(ok, falhou));
  if (aviso !== "ok") console.error("resumo do lote:", aviso);
}
```

Os dois `update` de fim de linha e o de `proximo_em` são sequenciais no mesmo runner, então o resumo só dispara uma vez por lote (o último item a terminar é sempre processado pelo runner único).

- [ ] **Step 6: Ligar no roteador** (substituir o comentário "Portas da aba e do cron")

```ts
  if (acao === "agendar") return await agendar(corpo);
  if (acao === "cancelar") return await cancelar(corpo);
  if (acao === "melhorar") return await melhorar(corpo);
  if (acao === "tick") return await tick();
```

- [ ] **Step 7: Publicar e testar na trava** (MCP `deploy_edge_function`; incluir `../relatorios-ia/travar.ts`)

Com a sugestão de teste (grupo de teste) criada pela Task 4:
- `melhorar` com a sessão do André ou `x-cron-key` (`acessoLiberado` aceita os dois) → 200 e texto novo; `select texto, texto_antes_ia`. `pedido` com número novo ("fale de 99%") → 422.
- `agendar` com `quando:null` e o id → `agendadas:1`; em ≤1 min o tick envia; a mensagem chega no grupo de teste; linha vira `enviada` com `enviada_em`.
- Repetir o mesmo texto (nova sugestão igual, agendar) → `falhou` com "duplicado".
- Sugestão com `jid` de outro destino (um grupo que não está em `ENVIO_TESTE_JIDS`; criar a linha direto no banco, sem enviar nada) → `agendar` → `falhou` com "trava de teste". Esse é o teste da trava; conferir que nada chegou ao grupo.
- Lote de 3 sugestões no grupo de teste → saem com 20 a 60 s entre elas (conferir `enviada_em`) e o resumo "✅ 3 enviadas" chega no "Mensagens semanais".
- `cancelar` numa `agendada` com `agendada_para` no futuro → volta a `pendente`.
- Menção: texto "Oi @<nome de um participante do grupo de teste>" → conferir se a marcação apareceu; se `aviso_mencao` disser "sem correspondência" ou "não verificadas", inspecionar o JSON real de `/group/participants` e ajustar `participantes()` (campos de jid e nome). Se não houver como casar nomes, deixar a reserva (texto simples + aviso) e registrar no cofre.

- [ ] **Step 8: Commit**

```bash
git add supabase/functions/atendimento/index.ts
git commit -m "feat(atendimento): agendar, cancelar, melhorar com IA e fila de envio com pausa aleatória

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Camada de dados da aba

**Files:**
- Modify: `src/lib/relatoriosApi.ts` (exportar `chamarFuncao`)
- Create: `src/lib/atendimentoApi.ts`

**Interfaces:**
- Consumes: Task 1 (colunas), Task 5 (ações).
- Produces (exportados de `atendimentoApi.ts`):
  - `interface Sugestao { id; rodada; cliente; agencia; etiqueta; chat_nome; chat_tipo; telefone; jid; texto; texto_original; texto_antes_ia; motivo; estado; erro; aviso_mencao; agendada_para; lote; enviada_em; criado_em }`
  - `interface Alerta { id; tipo; cliente; etiqueta; chat_nome; chat_tipo; ultima_msg_em; trecho; estado; resolvido_por; resolvido_em; criado_em }`
  - `listarSugestoes(): Promise<Sugestao[]>` (abertas + histórico de 7 dias), `listarAlertas(): Promise<Alerta[]>` (abertos + resolvidos de 7 dias), `listarGrupos(): Promise<{jid; nome}[]>`
  - `salvarTexto(id, texto)`, `escolherDestino(id, jid, nome)`, `descartar(ids)`, `resolverAlerta(id)`
  - `agendarSugestoes(ids, quando: Date | null)`, `cancelarAgendadas(ids)`, `melhorarTexto(id, pedido?)`, `desfazerIA(id)`
  - `contarAbertos(): Promise<number>` (pendentes + agendadas + falhou + alertas abertos... usar só `pendente` e `aberto`)

- [ ] **Step 1: Exportar `chamarFuncao`**

Em `relatoriosApi.ts` trocar `async function chamarFuncao(` por `export async function chamarFuncao(`.

- [ ] **Step 2: Escrever `atendimentoApi.ts`**

```ts
// src/lib/atendimentoApi.ts
// Acesso da aba Atendimento ao banco (RLS so_andre) e à função `atendimento`. Tabelas fora dos tipos gerados: `as any`.
import { supabase } from "@/integrations/supabase/client";
import { chamarFuncao } from "@/lib/relatoriosApi";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

export type EstadoSug = "pendente" | "agendada" | "enviando" | "enviada" | "descartada" | "falhou" | "substituida";
export interface Sugestao {
  id: string; rodada: string; cliente: string; agencia: string; etiqueta: "effect" | "pessoal" | "spike" | "alt";
  chat_nome: string; chat_tipo: "grupo" | "privado"; telefone: string | null; jid: string | null;
  texto: string; texto_original: string; texto_antes_ia: string | null; motivo: string; estado: EstadoSug;
  erro: string | null; aviso_mencao: string | null; agendada_para: string | null; lote: string | null; enviada_em: string | null; criado_em: string;
}
export interface Alerta {
  id: string; tipo: "sem_resposta" | "privado" | "pedido_spike" | "pedido_alt"; cliente: string; etiqueta: string;
  chat_nome: string; chat_tipo: string; ultima_msg_em: string | null; trecho: string; estado: "aberto" | "resolvido";
  resolvido_por: string | null; resolvido_em: string | null; criado_em: string;
}

const SETE_DIAS = () => new Date(Date.now() - 7 * 86400e3).toISOString();

export async function listarSugestoes(): Promise<Sugestao[]> {
  const { data, error } = await t("atendimento_sugestoes").select("*")
    .or(`estado.in.(pendente,agendada,enviando,falhou),atualizado_em.gte.${SETE_DIAS()}`).order("criado_em", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}
export async function listarAlertas(): Promise<Alerta[]> {
  const { data, error } = await t("atendimento_alertas").select("*").or(`estado.eq.aberto,resolvido_em.gte.${SETE_DIAS()}`).order("criado_em", { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}
export async function listarGrupos(): Promise<{ jid: string; nome: string }[]> {
  const { data, error } = await t("relatorios_envio_grupos").select("jid, nome").order("nome");
  if (error) throw new Error(error.message);
  return data ?? [];
}

const agora = () => new Date().toISOString();
export async function salvarTexto(id: string, texto: string) { ok(await t("atendimento_sugestoes").update({ texto, atualizado_em: agora() }).eq("id", id).in("estado", ["pendente", "falhou"])); }
export async function escolherDestino(id: string, jid: string, nome: string) { ok(await t("atendimento_sugestoes").update({ jid, chat_nome: nome, atualizado_em: agora() }).eq("id", id).in("estado", ["pendente", "falhou"])); }
export async function descartar(ids: string[]) { ok(await t("atendimento_sugestoes").update({ estado: "descartada", atualizado_em: agora() }).in("id", ids).in("estado", ["pendente", "falhou"])); }
export async function resolverAlerta(id: string) { ok(await t("atendimento_alertas").update({ estado: "resolvido", resolvido_por: "André", resolvido_em: agora() }).eq("id", id)); }
export async function desfazerIA(id: string, textoAnterior: string) { ok(await t("atendimento_sugestoes").update({ texto: textoAnterior, texto_antes_ia: null, atualizado_em: agora() }).eq("id", id)); }

export async function agendarSugestoes(ids: string[], quando: Date | null): Promise<number> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "agendar", ids, quando: quando ? quando.toISOString() : null }), "application/json", "Não foi possível agendar.");
  return j.agendadas as number;
}
export async function cancelarAgendadas(ids: string[]): Promise<void> { await chamarFuncao("atendimento", JSON.stringify({ acao: "cancelar", ids }), "application/json", "Não foi possível cancelar."); }
export async function melhorarTexto(id: string, pedido?: string): Promise<string> {
  const j = await chamarFuncao("atendimento", JSON.stringify({ acao: "melhorar", id, pedido: pedido?.trim() || undefined }), "application/json", "Não foi possível melhorar com a IA.");
  return j.texto as string;
}

/** Pendentes + alertas abertos (contador do menu). */
export async function contarAbertos(): Promise<number> {
  const [a, b] = await Promise.all([
    t("atendimento_sugestoes").select("id", { count: "exact", head: true }).eq("estado", "pendente"),
    t("atendimento_alertas").select("id", { count: "exact", head: true }).eq("estado", "aberto"),
  ]);
  return (a.count ?? 0) + (b.count ?? 0);
}
```

- [ ] **Step 3: Checar tipos**

Run: `rtk npx tsc --noEmit -p .` → sem erro novo em `atendimentoApi.ts`.

- [ ] **Step 4: Commit**

```bash
git add src/lib/relatoriosApi.ts src/lib/atendimentoApi.ts
git commit -m "feat(atendimento): camada de dados da aba

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: A aba `/atendimento`

**Files:**
- Create: `src/components/atendimento/CartaoSugestao.tsx`
- Create: `src/components/atendimento/AlertasLista.tsx`
- Create: `src/routes/_authenticated/atendimento.tsx`
- Modify: `src/lib/nav.tsx` (item no grupo Operação, depois de Relatórios; ícone `Headset` de `lucide-react`)
- Modify: `src/routes/_authenticated.tsx:115` (contador)

**Interfaces:**
- Consumes: `atendimentoApi.ts` (Task 6), `useAgencias`/`agenciaBadgeStyle` (`@/lib/agencias`), `useEstadoF5`, `useBusca` + `MensagemBusca`.
- Produces: rota `/atendimento`; `contadoresMenu["/atendimento"]`.

Antes de escrever, ler `src/routes/_authenticated/links.tsx` (padrão da barra de seleção em massa) e `src/components/relatorios/EnvioRelatorios.tsx` (cartão e filtro por agência) e **seguir o mesmo padrão visual** (classes, `Card`, chips de agência). Os blocos abaixo definem comportamento e estrutura; ajuste só as classes ao padrão encontrado.

- [ ] **Step 1: `CartaoSugestao.tsx`**

Props: `s: Sugestao`, `hexAgencia?: string`, `grupos: {jid; nome}[]`, `selecionada: boolean`, `onSelecionar(v: boolean)`, `onMudou(): void` (recarregar), `onEnviar(id)`, `onAgendar(id)`.

Comportamento:
- Cabeçalho: checkbox (só se `pendente`/`falhou`), nome do cliente, chip da agência (`agenciaBadgeStyle(hex)`), ícone 👥/👤 + `chat_nome`.
- Sem `jid`: faixa vermelha "Chat não encontrado" + `Select` com busca simples (Input filtrando `grupos` por nome, lista até 8) que chama `escolherDestino(id, jid, nome)` e `onMudou()`.
- `Textarea` (autoajuste, 4 a 10 linhas) com o `texto`; estado local; salva com `salvarTexto` 800 ms depois de parar de digitar e no `onBlur` (mostrar "salvo" discreto). Desabilitado se estado não for `pendente`/`falhou`.
- `motivo` em cinza pequeno; `aviso_mencao` em âmbar; `erro` em vermelho (quando `falhou`).
- Botões (pendente/falhou): **Enviar** (`onEnviar`), **Agendar** (`onAgendar`), **Melhorar com IA**, **Descartar**. Falhou mostra "Tentar de novo" no lugar de Enviar.
- **Melhorar com IA**: abre um popover com `Input` "O que mudar? (opcional)" e botão **Melhorar**; chama `melhorarTexto(id, pedido)`, coloca o texto novo no `Textarea` e mostra **Desfazer** enquanto `texto_antes_ia` existir (`desfazerIA(id, s.texto_antes_ia)`). Erro (inclusive 422 da trava de número) vira `toast.error` com a mensagem.
- `agendada`: mostra "Agendada para dd/mm HH:mm" e botão **Cancelar** (`cancelarAgendadas([id])` + `onMudou()`). `enviando`: "Enviando…". `enviada`: "Enviada dd/mm HH:mm". Texto somente leitura nesses estados.
- Formatar horários com `Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })`.

- [ ] **Step 2: `AlertasLista.tsx`**

Props: `alertas: Alerta[]`, `onMudou()`. Lista dos `aberto` com ícone por tipo (`⏰ 📩 🔷 🟣`), cliente, chat, "última mensagem às HH:mm (há 1h05)", trecho (até 3 linhas) e botão **Resolver** (`resolverAlerta(id)` + `onMudou()`). Abaixo, `<details>` "Resolvidos (7 dias)" com quem resolveu e quando. Sem alertas: "Nenhum alerta aberto."

- [ ] **Step 3: Rota `atendimento.tsx`**

Estrutura:

```tsx
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/atendimento")({ component: Atendimento });
```

Estado e comportamento:
- `useQuery`/`useEffect` + `setInterval(60_000)` e `visibilitychange` recarregam `listarSugestoes`, `listarAlertas`, `listarGrupos`.
- Subaba (`useEstadoF5("aba", "sugestoes")`): **Sugestões** (com contador de pendentes) e **Alertas** (com contador de abertos).
- Filtros (`useEstadoF5`): agência (chips "Todas" + `useAgencias().agencias`, igual à aba Relatórios), estado (`Pendentes` padrão, `Agendadas`, `Falharam`, `Histórico`), busca (`useBusca` por `cliente`, `chat_nome`, `texto`) com `MensagemBusca`.
- Lista filtrada separada em duas seções **Effect** e **Pessoais** (etiqueta `effect` vs. as demais) quando o filtro de agência é "Todas".
- Seleção em massa (padrão de `links.tsx`): "Selecionar todas do filtro", contador, e barra com **Enviar selecionadas**, **Agendar selecionadas**, **Descartar selecionadas**. Só entram selecionadas sem `jid`? Não: selecionadas sem destino são ignoradas e o toast diz quantas ("2 sem chat escolhido ficaram de fora").
- **Enviar** (um ou vários) = `agendarSugestoes(ids, null)`; toast "N enviando, com pausa de 20 a 60 s entre elas" (uma só: "Enviando…"); recarrega 3 s depois e a cada 15 s enquanto houver `agendada`/`enviando`.
- **Agendar** abre `Dialog` com `<Input type="datetime-local">` (mínimo agora + 1 min, como em `EnvioRelatorios.agendar`); confirma com `agendarSugestoes(ids, new Date(valor))`.
- Aba **Alertas**: `AlertasLista`.
- Estados vazios: "Nenhuma sugestão pendente. O Grok entrega entre 5h e 6h." / "Nenhum alerta aberto."
- Mobile: cartões em coluna única; barra de massa fixa embaixo com `padding-bottom: env(safe-area-inset-bottom)`.

- [ ] **Step 4: Menu e contador**

`nav.tsx`: importar `Headset` e adicionar, logo depois do item Relatórios:
`{ label: "Atendimento", icon: <Headset size={17} />, to: "/atendimento", palavras: ["grok", "whatsapp", "mensagens", "sugestões", "alertas", "clientes", "atendimento", "aprovar"] },`

`_authenticated.tsx` (linha ~115): carregar `contarAbertos()` ao montar e a cada 60 s (mesmo padrão do `useAvisosFormularios`, com `useEffect`+`setInterval`) e passar a `contadoresMenu`: `{ "/dados-internos": avisosNaoVistos.length, "/atendimento": abertosAtendimento }`.
O `onLimparContador` (linha ~305) hoje limpa só os avisos de formulário para qualquer contador: trocar para `(to) => { if (to === "/dados-internos") marcarTodosVistos().catch(...) }` para o "x" do contador do Atendimento não apagar notificações de outra aba.

- [ ] **Step 5: Gerar a rota e checar**

Run: `rtk npx vite build` (regenera `routeTree.gen.ts`) e `rtk npx tsc --noEmit -p .` → sem erro novo. Conferir `git diff --stat src/routeTree.gen.ts`: só a rota `/atendimento` entra (se vier ruído de outras rotas, descartar o ruído e deixar só a rota nova).

- [ ] **Step 6: Conferência visual (playwright-cli)**

Subir o dev server local (matar vite antigo antes), logar com a sessão salva, abrir `/atendimento` com a sugestão e o alerta de teste; fotografar desktop (1440 px) e celular (390 px) nas três aparências (Clássica, Painel e vidro, Editorial) e nos temas claro/escuro. Conferir: cartão legível, textarea autoajusta, barra de massa não cobre conteúdo no celular, chips de agência com as cores da aba Relatórios, contador no menu.

- [ ] **Step 7: Commit**

```bash
git add src/components/atendimento src/routes/_authenticated/atendimento.tsx src/lib/nav.tsx src/routes/_authenticated.tsx src/routeTree.gen.ts
git commit -m "feat(atendimento): aba com sugestões, alertas, agendamento, envio em massa e melhorar com IA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Teste de ponta a ponta, deploy e entrega

**Files:**
- Modify: nenhum de código (só publicação, cofre e prompt)
- Vault: `_knowledge/modulos/atendimento.md` (novo), `_memory/current-state.md`, `_memory/historico.md`, `_knowledge/tecnico/n8n-e-evolution.md` (menção da fila), `_decisions/2026-11-30-atendimento-grok-no-sistema.md` (status)

- [ ] **Step 1: E2E na trava, pela aba em produção**

Depois do `git push`, esperar o deploy do Cloudflare (Workers Builds) e abrir `https://gestao.andrelopes.digital/atendimento` (sessão do André no navegador de automação):
1. POST de 3 sugestões de teste (cliente "Teste Atendimento 1..3", `chat` = grupo de teste) com a chave do `atendimento.env` → aviso "📥 3 sugestões..." no "Mensagens semanais" e 3 cartões na aba.
2. Editar um texto, **Melhorar com IA** com pedido, **Desfazer**.
3. Selecionar as 3 → **Agendar** para daqui 3 min → conferir a contagem de "Agendadas" e que nada saiu antes da hora; **Cancelar** uma e reagendar.
4. Conferir a chegada no grupo de teste com 20 a 60 s de intervalo e o resumo "✅ 2 enviadas" no "Mensagens semanais".
5. POST de alerta e de "resolvido" → alerta aparece e some; contador do menu sobe e desce.
6. Conferir `select estado, count(*) from atendimento_sugestoes group by 1;` e que **nenhum** envio foi para jid fora de `ENVIO_TESTE_JIDS`.
7. Limpar as linhas de teste: `delete from atendimento_sugestoes where cliente like 'Teste Atendimento%'; delete from atendimento_alertas where cliente like 'Teste Atendimento%';`

- [ ] **Step 2: `npm test`, push, deploy**

Run: `rtk npm test` → tudo passa. `git push origin main`; confirmar o Workers Builds com sucesso (`gh api` ou painel) e que a função `atendimento` publicada é a do último commit.

- [ ] **Step 3: Cofre**

Criar `_knowledge/modulos/atendimento.md` (como funciona, tabelas, função, fila e lease, secrets, trava, armadilhas, como testar), atualizar `_memory/current-state.md` (uma linha, mantendo até 8 000 caracteres) e `_memory/historico.md`, e marcar a decisão como implementada. Sem chaves nem JIDs reais de cliente.

- [ ] **Step 4: Prompt do Grok**

Montar e entregar ao André o prompt pronto com: a URL `https://uajusldnvzgakffofkhl.supabase.co/functions/v1/atendimento`; onde guardar a chave (arquivo protegido, como faz com o código do Meta; a chave é passada ao André por mensagem separada, nunca dentro do prompt versionado); os três formatos de POST (`sugestoes`, `alerta`, `resolvido`) com um exemplo de curl de cada; a leitura da resposta (`sem_destino`, `falta_telefone`: na próxima rodada mandar o telefone desses privados; `aviso`); as mudanças nas rotinas: **entregar as duas rodadas entre 5:00 e 6:00**, parar de postar sugestões no grupo, parar o monitor de aprovação e envio, mandar POST dos alertas e do "resolvido", manter Pix de terça e o registro das 20:00; a regra de segurança liberando a URL da função.

- [ ] **Step 5: Liberação (decisão do André)**

Só depois de o Grok entregar uma rodada real e o André conferir tudo na trava, ele confirma e **então** se cadastra `ATENDIMENTO_LIBERADO=sim`. Este plano não faz isso sozinho.

---

## Self-Review

- **Spec coverage:** dados (Task 1, com `agencia`, `lote`, `enviando_ate`, `texto_antes_ia`); portas Grok/aba/cron (Tasks 4-5); resolução de destino, trava, duplicado, menções (Tasks 4-5); aviso pela instância API (Task 4 `avisar`); agendamento, fila com pausa aleatória e resumo de lote (Task 5); Melhorar com IA com trava de números (Task 5); aba, filtro por agência, massa, histórico (Task 7); contador (Task 7); erros e testes (Tasks 2, 5, 8); prompt do Grok com horário 5h-6h e liberação (Task 8). Sem lacuna.
- **Placeholders:** nenhum "TODO/TBD". A única parte guiada por sondagem é a forma do JSON de participantes da Evolution (Task 5, Step 7), com código dos dois caminhos e a reserva definida.
- **Tipos:** `Sugestao`/`Alerta` (Task 6) casam com as colunas da Task 1; ações `agendar`/`cancelar`/`melhorar` da Task 5 casam com `atendimentoApi.ts`; `casarMencoes`, `duplicado`, `esperaAte`, `pausaAleatoria`, `resumoLote` usados na Task 5 são os exportados na Task 2.

---

## Itens Jev (execução)

Cada item referencia a Task do plano acima (o código está lá, verbatim). Sem commit, push, deploy ou secret nos itens Haiku: isso é feito na sessão principal.

- [x] A1 | files: supabase/functions/atendimento/regras.ts,supabase/functions/atendimento/regras.test.ts,package.json | check: node --test supabase/functions/atendimento/regras.test.ts | exec: haiku | Task 2 passos 1 a 5: gravar regras.ts e regras.test.ts exatamente como no plano, rodar o teste e ajustar o script test do package.json para incluir supabase/functions/*/*.test.ts. Sem commit.
- [x] A2 | files: supabase/functions/_comum/evolution.ts,supabase/functions/relatorios-envio/index.ts | check: grep -c instBusiness supabase/functions/relatorios-envio/index.ts | exec: haiku | Task 3 passos 1 e 2: criar _comum/evolution.ts e fazer relatorios-envio usar evoBase(instBusiness()) com o import novo. Sem deploy, sem commit.
- [x] A3 | files: supabase/migrations/20261130120000_atendimento.sql | check: ls supabase/migrations/20261130120000_atendimento.sql | exec: sonnet | Task 1: gravar a migration, aplicar no banco uajusldnvzgakffofkhl (MCP apply_migration) e conferir tabelas, cron e policies. Migration de banco: sessão principal.
- [x] A4 | files: supabase/functions/atendimento/index.ts,supabase/config.toml | after: A1,A2,A3 | check: ls supabase/functions/atendimento/index.ts | exec: sonnet | Task 4 passos 1 e 2 (código); passos 3 a 5 (secrets, deploy e teste da porta do Grok) na sessão principal.
- [x] A5 | files: supabase/functions/atendimento/index.ts | after: A4 | check: ls supabase/functions/atendimento/index.ts | exec: sonnet | Task 5 passos 1 a 6 (agendar, cancelar, melhorar, enviarUma, tick, roteador); passos 7 e 8 na sessão principal.
- [x] A6 | files: src/lib/relatoriosApi.ts,src/lib/atendimentoApi.ts | after: A3 | check: npx tsc --noEmit -p . | exec: haiku | Task 6: exportar chamarFuncao em relatoriosApi.ts e criar atendimentoApi.ts exatamente como no plano. Sem commit.
- [x] A7 | files: src/components/atendimento/CartaoSugestao.tsx,src/components/atendimento/AlertasLista.tsx,src/routes/_authenticated/atendimento.tsx,src/lib/nav.tsx,src/routes/_authenticated.tsx,src/routeTree.gen.ts | after: A6 | check: npx tsc --noEmit -p . | exec: sonnet | Task 7 passos 1 a 5 (UI no padrão de links.tsx e EnvioRelatorios.tsx); passo 6 (playwright) na sessão principal.
- [x] A8 | files: docs/ | after: A5,A7 | check: npm test | exec: opus | Task 8: secrets, deploy das funções, E2E na trava, push, cofre e prompt do Grok. Segurança e deploy: sessão principal, não despachar.
