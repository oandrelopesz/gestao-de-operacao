# Relatórios semanais, Fase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nova aba `/relatorios` que puxa os números do Google Ads (script automático) e do Meta/TikTok (CSV), recebe o texto da semana, gera o relatório por regras no formato do André, aceita ajuste de números com recálculo e deixa copiar para o WhatsApp.

**Architecture:** Lógica pura (métricas, períodos, ajuste, formato, CSV) em arquivos planos `src/lib/relatorios*.ts` testados com `node --test`, como o resto de `src/lib`. Banco com 8 tabelas `relatorios_*` (RLS `so_andre`). Uma edge function `relatorios-ingest` (chave própria, como a `radar`) recebe as linhas do Google Ads Script. A tela é o protótipo aprovado (`src/routes/prototipo-relatorios.tsx`) portado para componentes reais ligados ao banco.

**Tech Stack:** TanStack Start/Router, React, Supabase (Postgres + Edge Functions Deno), shadcn/ui, lucide-react, `node --test` (sem vitest), Google Ads Scripts.

**Spec:** `docs/superpowers/specs/2026-11-24-relatorios-semanais-design.md`. Decisão e histórico do protótipo: cofre `_decisions/2026-11-24-aba-relatorios-semanais-desenho.md`.

## Global Constraints

- Português do Brasil em toda a interface e nos relatórios. Sem travessão nos textos de interface.
- Toda tabela nova: RLS ligado, policy `so_andre` (`auth.jwt() ->> 'email' = 'contato@andrelopes.digital'`), `revoke all ... from anon`.
- Nunca acessar a Meta pelo Claude. Meta e TikTok entram só por CSV que o André importa.
- Nada soma entre campanhas dentro de uma plataforma; só o "Resumo Estratégico" soma o somável e recalcula taxas.
- Métrica ausente no CSV aparece como "não veio no CSV", nunca como zero.
- "Gerar" só libera com a descrição da semana preenchida em todos os clientes visíveis com conta ligada (filtro de agência respeitado, ocultos fora).
- Relatório gerado vive 24 h; linhas diárias vivem 60 dias (cron apaga).
- Chave do ingest em `%USERPROFILE%\.gestao\relatorios.env`, nunca no repositório nem em conversa.
- Testes: `node --test src/lib/relatorios*.test.ts` (o script `npm test` já cobre `src/lib/*.test.ts`).
- Imports relativos entre arquivos de `src/lib` usam extensão `.ts` (`allowImportingTsExtensions` está ligado).

## Fora da Fase 1 (spec, fases 2 a 4)

Agente do vault, fila `relatorios_fila` e subaba Gravações (Fase 2); "Melhorar com IA" e "Pedir ajuste" (Fase 3); apagar o protótipo e teste real com `[TESTE]` nos dois computadores (Fase 4). Na tela da Fase 1 os botões "Gravar no Obsidian" e "Melhorar tudo com IA" **não aparecem**.

## Decisões de simplificação (explicitar ao André no fim)

1. O script do Google envia sempre o mesmo conjunto fixo (custo, impressões, cliques, conversões, valor de conversão, parcela de impressões de pesquisa, orçamento diário) em vez de ler o template de cada cliente. Todos os templates se derivam disso. Motivo: evita ida e volta script/servidor. Upgrade: endpoint de config se o tempo do script estourar.
2. O seletor de métricas só oferece as métricas com fórmula implementada em `relatoriosCalculo.ts` (lista abaixo). As demais da lista de 22+ entram quando o CSV real do Meta/TikTok confirmar a coluna (item 2 de "A confirmar" da spec).
3. "Conversões por ação" (opção por cliente) fica fora; exige segmentar o script por ação de conversão.
4. Formato do relatório vem do protótipo aprovado. A Tarefa 5 tem um passo de conferência com os 4 modelos reais do André (spec: "formato exato do prompt e dos 4 modelos"); sem os modelos em mãos, o golden test trava o formato do protótipo.

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/20261124120000_relatorios.sql` | tabelas, RLS, cron de limpeza |
| `src/lib/relatoriosCalculo.ts` | métricas por plataforma, agregação por período, consolidação, formatação, variação, ajuste/rateio |
| `src/lib/relatoriosPeriodo.ts` | atalhos de data, comparativos, segunda-feira da semana, hoje em SP |
| `src/lib/relatoriosFormato.ts` | monta o texto do relatório |
| `src/lib/relatoriosCsv.ts` | lê CSV do Meta e do TikTok |
| `src/lib/csv.ts` (editar) | `lerCsv` ganha separador opcional |
| `supabase/functions/relatorios-ingest/{index,validar}.ts` | recebe linhas do Google Ads Script |
| `tools/google-ads-script/relatorios.js` | script colado em cada conta Google |
| `src/lib/relatoriosApi.ts` | todo acesso ao Supabase da aba |
| `src/routes/_authenticated/relatorios.tsx` | rota + estado da página |
| `src/components/relatorios/*.tsx` | `Logo`, `ListaClientes`, `DetalheCliente`, `SemanaDialog`, `ConfigCliente`, `MetricasDialog`, `VisibilidadeDialog`, `ImportarCsvDialog`, `PeriodoBarra` |

Métricas com fórmula na Fase 1 (nome exato usado nos templates):

- **Comuns às 3:** Investimento, Impressões, CPM, Orçamento, Valor de conversão, ROAS.
- **Google:** Conversões, Custo por conversão, Taxa de conversão, Cliques, CPC, CTR, Parcela de impressões de pesquisa.
- **Meta e TikTok:** Resultado, Custo por resultado, Alcance, Frequência, Seguidores, Custo por seguidor, e para clientes de cliques: Cliques (todos) / CPC (todos) / CTR (todos) no Meta e Cliques / CPC / CTR no TikTok. Só Meta: Leads, Custo por lead, Cliques no link, CPC (link), CTR (link).

---

### Task 1: Migration das tabelas

**Files:**
- Create: `supabase/migrations/20261124120000_relatorios.sql`

**Interfaces:**
- Produces (nomes que as tarefas 7, 9 e 10 usam): `relatorios_contas(id, cliente_id, plataforma, conta_id, conta_nome, grupo, ativa, ultimo_envio)`, `relatorios_metricas_dia(id, conta, campanha, data, data_fim, m)`, `relatorios_templates(id, plataforma, nome, metricas)`, `relatorios_template_uso(cliente_id, plataforma, template_id)`, `relatorios_semana(cliente_id, semana, descricao, acoes, ajustes)`, `relatorios_ocultos(tipo, ref)`, `relatorios_gerados(cliente_id, texto, ini, fim, plataformas, criado_em)`.

- [ ] **Step 1: Escrever a migration**

```sql
-- Relatórios semanais, Fase 1 (24/11/2026). Spec: docs/superpowers/specs/2026-11-24-relatorios-semanais-design.md
-- Linhas diárias do Google (script) e CSV do Meta/TikTok; templates de métricas; texto da semana; relatório gerado (24 h).
-- Só o login do André (so_andre). O ingest grava com service_role.

create table if not exists public.relatorios_contas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  plataforma text not null check (plataforma in ('meta','google','tiktok')),
  conta_id text not null,
  conta_nome text not null,
  grupo text,                       -- BM, login do Google ou Business Center
  ativa boolean not null default true,
  ultimo_envio timestamptz,
  criado_em timestamptz not null default now(),
  unique (plataforma, conta_id)
);
-- um cliente tem no máximo uma conta ligada por plataforma
create unique index if not exists relatorios_contas_cliente_plataforma_idx
  on public.relatorios_contas (cliente_id, plataforma) where cliente_id is not null;

-- data_fim = data nas linhas diárias; data_fim > data nas linhas de CSV sem coluna de dia (período fechado)
create table if not exists public.relatorios_metricas_dia (
  id bigint generated always as identity primary key,
  conta uuid not null references public.relatorios_contas(id) on delete cascade,
  campanha text not null,
  data date not null,
  data_fim date not null,
  m jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  unique (conta, campanha, data, data_fim)
);
create index if not exists relatorios_metricas_dia_busca_idx on public.relatorios_metricas_dia (conta, data_fim, data);

create table if not exists public.relatorios_templates (
  id uuid primary key default gen_random_uuid(),
  plataforma text not null check (plataforma in ('meta','google','tiktok')),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  metricas jsonb not null check (jsonb_typeof(metricas) = 'array' and jsonb_array_length(metricas) >= 1),
  criado_em timestamptz not null default now(),
  unique (plataforma, nome)
);

create table if not exists public.relatorios_template_uso (
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  plataforma text not null check (plataforma in ('meta','google','tiktok')),
  template_id uuid not null references public.relatorios_templates(id) on delete cascade,
  primary key (cliente_id, plataforma)
);

-- Uma linha por cliente (sem histórico). `semana` = segunda-feira da semana a que o texto se refere;
-- o texto só vale para "Gerar" se a semana for a do relatório atual.
create table if not exists public.relatorios_semana (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  semana date not null,
  descricao text not null default '',
  acoes jsonb not null default '[]'::jsonb,
  ajustes jsonb not null default '[]'::jsonb,   -- [{ "rede": "google", "valor": 6 }]
  atualizado_em timestamptz not null default now()
);

create table if not exists public.relatorios_ocultos (
  tipo text not null check (tipo in ('cliente','agencia')),
  ref text not null,
  primary key (tipo, ref)
);

create table if not exists public.relatorios_gerados (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  texto text not null,
  ini date not null,
  fim date not null,
  plataformas text[] not null default '{}',
  criado_em timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['relatorios_contas','relatorios_metricas_dia','relatorios_templates','relatorios_template_uso','relatorios_semana','relatorios_ocultos','relatorios_gerados']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($f$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$f$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Limpeza diária (03:30 UTC): linhas com mais de 60 dias e relatórios gerados há mais de 24 h
create or replace function public.relatorios_limpar() returns void language sql security definer set search_path = public as $$
  delete from public.relatorios_metricas_dia where data_fim < current_date - 60;
  delete from public.relatorios_gerados where criado_em < now() - interval '24 hours';
$$;
revoke all on function public.relatorios_limpar() from public, anon, authenticated;
select cron.schedule('relatorios-limpar', '30 3 * * *', $$select public.relatorios_limpar()$$);
```

- [ ] **Step 2: Aplicar no banco**

Aplicar como as migrations anteriores (ver nota do cofre `_knowledge/tecnico/editor-sql-e-migrations.md` e `tools/migracao/aplicar-migration.mjs`; projeto Supabase `uajusldnvzgakffofkhl`).
Expected: sem erro.

- [ ] **Step 3: Conferir**

SQL: `select tablename, rowsecurity from pg_tables where tablename like 'relatorios_%' order by 1;`
Expected: 7 linhas, todas `rowsecurity = t`. Depois `select jobname from cron.job where jobname = 'relatorios-limpar';` → 1 linha.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261124120000_relatorios.sql
git commit -m "feat(relatorios): tabelas, RLS so_andre e limpeza diaria"
```

---

### Task 2: Cálculo das métricas (agregar, consolidar, formatar, variação, ajuste)

**Files:**
- Create: `src/lib/relatoriosCalculo.ts`
- Test: `src/lib/relatoriosCalculo.test.ts`

**Interfaces:**
- Produces (usado por Tarefas 5, 6, 10, 11):
  - `type Rede = "meta" | "google" | "tiktok"`; `type Base = Record<string, number>`; `type Formato = "int" | "brl" | "pct" | "dec"`
  - `REDES: Rede[]`, `NOME_REDE: Record<Rede,string>`, `RESULTADO: Record<Rede,string>` (chave do resultado: google `conversoes`, meta e tiktok `resultados`)
  - `CHAVES`, `METRICAS: Record<Rede, Record<string, MetricaDef>>`
  - `interface Linha { data: string; data_fim?: string | null; m: Base }`
  - `agregar(linhas: Linha[], ini: string, fim: string): Base`
  - `consolidar(bases: Base[]): Base`
  - `calcular(def: MetricaDef, base: Base): { v: number | null; faltando: boolean }`
  - `formatar(v: number | null, fmt: Formato): string`
  - `variacao(atual: number | null, anterior: number | null): number | null`; `textoVariacao(p: number | null): string` (com espaço na frente, ou `""`)
  - `ratear(orig: Record<string, number>, novo: number): Record<string, number>`
  - `aplicarAjuste(camps: Record<string, Base>, chave: string, novo: number): Record<string, Base>`

- [ ] **Step 1: Escrever os testes que falham**

```ts
// src/lib/relatoriosCalculo.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import {
  agregar, aplicarAjuste, calcular, consolidar, formatar, METRICAS, ratear, textoVariacao, variacao, type Linha,
} from "./relatoriosCalculo.ts";

const dia = (data: string, m: Record<string, number>): Linha => ({ data, data_fim: data, m });

test("agregar soma as linhas diárias dentro do período e ignora as de fora", () => {
  const linhas = [
    dia("2026-11-17", { investimento: 999, cliques: 99 }),
    dia("2026-11-18", { investimento: 100, cliques: 10, impressoes: 1000 }),
    dia("2026-11-24", { investimento: 50.5, cliques: 5, impressoes: 500 }),
    dia("2026-11-25", { investimento: 999 }),
  ];
  assert.deepEqual(agregar(linhas, "2026-11-18", "2026-11-24"), { investimento: 150.5, cliques: 15, impressoes: 1500 });
});

test("parcela de impressões é média ponderada pelas impressões", () => {
  const linhas = [
    dia("2026-11-18", { impressoes: 100, parcela_impressoes: 80 }),
    dia("2026-11-19", { impressoes: 300, parcela_impressoes: 40 }),
  ];
  const b = agregar(linhas, "2026-11-18", "2026-11-19");
  assert.equal(b.parcela_impressoes, 50); // (80*100 + 40*300) / 400
});

test("orçamento (chave única) fica com o valor do último dia do período", () => {
  const linhas = [dia("2026-11-18", { orcamento: 30 }), dia("2026-11-20", { orcamento: 50 }), dia("2026-11-19", { orcamento: 40 })];
  assert.equal(agregar(linhas, "2026-11-18", "2026-11-24").orcamento, 50);
});

test("linha agregada (CSV sem dia) só vale se cobre exatamente o período", () => {
  const csv: Linha = { data: "2026-11-18", data_fim: "2026-11-24", m: { investimento: 700, alcance: 5000 } };
  assert.deepEqual(agregar([csv], "2026-11-18", "2026-11-24"), { investimento: 700, alcance: 5000 });
  assert.deepEqual(agregar([csv], "2026-11-19", "2026-11-24"), {});
});

test("alcance diário não soma: só vem de linha agregada", () => {
  const linhas = [dia("2026-11-18", { investimento: 10, alcance: 100 }), dia("2026-11-19", { investimento: 10, alcance: 100 })];
  const b = agregar(linhas, "2026-11-18", "2026-11-19");
  assert.equal(b.investimento, 20);
  assert.equal(b.alcance, 100); // última linha única; o CSV diário nunca grava alcance (ver relatoriosCsv)
});

test("consolidar soma o somável, pondera a parcela e descarta chaves únicas", () => {
  const c = consolidar([
    { investimento: 100, impressoes: 100, parcela_impressoes: 80, alcance: 10 },
    { investimento: 50, impressoes: 300, parcela_impressoes: 40, alcance: 20 },
  ]);
  assert.deepEqual(c, { investimento: 150, impressoes: 400, parcela_impressoes: 50 });
});

test("calcular: razões usam as somas; zero no denominador dá traço; chave ausente é 'faltando'", () => {
  const base = { investimento: 300, cliques: 60, conversoes: 6, impressoes: 3000 };
  assert.deepEqual(calcular(METRICAS.google["CTR"], base), { v: 2, faltando: false });
  assert.deepEqual(calcular(METRICAS.google["Custo por conversão"], base), { v: 50, faltando: false });
  assert.deepEqual(calcular(METRICAS.google["CPM"], base), { v: 100, faltando: false });
  assert.deepEqual(calcular(METRICAS.google["Custo por conversão"], { investimento: 10, conversoes: 0 }), { v: null, faltando: false });
  assert.deepEqual(calcular(METRICAS.meta["Alcance"], base), { v: null, faltando: true });
});

test("custo por seguidor é calculado: investimento / seguidores", () => {
  assert.deepEqual(calcular(METRICAS.meta["Custo por seguidor"], { investimento: 200, seguidores: 40 }), { v: 5, faltando: false });
});

test("formatar usa vírgula, R$ e %", () => {
  assert.equal(formatar(313.15, "brl"), "R$ 313,15");
  assert.equal(formatar(1234567, "int"), "1.234.567");
  assert.equal(formatar(10.1, "pct"), "10,10%");
  assert.equal(formatar(2.5, "dec"), "2,50");
  assert.equal(formatar(null, "int"), "—");
});

test("variação em % inteiro, com sinal; sem base de comparação não aparece", () => {
  assert.equal(variacao(150, 100), 50);
  assert.equal(variacao(50, 100), -50);
  assert.equal(variacao(5, 0), null);
  assert.equal(variacao(5, null), null);
  assert.equal(textoVariacao(13.4), " (+13%)");
  assert.equal(textoVariacao(-0.6), " (-1%)");
  assert.equal(textoVariacao(0.2), " (+0%)");
  assert.equal(textoVariacao(null), "");
});

test("ratear distribui o novo total proporcionalmente e fecha a soma", () => {
  assert.deepEqual(ratear({ a: 3, b: 1 }, 6), { a: 5, b: 1 });
  assert.deepEqual(ratear({ a: 2, b: 2 }, 5), { a: 3, b: 2 });
  assert.deepEqual(ratear({ a: 0, b: 0 }, 6), { a: 6, b: 0 });
  assert.deepEqual(ratear({ a: 5 }, 0), { a: 0 });
  assert.deepEqual(ratear({}, 3), {});
});

test("ajuste substitui o total e tudo que depende dele recalcula", () => {
  const camps = { C1: { investimento: 200, conversoes: 3 }, C2: { investimento: 100, conversoes: 1 } };
  const aj = aplicarAjuste(camps, "conversoes", 8);
  assert.equal(aj.C1.conversoes + aj.C2.conversoes, 8);
  const total = consolidar(Object.values(aj));
  assert.equal(total.conversoes, 8);
  assert.equal(calcular(METRICAS.google["Custo por conversão"], total).v, 300 / 8);
  assert.equal(camps.C1.conversoes, 3); // não muda o original
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/relatoriosCalculo.test.ts`
Expected: FAIL, `Cannot find module './relatoriosCalculo.ts'`.

- [ ] **Step 3: Implementar**

```ts
// src/lib/relatoriosCalculo.ts
// Relatórios semanais: o que cada métrica é e como se calcula. Sem dependências: roda no navegador e no `node --test`.

export type Rede = "meta" | "google" | "tiktok";
export type Formato = "int" | "brl" | "pct" | "dec";
export type Base = Record<string, number>;

export const REDES: Rede[] = ["meta", "google", "tiktok"];
export const NOME_REDE: Record<Rede, string> = { meta: "Meta Ads", google: "Google Ads", tiktok: "TikTok Ads" };
/** Chave do "resultado" de cada plataforma: é ela que o André corrige em "Ajustar números". */
export const RESULTADO: Record<Rede, string> = { google: "conversoes", meta: "resultados", tiktok: "resultados" };

/** soma: soma os dias; pesada: média ponderada por `peso`; unica: não soma (último dia, ou linha de CSV do período fechado). */
export type TipoChave = { tipo: "soma" } | { tipo: "pesada"; peso: string } | { tipo: "unica" };
export const CHAVES: Record<string, TipoChave> = {
  investimento: { tipo: "soma" },
  impressoes: { tipo: "soma" },
  cliques: { tipo: "soma" },
  cliques_link: { tipo: "soma" },
  conversoes: { tipo: "soma" },
  resultados: { tipo: "soma" },
  leads: { tipo: "soma" },
  valor_conversao: { tipo: "soma" },
  parcela_impressoes: { tipo: "pesada", peso: "impressoes" }, // ponytail: ponderar por impressões aproxima a parcela; o exato pede impressões elegíveis
  alcance: { tipo: "unica" },
  frequencia: { tipo: "unica" },
  seguidores: { tipo: "unica" },
  orcamento: { tipo: "unica" },
};

/** Uma métrica ou é lida de uma chave (`chave`) ou é razão `num / den * escala`. */
export interface MetricaDef { fmt: Formato; chave?: string; num?: string; den?: string; escala?: number }
const leia = (chave: string, fmt: Formato = "int"): MetricaDef => ({ fmt, chave });
const razao = (num: string, den: string, fmt: Formato, escala = 1): MetricaDef => ({ fmt, num, den, escala });

const COMUM: Record<string, MetricaDef> = {
  "Investimento": leia("investimento", "brl"),
  "Impressões": leia("impressoes"),
  "CPM": razao("investimento", "impressoes", "brl", 1000),
  "Orçamento": leia("orcamento", "brl"),
  "Valor de conversão": leia("valor_conversao", "brl"),
  "ROAS": razao("valor_conversao", "investimento", "dec"),
};
const REDES_SOCIAIS: Record<string, MetricaDef> = {
  ...COMUM,
  "Resultado": leia("resultados"),
  "Custo por resultado": razao("investimento", "resultados", "brl"),
  "Alcance": leia("alcance"),
  "Frequência": leia("frequencia", "dec"),
  "Seguidores": leia("seguidores"),
  "Custo por seguidor": razao("investimento", "seguidores", "brl"),
};

export const METRICAS: Record<Rede, Record<string, MetricaDef>> = {
  google: {
    ...COMUM,
    "Conversões": leia("conversoes"),
    "Custo por conversão": razao("investimento", "conversoes", "brl"),
    "Taxa de conversão": razao("conversoes", "cliques", "pct", 100),
    "Cliques": leia("cliques"),
    "CPC": razao("investimento", "cliques", "brl"),
    "CTR": razao("cliques", "impressoes", "pct", 100),
    "Parcela de impressões de pesquisa": leia("parcela_impressoes", "pct"),
  },
  meta: {
    ...REDES_SOCIAIS,
    "Leads": leia("leads"),
    "Custo por lead": razao("investimento", "leads", "brl"),
    "Cliques (todos)": leia("cliques"),
    "CPC (todos)": razao("investimento", "cliques", "brl"),
    "CTR (todos)": razao("cliques", "impressoes", "pct", 100),
    "Cliques no link": leia("cliques_link"),
    "CPC (link)": razao("investimento", "cliques_link", "brl"),
    "CTR (link)": razao("cliques_link", "impressoes", "pct", 100),
  },
  tiktok: {
    ...REDES_SOCIAIS,
    "Cliques": leia("cliques"),
    "CPC": razao("investimento", "cliques", "brl"),
    "CTR": razao("cliques", "impressoes", "pct", 100),
  },
};

export interface Linha { data: string; data_fim?: string | null; m: Base }

const agregada = (l: Linha) => !!l.data_fim && l.data_fim !== l.data;

/** Soma as linhas de um período (ISO yyyy-mm-dd, inclusive). Linha agregada (CSV sem dia) só conta se cobre exatamente o período. */
export function agregar(linhas: Linha[], ini: string, fim: string): Base {
  const out: Base = {};
  const pond: Base = {};
  const pesos: Base = {};
  const marca: Record<string, string> = {};
  for (const l of linhas) {
    const agreg = agregada(l);
    if (agreg ? !(l.data === ini && l.data_fim === fim) : l.data < ini || l.data > fim) continue;
    for (const [k, v] of Object.entries(l.m)) {
      const c = CHAVES[k];
      if (!c || typeof v !== "number" || !Number.isFinite(v)) continue;
      if (c.tipo === "soma") out[k] = (out[k] ?? 0) + v;
      else if (c.tipo === "pesada") {
        const p = l.m[c.peso];
        if (typeof p === "number") { pond[k] = (pond[k] ?? 0) + v * p; pesos[k] = (pesos[k] ?? 0) + p; }
      } else {
        const m = agreg ? "9999-99-99" : l.data; // linha de período fechado vence qualquer dia
        if (marca[k] === undefined || m >= marca[k]) { out[k] = v; marca[k] = m; }
      }
    }
  }
  for (const k of Object.keys(pond)) if (pesos[k] > 0) out[k] = pond[k] / pesos[k];
  return out;
}

/** Junta campanhas (ou plataformas): soma o somável, pondera a parcela, descarta o que não soma. */
export function consolidar(bases: Base[]): Base {
  const out: Base = {};
  const pond: Base = {};
  const pesos: Base = {};
  for (const b of bases) {
    for (const [k, v] of Object.entries(b)) {
      const c = CHAVES[k];
      if (!c) continue;
      if (c.tipo === "soma") out[k] = (out[k] ?? 0) + v;
      else if (c.tipo === "pesada") {
        const p = b[c.peso];
        if (p !== undefined) { pond[k] = (pond[k] ?? 0) + v * p; pesos[k] = (pesos[k] ?? 0) + p; }
      }
    }
  }
  for (const k of Object.keys(pond)) if (pesos[k] > 0) out[k] = pond[k] / pesos[k];
  return out;
}

export function calcular(def: MetricaDef, base: Base): { v: number | null; faltando: boolean } {
  if (def.chave) {
    const v = base[def.chave];
    return v === undefined ? { v: null, faltando: true } : { v, faltando: false };
  }
  const n = base[def.num!];
  const d = base[def.den!];
  if (n === undefined || d === undefined) return { v: null, faltando: true };
  if (d === 0) return { v: null, faltando: false };
  return { v: (n / d) * (def.escala ?? 1), faltando: false };
}

const nf = (casas: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
export function formatar(v: number | null, fmt: Formato): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (fmt === "int") return nf(0).format(v);
  if (fmt === "brl") return `R$ ${nf(2).format(v)}`;
  if (fmt === "pct") return `${nf(2).format(v)}%`;
  return nf(2).format(v);
}

export function variacao(atual: number | null, anterior: number | null): number | null {
  if (atual === null || anterior === null || anterior === 0) return null;
  return ((atual - anterior) / Math.abs(anterior)) * 100;
}
export function textoVariacao(p: number | null): string {
  if (p === null) return "";
  const r = Math.round(Math.abs(p));
  return ` (${p < 0 && r > 0 ? "-" : "+"}${r}%)`;
}

/** Reparte `novo` entre as campanhas na proporção do que cada uma tinha (maior resto fecha a soma). Tudo zerado: vai para a primeira. */
export function ratear(orig: Record<string, number>, novo: number): Record<string, number> {
  const nomes = Object.keys(orig);
  if (!nomes.length) return {};
  const alvo = Math.max(0, Math.round(novo));
  const total = nomes.reduce((s, n) => s + orig[n], 0);
  if (total <= 0) return Object.fromEntries(nomes.map((n, i) => [n, i === 0 ? alvo : 0]));
  const exato = nomes.map((n) => (orig[n] / total) * alvo);
  const base = exato.map(Math.floor);
  let resto = alvo - base.reduce((a, b) => a + b, 0);
  const ordem = exato.map((x, i): [number, number] => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of ordem) {
    if (resto <= 0) break;
    base[i]++;
    resto--;
  }
  return Object.fromEntries(nomes.map((n, i) => [n, base[i]]));
}

/** "Ajustar números": o valor do André substitui o original. Quem chama ordena as campanhas por investimento (a primeira recebe tudo se o original for zero). */
export function aplicarAjuste(camps: Record<string, Base>, chave: string, novo: number): Record<string, Base> {
  const rateio = ratear(Object.fromEntries(Object.entries(camps).map(([n, b]) => [n, b[chave] ?? 0])), novo);
  return Object.fromEntries(Object.entries(camps).map(([n, b]) => [n, { ...b, [chave]: rateio[n] }]));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test src/lib/relatoriosCalculo.test.ts`
Expected: PASS, 12 testes.

- [ ] **Step 5: Commit**

```bash
git add src/lib/relatoriosCalculo.ts src/lib/relatoriosCalculo.test.ts
git commit -m "feat(relatorios): calculo das metricas, agregacao, variacao e ajuste de numeros"
```

---

### Task 3: Períodos e comparativos

**Files:**
- Create: `src/lib/relatoriosPeriodo.ts`
- Test: `src/lib/relatoriosPeriodo.test.ts`

**Interfaces:**
- Produces (Tarefas 10 e 11): `ATALHOS`, `type Atalho`, `MODOS`, `type Modo`, `hojeSP(): string`, `addDias(s, n)`, `addMeses(s, n)`, `diasEntre(ini, fim)`, `intervaloAtalho(a: Atalho, hoje: string): [string, string]`, `comparativo(ini, fim, modo: Modo, custom?: [string, string]): [string, string]`, `segundaDe(s: string): string`, `dd(s: string): string` (`"2026-11-24"` → `"24/11"`).

- [ ] **Step 1: Teste que falha**

```ts
// src/lib/relatoriosPeriodo.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { addMeses, comparativo, dd, intervaloAtalho, segundaDe } from "./relatoriosPeriodo.ts";

const HOJE = "2026-11-24"; // terça

test("atalhos", () => {
  assert.deepEqual(intervaloAtalho("Hoje", HOJE), [HOJE, HOJE]);
  assert.deepEqual(intervaloAtalho("Ontem", HOJE), ["2026-11-23", "2026-11-23"]);
  assert.deepEqual(intervaloAtalho("Hoje e ontem", HOJE), ["2026-11-23", HOJE]);
  assert.deepEqual(intervaloAtalho("Últimos 7 dias", HOJE), ["2026-11-18", HOJE]);
  assert.deepEqual(intervaloAtalho("Últimos 30 dias", HOJE), ["2026-10-26", HOJE]);
  assert.deepEqual(intervaloAtalho("Este mês", HOJE), ["2026-11-01", HOJE]);
  assert.deepEqual(intervaloAtalho("Mês passado", HOJE), ["2026-10-01", "2026-10-31"]);
  assert.deepEqual(intervaloAtalho("Mês passado", "2026-01-15"), ["2025-12-01", "2025-12-31"]);
});

test("comparativos", () => {
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Período anterior equivalente"), ["2026-11-11", "2026-11-17"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Semana anterior"), ["2026-11-11", "2026-11-17"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Mês anterior"), ["2026-10-18", "2026-10-24"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Escolher datas", ["2026-11-01", "2026-11-07"]), ["2026-11-01", "2026-11-07"]);
  assert.deepEqual(comparativo("2026-11-18", "2026-11-24", "Escolher datas"), ["2026-11-11", "2026-11-17"]); // sem datas cai no equivalente
});

test("mês anterior respeita o fim do mês", () => {
  assert.equal(addMeses("2026-03-31", -1), "2026-02-28");
  assert.equal(addMeses("2026-01-31", -2), "2025-11-30");
});

test("segunda-feira da semana", () => {
  assert.equal(segundaDe("2026-11-24"), "2026-11-23"); // terça
  assert.equal(segundaDe("2026-11-23"), "2026-11-23"); // segunda
  assert.equal(segundaDe("2026-11-29"), "2026-11-23"); // domingo
});

test("dd", () => assert.equal(dd("2026-11-24"), "24/11"));
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/relatoriosPeriodo.test.ts`
Expected: FAIL, módulo não existe.

- [ ] **Step 3: Implementar**

```ts
// src/lib/relatoriosPeriodo.ts
// Datas dos relatórios: sempre texto ISO (yyyy-mm-dd), contas em UTC para não escorregar um dia por fuso.

const ms = (s: string) => Date.parse(`${s}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
export const addDias = (s: string, n: number) => iso(ms(s) + n * 86400000);
export const diasEntre = (ini: string, fim: string) => Math.round((ms(fim) - ms(ini)) / 86400000) + 1;
export const dd = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

export function addMeses(s: string, n: number): string {
  const [a, m, d] = s.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return iso(+alvo);
}

/** Segunda-feira da semana de `s` (a semana vai de segunda a domingo). */
export function segundaDe(s: string): string {
  const dow = new Date(ms(s)).getUTCDay(); // 0 domingo
  return addDias(s, -((dow + 6) % 7));
}

export const ATALHOS = ["Hoje", "Ontem", "Hoje e ontem", "Últimos 7 dias", "Últimos 30 dias", "Este mês", "Mês passado"] as const;
export type Atalho = (typeof ATALHOS)[number];

export function intervaloAtalho(a: Atalho, hoje: string): [string, string] {
  const mes = `${hoje.slice(0, 8)}01`;
  switch (a) {
    case "Hoje": return [hoje, hoje];
    case "Ontem": return [addDias(hoje, -1), addDias(hoje, -1)];
    case "Hoje e ontem": return [addDias(hoje, -1), hoje];
    case "Últimos 7 dias": return [addDias(hoje, -6), hoje];
    case "Últimos 30 dias": return [addDias(hoje, -29), hoje];
    case "Este mês": return [mes, hoje];
    case "Mês passado": return [addMeses(mes, -1), addDias(mes, -1)];
  }
}

export const MODOS = ["Período anterior equivalente", "Semana anterior", "Mês anterior", "Escolher datas"] as const;
export type Modo = (typeof MODOS)[number];

export function comparativo(ini: string, fim: string, modo: Modo, custom?: [string, string]): [string, string] {
  if (modo === "Escolher datas" && custom) return custom;
  if (modo === "Semana anterior") return [addDias(ini, -7), addDias(fim, -7)];
  if (modo === "Mês anterior") return [addMeses(ini, -1), addMeses(fim, -1)];
  const n = diasEntre(ini, fim);
  return [addDias(ini, -n), addDias(ini, -1)];
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test src/lib/relatoriosPeriodo.test.ts`
Expected: PASS, 5 testes.

- [ ] **Step 5: Commit**

```bash
git add src/lib/relatoriosPeriodo.ts src/lib/relatoriosPeriodo.test.ts
git commit -m "feat(relatorios): atalhos de data, comparativos e semana"
```

---

### Task 4: Leitura do CSV do Meta e do TikTok

**Files:**
- Modify: `src/lib/csv.ts` (separador opcional)
- Modify: `src/lib/csv.test.ts` (um teste novo)
- Create: `src/lib/relatoriosCsv.ts`
- Test: `src/lib/relatoriosCsv.test.ts`

**Interfaces:**
- Consumes: `lerCsv` de `./csv.ts`; `CHAVES`, `Base` de `./relatoriosCalculo.ts`.
- Produces (Tarefa 12): `interface LinhaImport { campanha: string; data: string; data_fim: string | null; m: Base }`, `interface ResultadoCsv { linhas: LinhaImport[]; lidas: string[]; ignoradas: string[] }`, `lerCsvRelatorio(texto: string, rede: "meta" | "tiktok", periodo?: [string, string]): ResultadoCsv`, `numero(s: string): number | null`. `data_fim` é `null` nas linhas com dia (diárias) e preenchido nas de período fechado.

- [ ] **Step 1: Teste do separador em `csv.test.ts`** (acrescentar no fim do arquivo)

```ts
test("separador ponto e vírgula", () => {
  assert.deepEqual(lerCsv('a;"b;c"\n1,5;2', ";"), [["a", "b;c"], ["1,5", "2"]]);
});
```

- [ ] **Step 2: Ajustar `lerCsv`** — assinatura e a comparação da vírgula:

```ts
export function lerCsv(texto: string, sep = ","): string[][] {
```
e trocar `else if (c === ",")` por `else if (c === sep)`.

Run: `node --test src/lib/csv.test.ts` → PASS (4 testes).

- [ ] **Step 3: Testes de `relatoriosCsv` (falham)**

```ts
// src/lib/relatoriosCsv.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { lerCsvRelatorio, numero } from "./relatoriosCsv.ts";

test("numero: formatos brasileiro e americano", () => {
  assert.equal(numero("R$ 1.234,56"), 1234.56);
  assert.equal(numero("313.15"), 313.15);
  assert.equal(numero("1.234"), 1234); // milhar sem decimais
  assert.equal(numero("10,10%"), 10.1);
  assert.equal(numero(""), null);
  assert.equal(numero("-"), null);
});

const META_DIARIO = [
  "Dia,Nome da campanha,Valor usado (BRL),Impressões,Alcance,Cliques no link,Resultados,Coluna estranha",
  "2026-11-18,Leads A,100.50,1000,800,20,3,x",
  "2026-11-19,Leads A,50,500,400,10,1,x",
  "2026-11-19,,9,9,9,9,9,x",
  "2026-11-19,Total,9,9,9,9,9,x",
].join("\n");

test("Meta com coluna de dia: linhas diárias, sem alcance (não soma), lê só o que tem alias", () => {
  const r = lerCsvRelatorio(META_DIARIO, "meta");
  assert.equal(r.linhas.length, 2);
  assert.deepEqual(r.linhas[0], { campanha: "Leads A", data: "2026-11-18", data_fim: null, m: { investimento: 100.5, impressoes: 1000, cliques_link: 20, resultados: 3 } });
  assert.deepEqual(r.ignoradas, ["Coluna estranha"]);
  assert.ok(!r.lidas.includes("alcance") === false); // alcance foi lido do arquivo, mas descartado das linhas diárias
});

test("CSV sem coluna de dia pede o período e guarda linha de período fechado (com alcance)", () => {
  const csv = "Nome da campanha;Valor usado (BRL);Alcance;Frequência\nLeads A;\"1.000,50\";5000;1,4\n";
  assert.throws(() => lerCsvRelatorio(csv, "meta"), /período/);
  const r = lerCsvRelatorio(csv, "meta", ["2026-11-18", "2026-11-24"]);
  assert.deepEqual(r.linhas, [{ campanha: "Leads A", data: "2026-11-18", data_fim: "2026-11-24", m: { investimento: 1000.5, alcance: 5000, frequencia: 1.4 } }]);
});

test("linhas repetidas da mesma campanha e dia (conjuntos) são somadas", () => {
  const csv = "Dia,Nome da campanha,Valor usado (BRL),Resultados\n2026-11-18,A,10,1\n2026-11-18,A,5,2\n";
  assert.deepEqual(lerCsvRelatorio(csv, "meta").linhas[0].m, { investimento: 15, resultados: 3 });
});

test("TikTok em inglês e data brasileira", () => {
  const csv = "By Day,Campaign name,Cost,Impressions,Clicks,Results\n18/11/2026,T1,20,2000,40,2\n";
  const r = lerCsvRelatorio(csv, "tiktok");
  assert.deepEqual(r.linhas[0], { campanha: "T1", data: "2026-11-18", data_fim: null, m: { investimento: 20, impressoes: 2000, cliques: 40, resultados: 2 } });
});

test("sem coluna de campanha dá erro claro", () => {
  assert.throws(() => lerCsvRelatorio("Dia,Valor usado\n2026-11-18,1", "meta"), /campanha/);
});
```

- [ ] **Step 4: Rodar e ver falhar**

Run: `node --test src/lib/relatoriosCsv.test.ts`
Expected: FAIL, módulo não existe.

- [ ] **Step 5: Implementar**

```ts
// src/lib/relatoriosCsv.ts
// CSV exportado do Meta Ads e do TikTok Ads → linhas de métricas. Só lê as colunas conhecidas (ALIASES).
// ponytail: os nomes de coluna abaixo vêm do que as plataformas costumam exportar; conferir com um CSV real de cada
// (item 2 de "A confirmar" da spec) e acrescentar aliases aqui, é só uma lista.
import { lerCsv } from "./csv.ts";
import { CHAVES, type Base } from "./relatoriosCalculo.ts";

export interface LinhaImport { campanha: string; data: string; data_fim: string | null; m: Base }
export interface ResultadoCsv { linhas: LinhaImport[]; lidas: string[]; ignoradas: string[] }

export const ALIASES: Record<"meta" | "tiktok", Record<string, string[]>> = {
  meta: {
    campanha: ["nome da campanha", "campanha"],
    data: ["dia", "data"],
    investimento: ["valor usado (brl)", "valor usado", "valor gasto", "investimento"],
    impressoes: ["impressoes"],
    alcance: ["alcance"],
    frequencia: ["frequencia"],
    cliques: ["cliques (todos)"],
    cliques_link: ["cliques no link"],
    resultados: ["resultados"],
    leads: ["leads"],
    seguidores: ["seguidores", "novos seguidores"],
    orcamento: ["orcamento", "orcamento do conjunto de anuncios"],
  },
  tiktok: {
    campanha: ["campaign name", "nome da campanha"],
    data: ["by day", "date", "dia", "data"],
    investimento: ["cost", "custo", "gasto"],
    impressoes: ["impressions", "impressoes"],
    alcance: ["reach", "alcance"],
    frequencia: ["frequency", "frequencia"],
    cliques: ["clicks", "cliques"],
    resultados: ["results", "resultados", "conversions", "conversoes"],
    seguidores: ["new followers", "seguidores"],
    orcamento: ["budget", "orcamento"],
  },
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function numero(s: string): number | null {
  const t = s.replace(/[R$%\s]/g, "");
  if (!t || t === "-") return null;
  let n: number;
  if (t.includes(",")) n = Number(t.replace(/\./g, "").replace(",", "."));
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) n = Number(t.replace(/\./g, "")); // 1.234 = milhar
  else n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function dataIso(s: string): string | null {
  const t = s.trim();
  const a = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (a) return `${a[1]}-${a[2]}-${a[3]}`;
  const b = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return b ? `${b[3]}-${b[2]}-${b[1]}` : null;
}

const SO_PERIODO_FECHADO = ["alcance", "frequencia", "seguidores"]; // não somam dia a dia

export function lerCsvRelatorio(texto: string, rede: "meta" | "tiktok", periodo?: [string, string]): ResultadoCsv {
  const primeira = texto.split(/\r?\n/, 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) > (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  const [cab, ...corpo] = lerCsv(texto, sep);
  if (!cab) throw new Error("CSV vazio.");
  const cabN = cab.map(norm);
  const mapa = ALIASES[rede];
  const achar = (nomes: string[]) => cabN.findIndex((c) => nomes.includes(c));
  const iCamp = achar(mapa.campanha);
  const iData = achar(mapa.data);
  if (iCamp < 0) throw new Error("Não achei a coluna da campanha no CSV.");
  if (iData < 0 && !periodo) throw new Error("O CSV não tem coluna de dia: informe o período do CSV.");
  const colunas = Object.keys(mapa)
    .filter((k) => k !== "campanha" && k !== "data")
    .map((k) => [k, achar(mapa[k])] as const)
    .filter(([, i]) => i >= 0);

  const porChave = new Map<string, LinhaImport>();
  for (const r of corpo) {
    const campanha = (r[iCamp] ?? "").trim();
    if (!campanha || norm(campanha) === "total") continue;
    let data: string;
    let data_fim: string | null = null;
    if (iData >= 0) {
      const d = dataIso(r[iData] ?? "");
      if (!d) continue;
      data = d;
    } else {
      [data, data_fim] = periodo!;
    }
    const m: Base = {};
    for (const [k, i] of colunas) {
      if (iData >= 0 && SO_PERIODO_FECHADO.includes(k)) continue;
      const n = numero(r[i] ?? "");
      if (n !== null) m[k] = n;
    }
    const id = `${campanha}|${data}|${data_fim}`;
    const antes = porChave.get(id);
    if (!antes) { porChave.set(id, { campanha, data, data_fim, m }); continue; }
    for (const [k, v] of Object.entries(m)) antes.m[k] = CHAVES[k]?.tipo === "soma" ? (antes.m[k] ?? 0) + v : v;
  }
  const usadas = new Set(colunas.map(([, i]) => i));
  return {
    linhas: [...porChave.values()],
    lidas: colunas.map(([k]) => k),
    ignoradas: cab.filter((_, i) => i !== iCamp && i !== iData && !usadas.has(i)),
  };
}
```

- [ ] **Step 6: Corrigir o teste que checa `lidas`** — a linha `assert.ok(!r.lidas.includes("alcance") === false)` é confusa; trocar por `assert.ok(r.lidas.includes("alcance"));` (o alcance é lido, só não vai para linhas diárias).

- [ ] **Step 7: Rodar e ver passar**

Run: `node --test src/lib/csv.test.ts src/lib/relatoriosCsv.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/lib/csv.ts src/lib/csv.test.ts src/lib/relatoriosCsv.ts src/lib/relatoriosCsv.test.ts
git commit -m "feat(relatorios): leitura de CSV do Meta e do TikTok"
```

---

### Task 5: Texto do relatório

**Files:**
- Create: `src/lib/relatoriosFormato.ts`
- Test: `src/lib/relatoriosFormato.test.ts`

**Interfaces:**
- Consumes: Tarefa 2 (`METRICAS`, `NOME_REDE`, `RESULTADO`, `calcular`, `consolidar`, `formatar`, `variacao`, `textoVariacao`, tipos) e Tarefa 3 (`dd`).
- Produces (Tarefa 11): `interface CampanhaRel { nome: string; atual: Base; anterior: Base | null }`, `interface PlataformaRel { rede: Rede; metricas: string[]; campanhas: CampanhaRel[] }`, `interface EntradaRelatorio { cliente: string; ini: string; fim: string; compIni: string; compFim: string; plataformas: PlataformaRel[]; semana: string; acoes: string[] }`, `gerarRelatorio(e: EntradaRelatorio): string`.

- [ ] **Step 1: Teste golden (falha)**

```ts
// src/lib/relatoriosFormato.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { gerarRelatorio } from "./relatoriosFormato.ts";

const base = {
  cliente: "Cliente Teste", ini: "2026-11-18", fim: "2026-11-24", compIni: "2026-11-11", compFim: "2026-11-17",
  semana: "Saldo reposto na terça", acoes: ["Repor saldo do Google"],
};

test("relatório do Google com uma campanha, análise, resumo, contexto e ações", () => {
  const texto = gerarRelatorio({
    ...base,
    plataformas: [{
      rede: "google",
      metricas: ["Investimento", "Cliques", "Conversões", "Custo por conversão"],
      campanhas: [{ nome: "C01", atual: { investimento: 300, cliques: 60, conversoes: 6 }, anterior: { investimento: 200, cliques: 50, conversoes: 3 } }],
    }],
  });
  assert.equal(texto, `📊 Cliente Teste – Relatório Semanal
📆 18/11 a 24/11
📍 Google Ads
🔁 Comparativo com 11/11 a 17/11

——————————

🟢 GOOGLE ADS

🔹 C01
Investimento: R$ 300,00 (+50%)
Cliques: 60 (+20%)
Conversões: 6 (+100%)
Custo por conversão: R$ 50,00 (-25%)

📌 Análise
- 6 resultados no período (+100%), com custo por resultado de R$ 50,00 (-25%)

——————————

🎯 Resumo Estratégico
- Investimento total de R$ 300,00 em Google (+50%)
- 6 resultados no total (+100%), custo médio de R$ 50,00 por resultado (-25%)

🗒️ Contexto da semana
- Saldo reposto na terça

🧭 Recomendações e Próximos Passos
- Repor saldo do Google`);
});

test("duas plataformas: um bloco por campanha, nada soma entre campanhas, resumo soma tudo", () => {
  const texto = gerarRelatorio({
    ...base, semana: "", acoes: [],
    plataformas: [
      { rede: "google", metricas: ["Investimento"], campanhas: [
        { nome: "G1", atual: { investimento: 100, conversoes: 2 }, anterior: null },
        { nome: "G2", atual: { investimento: 50, conversoes: 1 }, anterior: null },
      ] },
      { rede: "meta", metricas: ["Investimento", "Alcance", "Resultado"], campanhas: [
        { nome: "M1", atual: { investimento: 150, resultados: 3 }, anterior: null },
      ] },
    ],
  });
  assert.match(texto, /📍 Google Ads e Meta Ads/);
  assert.match(texto, /🔹 G1\nInvestimento: R\$ 100,00\n/);
  assert.match(texto, /🔹 G2\nInvestimento: R\$ 50,00\n/);
  assert.match(texto, /Alcance: não veio no CSV\nResultado: 3\n/);
  assert.match(texto, /- Investimento total de R\$ 300,00 entre Google e Meta\n/);
  assert.match(texto, /- 6 resultados no total, custo médio de R\$ 50,00 por resultado/);
  assert.doesNotMatch(texto, /Contexto da semana|Recomendações/); // vazios não aparecem
});

test("plural e métrica desconhecida do template", () => {
  const texto = gerarRelatorio({
    ...base, semana: "", acoes: [],
    plataformas: [{ rede: "google", metricas: ["Métrica que não existe"], campanhas: [{ nome: "C", atual: { investimento: 10, conversoes: 1 }, anterior: null }] }],
  });
  assert.match(texto, /Métrica que não existe: sem dado/);
  assert.match(texto, /- 1 resultado no período, com custo por resultado de R\$ 10,00/);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/relatoriosFormato.test.ts`
Expected: FAIL, módulo não existe.

- [ ] **Step 3: Implementar**

```ts
// src/lib/relatoriosFormato.ts
// Monta o texto do relatório (formato do protótipo aprovado em 24/11/2026). Um bloco por campanha em cada plataforma.
import {
  METRICAS, NOME_REDE, RESULTADO, calcular, consolidar, formatar, textoVariacao, variacao, type Base, type Rede,
} from "./relatoriosCalculo.ts";
import { dd } from "./relatoriosPeriodo.ts";

export interface CampanhaRel { nome: string; atual: Base; anterior: Base | null }
export interface PlataformaRel { rede: Rede; metricas: string[]; campanhas: CampanhaRel[] }
export interface EntradaRelatorio {
  cliente: string; ini: string; fim: string; compIni: string; compFim: string;
  plataformas: PlataformaRel[]; semana: string; acoes: string[];
}

const ICONE: Record<Rede, string> = { google: "🟢", meta: "🔵", tiktok: "⚫" };
const CURTO: Record<Rede, string> = { google: "Google", meta: "Meta", tiktok: "TikTok" };
const SEP = "——————————";

const lista = (itens: string[]) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`);
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);
const num = (n: number) => formatar(n, "int");
const brl = (n: number) => formatar(n, "brl");
const bullets = (t: string) =>
  t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((s) => `- ${s.replace(/^[-•]\s*/, "")}`);

function linhaMetrica(rede: Rede, nome: string, atual: Base, anterior: Base | null): string {
  const def = METRICAS[rede][nome];
  if (!def) return `${nome}: sem dado`;
  const a = calcular(def, atual);
  if (a.faltando) return `${nome}: ${rede === "google" ? "sem dado" : "não veio no CSV"}`;
  const b = anterior ? calcular(def, anterior) : null;
  return `${nome}: ${formatar(a.v, def.fmt)}${textoVariacao(variacao(a.v, b && !b.faltando ? b.v : null))}`;
}

const consAnterior = (cs: CampanhaRel[]): Base | null => {
  const ant = cs.map((c) => c.anterior).filter((b): b is Base => !!b);
  return ant.length ? consolidar(ant) : null;
};

function analise(p: PlataformaRel): string | null {
  const atual = consolidar(p.campanhas.map((c) => c.atual));
  const ant = consAnterior(p.campanhas);
  const chave = RESULTADO[p.rede];
  const res = atual[chave];
  if (res === undefined) return null;
  if (res === 0) return "- Nenhum resultado no período";
  const custo = atual.investimento !== undefined ? atual.investimento / res : null;
  const custoAnt = ant && ant[chave] ? (ant.investimento ?? NaN) / ant[chave] : null;
  const vRes = textoVariacao(variacao(res, ant?.[chave] ?? null));
  const vCusto = custo === null ? "" : textoVariacao(variacao(custo, custoAnt !== null && Number.isFinite(custoAnt) ? custoAnt : null));
  return `- ${num(res)} ${plural(res, "resultado", "resultados")} no período${vRes}${custo === null ? "" : `, com custo por resultado de ${brl(custo)}${vCusto}`}`;
}

export function gerarRelatorio(e: EntradaRelatorio): string {
  const nomes = e.plataformas.map((p) => NOME_REDE[p.rede]);
  const out: string[] = [
    `📊 ${e.cliente} – Relatório Semanal`,
    `📆 ${dd(e.ini)} a ${dd(e.fim)}`,
    `📍 ${lista(nomes)}`,
    `🔁 Comparativo com ${dd(e.compIni)} a ${dd(e.compFim)}`,
    "",
    SEP,
    "",
  ];

  for (const p of e.plataformas) {
    out.push(`${ICONE[p.rede]} ${NOME_REDE[p.rede].toUpperCase()}`, "");
    for (const c of p.campanhas) {
      out.push(`🔹 ${c.nome}`);
      for (const m of p.metricas) out.push(linhaMetrica(p.rede, m, c.atual, c.anterior));
      out.push("");
    }
    const a = analise(p);
    if (a) out.push("📌 Análise", a, "");
    out.push(SEP, "");
  }

  // Resumo: soma só o somável das plataformas; taxas recalculadas a partir das somas
  const inv = e.plataformas.reduce((s, p) => s + (consolidar(p.campanhas.map((c) => c.atual)).investimento ?? 0), 0);
  const antes = e.plataformas.map((p) => consAnterior(p.campanhas));
  const temAnt = antes.every((b) => b !== null);
  const invAnt = temAnt ? antes.reduce((s, b) => s + (b!.investimento ?? 0), 0) : null;
  const res = e.plataformas.reduce((s, p) => s + (consolidar(p.campanhas.map((c) => c.atual))[RESULTADO[p.rede]] ?? 0), 0);
  const resAnt = temAnt ? e.plataformas.reduce((s, p, i) => s + (antes[i]![RESULTADO[p.rede]] ?? 0), 0) : null;
  const curtos = e.plataformas.map((p) => CURTO[p.rede]);
  out.push("🎯 Resumo Estratégico");
  out.push(`- Investimento total de ${brl(inv)} ${e.plataformas.length > 1 ? "entre" : "em"} ${lista(curtos)}${textoVariacao(variacao(inv, invAnt))}`);
  if (res > 0) {
    const custo = inv / res;
    const custoAnt = resAnt && invAnt !== null ? invAnt / resAnt : null;
    out.push(`- ${num(res)} ${plural(res, "resultado", "resultados")} no total${textoVariacao(variacao(res, resAnt))}, custo médio de ${brl(custo)} por resultado${textoVariacao(variacao(custo, custoAnt))}`);
  }

  const contexto = bullets(e.semana);
  if (contexto.length) out.push("", "🗒️ Contexto da semana", ...contexto);
  const acoes = e.acoes.map((a) => a.trim()).filter(Boolean).map((a) => `- ${a}`);
  if (acoes.length) out.push("", "🧭 Recomendações e Próximos Passos", ...acoes);
  return out.join("\n");
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test src/lib/relatoriosFormato.test.ts`
Expected: PASS, 3 testes. Se alguma linha do golden não bater por espaço ou emoji, ajustar o **código** só se o formato do protótipo exigir; o golden é o contrato.

- [ ] **Step 5: Conferir com os 4 modelos reais do André (passo manual, obrigatório antes de dar a Fase 1 como pronta)**

Pedir ao André os 4 modelos de relatório e o "Prompt Upload de Relatórios no Obsidian". Comparar linha a linha com o golden (emojis, separadores, nomes de seção, ordem). Divergência: ajustar `relatoriosFormato.ts` **e** o golden juntos, rodar o teste, commitar à parte (`fix(relatorios): formato conforme modelos do André`).

- [ ] **Step 6: Commit**

```bash
git add src/lib/relatoriosFormato.ts src/lib/relatoriosFormato.test.ts
git commit -m "feat(relatorios): gerador do texto do relatorio"
```

---

### Task 6: Edge function `relatorios-ingest`

**Files:**
- Create: `supabase/functions/relatorios-ingest/validar.ts`
- Create: `supabase/functions/relatorios-ingest/validar.test.ts`
- Create: `supabase/functions/relatorios-ingest/index.ts`
- Modify: `supabase/config.toml` (bloco `[functions.relatorios-ingest]`, `verify_jwt = false`, junto do `[functions.radar]`)

**Interfaces:**
- Consumes: `iguais` de `../_comum/acesso.ts`; tabelas da Tarefa 1.
- Produces (Tarefa 7): `POST {url}/functions/v1/relatorios-ingest`, header `x-relatorios-key`, corpo `{ conta_id: "123-456-7890", conta_nome: string, login: string, linhas: [{ campanha: string, data: "yyyy-mm-dd", m: { investimento, impressoes, cliques, conversoes, valor_conversao, parcela_impressoes?, orcamento? } }] }`. Resposta `{ ok: true, conta_id, linhas: n }` ou `{ ok: false, erro }`.

- [ ] **Step 1: Teste do validador (falha)**

```ts
// supabase/functions/relatorios-ingest/validar.test.ts  (rodar com: node --test supabase/functions/relatorios-ingest/validar.test.ts)
import test from "node:test";
import assert from "node:assert/strict";
import { validarEnvio } from "./validar.ts";

const ok = { conta_id: "798-200-8709", conta_nome: "Dr Rogerio Morale", login: "contato@andrelopes.digital",
  linhas: [{ campanha: "C01", data: "2026-11-20", m: { investimento: 10.5, cliques: 3 } }] };

test("envio válido passa", () => {
  const r = validarEnvio(ok);
  assert.equal(r.ok, true);
});
test("conta_id fora do padrão", () => assert.equal(validarEnvio({ ...ok, conta_id: "abc" }).ok, false));
test("data inválida", () => assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "20/11/2026", m: {} }] }).ok, false));
test("métrica desconhecida ou negativa", () => {
  assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "2026-11-20", m: { x: 1 } }] }).ok, false);
  assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "2026-11-20", m: { cliques: -1 } }] }).ok, false);
  assert.equal(validarEnvio({ ...ok, linhas: [{ campanha: "C", data: "2026-11-20", m: { cliques: "3" } }] }).ok, false);
});
test("limite de linhas e corpo que não é objeto", () => {
  assert.equal(validarEnvio({ ...ok, linhas: Array(5001).fill(ok.linhas[0]) }).ok, false);
  assert.equal(validarEnvio(null).ok, false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test supabase/functions/relatorios-ingest/validar.test.ts`
Expected: FAIL, módulo não existe.

- [ ] **Step 3: Implementar `validar.ts`**

```ts
// supabase/functions/relatorios-ingest/validar.ts
// ponytail: lista repetida de src/lib/relatoriosCalculo.ts (CHAVES do Google); manter junto.
const PERMITIDAS = ["investimento", "impressoes", "cliques", "conversoes", "valor_conversao", "parcela_impressoes", "orcamento"];

export interface Envio {
  conta_id: string; conta_nome: string; login: string;
  linhas: { campanha: string; data: string; m: Record<string, number> }[];
}
type Res = { ok: true; envio: Envio } | { ok: false; erro: string };
const falha = (erro: string): Res => ({ ok: false, erro });

export function validarEnvio(corpo: unknown): Res {
  if (!corpo || typeof corpo !== "object") return falha("corpo inválido");
  const c = corpo as Record<string, unknown>;
  if (typeof c.conta_id !== "string" || !/^(\d{3}-\d{3}-\d{4}|\d{10})$/.test(c.conta_id)) return falha("conta_id inválido");
  if (typeof c.conta_nome !== "string" || !c.conta_nome.trim() || c.conta_nome.length > 200) return falha("conta_nome inválido");
  if (typeof c.login !== "string" || c.login.length > 200) return falha("login inválido");
  if (!Array.isArray(c.linhas) || c.linhas.length > 5000) return falha("linhas inválidas (máximo 5000)");
  for (const l of c.linhas as Record<string, unknown>[]) {
    if (!l || typeof l.campanha !== "string" || !l.campanha.trim() || l.campanha.length > 200) return falha("campanha inválida");
    if (typeof l.data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(l.data) || Number.isNaN(Date.parse(l.data))) return falha("data inválida");
    if (!l.m || typeof l.m !== "object") return falha("métricas inválidas");
    for (const [k, v] of Object.entries(l.m as Record<string, unknown>)) {
      if (!PERMITIDAS.includes(k)) return falha(`métrica desconhecida: ${k}`);
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return falha(`valor inválido em ${k}`);
    }
  }
  return { ok: true, envio: c as unknown as Envio };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test supabase/functions/relatorios-ingest/validar.test.ts`
Expected: PASS, 5 testes.

- [ ] **Step 5: Implementar `index.ts`**

```ts
// supabase/functions/relatorios-ingest/index.ts
// Recebe as linhas campanha x dia do Google Ads Script (uma conta por chamada). O navegador não chama esta função.
// Chave no header x-relatorios-key (secret RELATORIOS_INGEST_KEY, mínimo 32 caracteres).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.21.0";
import { iguais } from "../_comum/acesso.ts";
import { validarEnvio } from "./validar.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, erro: "use POST" });
  const chave = Deno.env.get("RELATORIOS_INGEST_KEY") ?? "";
  const enviada = req.headers.get("x-relatorios-key") ?? "";
  if (chave.length < 32 || !iguais(enviada, chave)) return json(401, { ok: false, erro: "chave" });

  const texto = await req.text();
  if (texto.length > 2_000_000) return json(413, { ok: false, erro: "corpo grande demais" });
  let corpo: unknown;
  try { corpo = JSON.parse(texto); } catch { return json(400, { ok: false, erro: "JSON inválido" }); }
  const v = validarEnvio(corpo);
  if (!v.ok) return json(400, { ok: false, erro: v.erro });
  const { envio } = v;

  // Conta nova nasce sem cliente; conta existente mantém o cliente ligado (o upsert só toca estas colunas).
  const conta = await sb.from("relatorios_contas")
    .upsert({ plataforma: "google", conta_id: envio.conta_id, conta_nome: envio.conta_nome, grupo: envio.login, ultimo_envio: new Date().toISOString() },
      { onConflict: "plataforma,conta_id" })
    .select("id").single();
  if (conta.error) return json(500, { ok: false, erro: conta.error.message });

  const agora = new Date().toISOString();
  const rows = envio.linhas.map((l) => ({ conta: conta.data.id, campanha: l.campanha, data: l.data, data_fim: l.data, m: l.m, atualizado_em: agora }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from("relatorios_metricas_dia").upsert(rows.slice(i, i + 500), { onConflict: "conta,campanha,data,data_fim" });
    if (error) return json(500, { ok: false, erro: error.message });
  }
  return json(200, { ok: true, conta_id: envio.conta_id, linhas: rows.length });
});
```

- [ ] **Step 6: `config.toml`** — abaixo de `[functions.radar]` acrescentar:

```toml
[functions.relatorios-ingest]
verify_jwt = false
```

- [ ] **Step 7: Criar a chave, o secret e publicar**

Gerar a chave sozinho (autonomia de credenciais, memória `autonomia-total`): 48 caracteres aleatórios, gravar em `%USERPROFILE%\.gestao\relatorios.env` (`RELATORIOS_INGEST_KEY=...`), criar o secret `RELATORIOS_INGEST_KEY` na edge function (MCP Supabase `create_edge_function_secret`) e publicar com `deploy_edge_function` (`verify_jwt: false`), incluindo `../_comum/acesso.ts` como nas outras funções.

- [ ] **Step 8: Testar a função ao vivo**

```bash
# chave lida do arquivo, sem imprimir
KEY=$(grep ^RELATORIOS_INGEST_KEY "$USERPROFILE/.gestao/relatorios.env" | cut -d= -f2)
curl -s -X POST "https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-ingest" -H "x-relatorios-key: $KEY" -H "Content-Type: application/json" \
  -d '{"conta_id":"000-000-0001","conta_nome":"[TESTE] conta","login":"teste","linhas":[{"campanha":"C","data":"2026-11-20","m":{"investimento":10}}]}'
```
Expected: `{"ok":true,"conta_id":"000-000-0001","linhas":1}`. Com chave errada: `401`. Depois apagar a conta de teste (`delete from relatorios_contas where conta_id = '000-000-0001'`; as linhas saem em cascata).

- [ ] **Step 9: Commit**

```bash
git add supabase/functions/relatorios-ingest supabase/config.toml
git commit -m "feat(relatorios): edge function relatorios-ingest para o Google Ads Script"
```

---

### Task 7: Google Ads Script

**Files:**
- Create: `tools/google-ads-script/relatorios.js`
- Create: `tools/google-ads-script/LEIAME.md`

**Interfaces:**
- Consumes: a função da Tarefa 6.
- Produces: script que o André cola em cada conta Google (Ferramentas > Ações em massa > Scripts), agenda de hora em hora.

- [ ] **Step 1: Escrever o script**

```js
// tools/google-ads-script/relatorios.js
// Google Ads Script: envia campanha x dia dos últimos 60 dias para o Gestão de Operação (aba Relatórios).
// Colar em cada conta (Ferramentas > Ações em massa > Scripts), autorizar e agendar de hora em hora.
// A CHAVE e a URL abaixo são preenchidas na hora de colar (a chave fica em %USERPROFILE%\.gestao\relatorios.env, nunca no repositório).
var URL = "https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-ingest";
var CHAVE = "COLE_A_CHAVE_AQUI";
var DIAS = 60;

function main() {
  var conta = AdsApp.currentAccount();
  var tz = conta.getTimeZone();
  var fim = new Date();
  var ini = new Date(fim.getTime() - (DIAS - 1) * 86400000);
  var fmt = function (d) { return Utilities.formatDate(d, tz, "yyyy-MM-dd"); };

  var gaql =
    "SELECT campaign.name, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, " +
    "metrics.conversions, metrics.conversions_value, metrics.search_impression_share, campaign_budget.amount_micros " +
    "FROM campaign WHERE segments.date BETWEEN '" + fmt(ini) + "' AND '" + fmt(fim) + "' AND campaign.status != 'REMOVED'";

  var linhas = [];
  var it = AdsApp.search(gaql);
  while (it.hasNext()) {
    var r = it.next();
    var m = {
      investimento: Number(r.metrics.costMicros) / 1e6,
      impressoes: Number(r.metrics.impressions),
      cliques: Number(r.metrics.clicks),
      conversoes: Number(r.metrics.conversions),
      valor_conversao: Number(r.metrics.conversionsValue),
      orcamento: Number(r.campaignBudget.amountMicros) / 1e6
    };
    var p = r.metrics.searchImpressionShare;       // 0..1; vem texto ("< 10%") quando é muito baixo
    if (typeof p === "number" && isFinite(p)) m.parcela_impressoes = p * 100;
    linhas.push({ campanha: r.campaign.name, data: r.segments.date, m: m });
  }

  var id = conta.getCustomerId(); // 123-456-7890
  var res = UrlFetchApp.fetch(URL, {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { "x-relatorios-key": CHAVE },
    payload: JSON.stringify({ conta_id: id, conta_nome: conta.getName(), login: Session.getEffectiveUser().getEmail(), linhas: linhas })
  });
  Logger.log(id + " " + linhas.length + " linhas -> HTTP " + res.getResponseCode() + " " + res.getContentText());
  if (res.getResponseCode() !== 200) throw new Error("Envio falhou: " + res.getContentText());
}
```

- [ ] **Step 2: Escrever o LEIAME** (passo a passo curto: abrir a conta, Ferramentas > Ações em massa > Scripts > novo, colar, trocar `COLE_A_CHAVE_AQUI`, Autorizar, Visualizar, Executar, agendar de hora em hora; "Dados do Google até HH h" na aba vem de `ultimo_envio`; conta nova aparece no seletor de contas em Configurações do cliente).

- [ ] **Step 3: Testar numa conta real (a do Dr Rogério Morale, a mesma do teste de 24/11)**

Colar com a chave, "Visualizar" e depois "Executar". Expected no log: `798-200-8709 N linhas -> HTTP 200 {"ok":true,...}`. No banco: `select count(*), min(data), max(data) from relatorios_metricas_dia m join relatorios_contas c on c.id = m.conta where c.conta_id = '798-200-8709';` → N linhas, intervalo dos 60 dias. Conferir um total de custo e cliques de um período contra a tela do Google Ads (precisa bater).

Se `AdsApp.search` não aceitar `campaign_budget` no mesmo SELECT por campanha, tirar o orçamento do script (a métrica "Orçamento" do Google vira "sem dado") e registrar a limitação.

- [ ] **Step 4: Commit**

```bash
git add tools/google-ads-script
git commit -m "feat(relatorios): Google Ads Script que envia campanha x dia"
```

---

### Task 8: Camada de acesso ao banco

**Files:**
- Create: `src/lib/relatoriosApi.ts`

**Interfaces:**
- Consumes: `supabase` de `@/integrations/supabase/client`; tipos da Tarefa 2 e 4.
- Produces (Tarefas 9 a 12), todas `async`:
  - `listarClientes(): Promise<ClienteRel[]>` (`{ id, nome, agencia }`, sem arquivados, por nome)
  - `listarContas(): Promise<ContaRel[]>` (`{ id, cliente_id, plataforma, conta_id, conta_nome, grupo, ultimo_envio }`, só ativas)
  - `ligarConta(contaId: string, clienteId: string | null, plataforma: Rede): Promise<void>` (desliga a anterior do mesmo cliente e plataforma antes)
  - `criarConta(plataforma: Rede, contaId: string, nome: string, grupo: string): Promise<void>` (Meta e TikTok à mão)
  - `listarTemplates(): Promise<TemplateRel[]>`, `salvarTemplate(t: { id?: string; plataforma: Rede; nome: string; metricas: string[] }): Promise<string>` (devolve o id), `excluirTemplate(id: string): Promise<void>`
  - `listarUso(): Promise<UsoRel>` (`Record<clienteId, Partial<Record<Rede, templateId>>>`), `aplicarTemplate(templateId: string, plataforma: Rede, marcar: string[], desmarcar: string[]): Promise<void>`
  - `listarSemanas(): Promise<Record<string, SemanaRel>>` (`{ semana, descricao, acoes: string[], ajustes: { rede: Rede; valor: number }[] }`), `salvarSemana(clienteId: string, s: SemanaRel): Promise<void>`
  - `listarOcultos(): Promise<{ clientes: Set<string>; agencias: Set<string> }>`, `definirOculto(tipo: "cliente" | "agencia", ref: string, oculto: boolean): Promise<void>`
  - `linhasDaConta(contaId: string, desde: string, ate: string): Promise<Linha[]>` (todas as páginas)
  - `importarLinhas(contaId: string, linhas: LinhaImport[]): Promise<void>`
  - `salvarGerado(g: { cliente_id: string; texto: string; ini: string; fim: string; plataformas: Rede[] }): Promise<void>`, `listarGerados(): Promise<Record<string, GeradoRel>>`
  - `ultimoEnvioGoogle(): Promise<string | null>`

- [ ] **Step 1: Escrever o arquivo**

```ts
// src/lib/relatoriosApi.ts
// Acesso ao banco da aba Relatórios. Tabelas novas ainda fora dos tipos gerados do Supabase: `as any` no from(), como em taxasGuardadas.ts.
import { supabase } from "@/integrations/supabase/client";
import type { Linha, Rede } from "@/lib/relatoriosCalculo";
import type { LinhaImport } from "@/lib/relatoriosCsv";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

export interface ClienteRel { id: string; nome: string; agencia: string }
export interface ContaRel { id: string; cliente_id: string | null; plataforma: Rede; conta_id: string; conta_nome: string; grupo: string | null; ultimo_envio: string | null }
export interface TemplateRel { id: string; plataforma: Rede; nome: string; metricas: string[] }
export type UsoRel = Record<string, Partial<Record<Rede, string>>>;
export interface SemanaRel { semana: string; descricao: string; acoes: string[]; ajustes: { rede: Rede; valor: number }[] }
export interface GeradoRel { cliente_id: string; texto: string; ini: string; fim: string; plataformas: Rede[]; criado_em: string }

export async function listarClientes(): Promise<ClienteRel[]> {
  const { data, error } = await supabase.from("clientes").select("id, nome, agencia").eq("arquivado", false).order("nome");
  if (error) throw error;
  return (data ?? []) as ClienteRel[];
}

export async function listarContas(): Promise<ContaRel[]> {
  const { data, error } = await t("relatorios_contas").select("id, cliente_id, plataforma, conta_id, conta_nome, grupo, ultimo_envio").eq("ativa", true).order("conta_nome");
  if (error) throw error;
  return data ?? [];
}

export async function ligarConta(contaId: string, clienteId: string | null, plataforma: Rede): Promise<void> {
  if (clienteId) ok(await t("relatorios_contas").update({ cliente_id: null }).eq("cliente_id", clienteId).eq("plataforma", plataforma));
  ok(await t("relatorios_contas").update({ cliente_id: clienteId }).eq("id", contaId));
}

export async function criarConta(plataforma: Rede, contaId: string, nome: string, grupo: string): Promise<void> {
  ok(await t("relatorios_contas").insert({ plataforma, conta_id: contaId.trim(), conta_nome: nome.trim(), grupo: grupo.trim() || null }));
}

export async function ultimoEnvioGoogle(): Promise<string | null> {
  const { data, error } = await t("relatorios_contas").select("ultimo_envio").eq("plataforma", "google").not("ultimo_envio", "is", null).order("ultimo_envio", { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0]?.ultimo_envio ?? null;
}

export async function listarTemplates(): Promise<TemplateRel[]> {
  const { data, error } = await t("relatorios_templates").select("id, plataforma, nome, metricas").order("nome");
  if (error) throw error;
  return data ?? [];
}
export async function salvarTemplate(x: { id?: string; plataforma: Rede; nome: string; metricas: string[] }): Promise<string> {
  const linha = { plataforma: x.plataforma, nome: x.nome.trim(), metricas: x.metricas };
  if (x.id) { ok(await t("relatorios_templates").update(linha).eq("id", x.id)); return x.id; }
  const { data, error } = await t("relatorios_templates").insert(linha).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}
export async function excluirTemplate(id: string): Promise<void> { ok(await t("relatorios_templates").delete().eq("id", id)); }

export async function listarUso(): Promise<UsoRel> {
  const { data, error } = await t("relatorios_template_uso").select("cliente_id, plataforma, template_id");
  if (error) throw error;
  const uso: UsoRel = {};
  for (const r of data ?? []) (uso[r.cliente_id] ??= {})[r.plataforma as Rede] = r.template_id;
  return uso;
}
export async function aplicarTemplate(templateId: string, plataforma: Rede, marcar: string[], desmarcar: string[]): Promise<void> {
  if (marcar.length) ok(await t("relatorios_template_uso").upsert(marcar.map((c) => ({ cliente_id: c, plataforma, template_id: templateId })), { onConflict: "cliente_id,plataforma" }));
  if (desmarcar.length) ok(await t("relatorios_template_uso").delete().eq("template_id", templateId).eq("plataforma", plataforma).in("cliente_id", desmarcar));
}

export async function listarSemanas(): Promise<Record<string, SemanaRel>> {
  const { data, error } = await t("relatorios_semana").select("cliente_id, semana, descricao, acoes, ajustes");
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: any) => [r.cliente_id, { semana: r.semana, descricao: r.descricao, acoes: r.acoes, ajustes: r.ajustes }]));
}
export async function salvarSemana(clienteId: string, s: SemanaRel): Promise<void> {
  ok(await t("relatorios_semana").upsert({ cliente_id: clienteId, semana: s.semana, descricao: s.descricao, acoes: s.acoes, ajustes: s.ajustes, atualizado_em: new Date().toISOString() }, { onConflict: "cliente_id" }));
}

export async function listarOcultos(): Promise<{ clientes: Set<string>; agencias: Set<string> }> {
  const { data, error } = await t("relatorios_ocultos").select("tipo, ref");
  if (error) throw error;
  const rows = (data ?? []) as { tipo: string; ref: string }[];
  return { clientes: new Set(rows.filter((r) => r.tipo === "cliente").map((r) => r.ref)), agencias: new Set(rows.filter((r) => r.tipo === "agencia").map((r) => r.ref)) };
}
export async function definirOculto(tipo: "cliente" | "agencia", ref: string, oculto: boolean): Promise<void> {
  if (oculto) ok(await t("relatorios_ocultos").upsert({ tipo, ref }, { onConflict: "tipo,ref" }));
  else ok(await t("relatorios_ocultos").delete().eq("tipo", tipo).eq("ref", ref));
}

/** Linhas que encostam no intervalo [desde, ate], todas as páginas (o Supabase corta em 1000). */
export async function linhasDaConta(contaId: string, desde: string, ate: string): Promise<(Linha & { campanha: string })[]> {
  const out: (Linha & { campanha: string })[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await t("relatorios_metricas_dia").select("campanha, data, data_fim, m").eq("conta", contaId).gte("data_fim", desde).lte("data", ate).order("data").range(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

export async function importarLinhas(contaId: string, linhas: LinhaImport[]): Promise<void> {
  const rows = linhas.map((l) => ({ conta: contaId, campanha: l.campanha, data: l.data, data_fim: l.data_fim ?? l.data, m: l.m, atualizado_em: new Date().toISOString() }));
  for (let i = 0; i < rows.length; i += 500) ok(await t("relatorios_metricas_dia").upsert(rows.slice(i, i + 500), { onConflict: "conta,campanha,data,data_fim" }));
}

export async function salvarGerado(g: { cliente_id: string; texto: string; ini: string; fim: string; plataformas: Rede[] }): Promise<void> {
  ok(await t("relatorios_gerados").upsert({ ...g, criado_em: new Date().toISOString() }, { onConflict: "cliente_id" }));
}
export async function listarGerados(): Promise<Record<string, GeradoRel>> {
  const { data, error } = await t("relatorios_gerados").select("cliente_id, texto, ini, fim, plataformas, criado_em").gte("criado_em", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: GeradoRel) => [r.cliente_id, r]));
}
```

- [ ] **Step 2: Conferir tipos**

Run: `rtk npx tsc --noEmit -p . 2>&1 | grep relatorios`
Expected: sem linhas (nenhum erro nos arquivos de relatórios).

- [ ] **Step 3: Commit**

```bash
git add src/lib/relatoriosApi.ts
git commit -m "feat(relatorios): camada de acesso ao banco"
```

---

### Task 9: Rota, menu e esqueleto da página (lista, filtros, período, ocultar)

**Files:**
- Create: `src/routes/_authenticated/relatorios.tsx`
- Create: `src/components/relatorios/Logo.tsx` (copiar `Logo` do protótipo, linhas 84 a 111, exportando `Logo`)
- Create: `src/components/relatorios/PeriodoBarra.tsx`
- Create: `src/components/relatorios/VisibilidadeDialog.tsx` (portar `Visibilidade` do protótipo, linhas 788 a 837)
- Modify: `src/lib/nav.tsx` (item "Relatórios" no grupo de Clientes, ícone `FileBarChart` de `lucide-react`, `to: "/relatorios"`, palavras: `["relatório", "relatórios", "semanal", "performance", "google ads", "meta ads", "tiktok", "obsidian"]`)
- Modify: `src/lib/menuConfig.ts` (`"/relatorios"` no grupo "Clientes" de `GRUPOS_NOVOS`, depois de `/saldo`)
- Modify (gerado): `src/routeTree.gen.ts`

**Interfaces:**
- Consumes: Tarefa 8 (todas as funções), Tarefa 3 (`ATALHOS`, `MODOS`, `hojeSP`, `intervaloAtalho`, `comparativo`, `dd`, `segundaDe`).
- Produces (Tarefas 10 a 12): o estado da página em `RelatoriosPage`, passado por props:

```ts
interface Estado {
  clientes: ClienteRel[]; contas: ContaRel[]; templates: TemplateRel[]; uso: UsoRel;
  semanas: Record<string, SemanaRel>; ocultos: { clientes: Set<string>; agencias: Set<string> };
  gerados: Record<string, GeradoRel>; ultimoEnvio: string | null;
  ini: string; fim: string; compIni: string; compFim: string;
  recarregar: () => Promise<void>;
}
```

- [ ] **Step 1: Esqueleto da rota**

Padrão de `lembretes.tsx`/`taxas.tsx`: `createFileRoute("/_authenticated/relatorios")({ component: RelatoriosPage })`. `RelatoriosPage` carrega tudo com um `useCallback` `recarregar` (`Promise.all` das funções de listagem da Tarefa 8, com `toast.error(e.message)` em falha) e guarda em `useState`. Cabeçalho: ícone `FileBarChart`, título "Relatórios", e o texto "Dados do Google até {dd/mm às HH h}" a partir de `ultimoEnvio` (ou "Nenhum envio do Google ainda" se `null`).

- [ ] **Step 2: Barra de período (`PeriodoBarra`)**

Portar o bloco "Período" do protótipo (linhas 325 a 345): botões de `ATALHOS`, campos De/Até (agora **editáveis**: `onChange` atualiza `ini`/`fim` e limpa o atalho ativo), select `MODOS`, e quando "Escolher datas" dois campos De/Até do comparativo. Estado: `ini`, `fim`, `modo`, `custom`; `comparativo(ini, fim, modo, custom)` dá `compIni`/`compFim`. Padrão inicial: "Últimos 7 dias" com `hojeSP()`. Texto de resumo `{dd(ini)} a {dd(fim)} → compara com {dd(compIni)} a {dd(compFim)}`.

- [ ] **Step 3: Filtros, lista e Ocultar**

Portar do protótipo as linhas 272 a 296 (pílulas de agência, busca, botões Métricas e Ocultar, subabas) e a lista de clientes (360 a 378). Diferenças do protótipo:
- Agências vêm de `useAgencias()` (`@/lib/agencias`): `agencias.map(a => a.label)`, e o cliente casa por `meta(c.agencia)?.label`.
- "Ocultos fora": `visiveis = clientes.filter(c => !ocultos.clientes.has(c.id) && !ocultos.agencias.has(agLabel(c)))`.
- Redes do cliente: `contas.filter(c => c.cliente_id === cli.id)` → logos.
- Estado do cliente na lista: sem conta → "Sem conta ligada"; com conta e sem descrição da semana válida (`semanas[c.id]?.semana === segundaDe(fim)` e `descricao.trim()`) → "Falta a descrição da semana"; com gerado de hoje → "Gerado hoje"; senão "Dados prontos".
- Subaba "Gravações": **não existe** na Fase 1 (só "Gerar relatórios", sem subabas visíveis).
- O botão "Gravar no Obsidian" e o botão de IA **não são renderizados**.
- `VisibilidadeDialog` chama `definirOculto` e depois `recarregar()` (sem estado local duplicado).

- [ ] **Step 4: Registrar no menu**

Em `src/lib/nav.tsx`, acrescentar no grupo de Clientes, depois de "Saldo", o item abaixo, e `FileBarChart` no `import { ... } from "lucide-react"` do arquivo:

```tsx
{ label: "Relatórios", icon: <FileBarChart size={17} />, to: "/relatorios", palavras: ["relatório", "relatórios", "semanal", "performance", "google ads", "meta ads", "tiktok", "obsidian"] },
```
Em `src/lib/menuConfig.ts` acrescentar `"/relatorios"` na lista `tos` do grupo "Clientes" de `GRUPOS_NOVOS`.

- [ ] **Step 5: Regenerar a árvore de rotas e conferir**

Run: `rtk npm run build 2>&1 | tail -15`
Expected: build sem erro; `src/routeTree.gen.ts` ganha `/_authenticated/relatorios`. (O arquivo já estava modificado antes desta tarefa: ao commitar, `git add -p src/routeTree.gen.ts` e levar só as linhas de `relatorios`.)

- [ ] **Step 6: Conferir no navegador**

Subir o dev server local (nota do cofre `dev-server-local.md`: matar `vite` antigos antes), abrir `/relatorios` logado: lista os clientes reais, filtros de agência e busca funcionam, "Ocultar" grava e persiste ao recarregar, período e comparativo atualizam o texto.

- [ ] **Step 7: Commit**

```bash
git add src/routes/_authenticated/relatorios.tsx src/components/relatorios src/lib/nav.tsx src/lib/menuConfig.ts
git add -p src/routeTree.gen.ts
git commit -m "feat(relatorios): aba Relatorios com lista, filtros, periodo e ocultar"
```

---

### Task 10: Configurações do cliente, contas e importação de CSV

**Files:**
- Create: `src/components/relatorios/ConfigCliente.tsx` (portar `ConfigCliente` e `SeletorConta` do protótipo, linhas 574 a 628)
- Create: `src/components/relatorios/ImportarCsvDialog.tsx`
- Modify: `src/routes/_authenticated/relatorios.tsx` (botão Configurações e cartões de plataforma do cliente)

**Interfaces:**
- Consumes: Tarefa 8 (`ligarConta`, `criarConta`, `importarLinhas`), Tarefa 4 (`lerCsvRelatorio`).
- Produces: `ConfigCliente({ aberto, onFechar, cliente, contas, onSalvo })`; `ImportarCsvDialog({ aberto, onFechar, rede: "meta" | "tiktok", conta: ContaRel, ini, fim, onImportado })`.

- [ ] **Step 1: ConfigCliente**

Igual ao protótipo, com estas trocas: o catálogo de cada rede é `contas.filter(c => c.plataforma === rede)` (vem do banco; Google aparece sozinho depois do primeiro envio do script); conta já ligada a **outro** cliente aparece com o selo "ligada a {nome}" e some da escolha; dentro do seletor de Meta e TikTok há uma ação "Adicionar conta" que abre dois campos (ID, nome) e o grupo (BM ou Business Center) e chama `criarConta` (não há sincronização automática dessas plataformas na Fase 1). "Desligar conta" fica no topo do seletor (já está no protótipo). "Salvar" chama `ligarConta` para cada rede que mudou e `onSalvo()` (que faz `recarregar()`).

- [ ] **Step 2: Cartões de plataforma no detalhe do cliente**

Portar do protótipo (linhas 390 a 409): logo, nome da conta, ID · grupo, "Métricas: {template}" (de `uso` e `templates`), e a linha de origem: Google "Automático (script)" com a data do último envio da conta; Meta e TikTok "CSV · importar" abrindo `ImportarCsvDialog`.

- [ ] **Step 3: ImportarCsvDialog**

Campo de arquivo `.csv`, lê com `await file.text()`, chama `lerCsvRelatorio(texto, rede, periodo)`. Fluxo: primeiro tenta sem período; se der o erro "informe o período", mostra os dois campos De/Até (preenchidos com o período atual da página) e tenta de novo. Mostra a prévia: "{n} linhas, {k} campanhas", colunas lidas e **colunas ignoradas** (para o André ver o que não foi aproveitado). Botão "Importar" chama `importarLinhas(conta.id, linhas)` e `onImportado()`. Erros do parser aparecem em texto vermelho no próprio diálogo.

- [ ] **Step 4: Conferir no navegador**

Ligar uma conta Google (a de teste da Tarefa 7) a um cliente, recarregar: a ligação persiste. Importar um CSV real do Meta do André: prévia mostra colunas lidas e ignoradas. **Se houver coluna importante ignorada** (ex.: "Valor usado" com outro nome), acrescentar o alias em `ALIASES` (`relatoriosCsv.ts`) com um teste novo e commit à parte. Isso fecha o item 2 de "A confirmar".

- [ ] **Step 5: Commit**

```bash
git add src/components/relatorios src/routes/_authenticated/relatorios.tsx
git commit -m "feat(relatorios): configuracoes do cliente, contas e importacao de CSV"
```

---

### Task 11: Templates de métricas (modal Métricas)

**Files:**
- Create: `src/components/relatorios/MetricasDialog.tsx` (portar `Metricas` do protótipo, linhas 630 a 786)

**Interfaces:**
- Consumes: Tarefa 8 (`salvarTemplate`, `excluirTemplate`, `aplicarTemplate`), `METRICAS` e `NOME_REDE` (Tarefa 2).
- Produces: `MetricasDialog({ aberto, onFechar, templates, uso, contas, clientes, ocultos, agencias, onMudou })`.

- [ ] **Step 1: Portar o componente**

Trocas em relação ao protótipo:
- A lista "Métricas disponíveis" da plataforma é `Object.keys(METRICAS[rede])` (só as com fórmula; ver "Decisões de simplificação" 2).
- `salvar` chama `salvarTemplate` (retorna o id; atualizar `draft.id`) e depois `onMudou()`; `excluir` chama `excluirTemplate`; "Aplicar" chama `aplicarTemplate(draft.id, rede, marcados, desmarcadosVisiveis)` e `onMudou()`.
- `candidatos` = clientes visíveis (ocultos fora) que têm conta da plataforma ligada: `contas.some(c => c.cliente_id === cli.id && c.plataforma === rede)`.
- Erro de nome repetido (`unique (plataforma, nome)`): mostrar "Já existe um template com esse nome nesta plataforma."
- O `id` provisório do template novo não vai ao banco: usar `id: ""` no rascunho e tratar `""` como "novo".

- [ ] **Step 2: Conferir no navegador**

Criar um template Google ("Pesquisa padrão": Investimento, Cliques, CTR, Conversões, Custo por conversão), salvar, recarregar (persiste), aplicar a 2 clientes (contador "N cliente(s)" sobe), excluir outro template (os clientes que o usavam ficam "sem template"). Criar um template novo também em Meta e TikTok. Conferir o modo claro e escuro.

- [ ] **Step 3: Commit**

```bash
git add src/components/relatorios/MetricasDialog.tsx src/routes/_authenticated/relatorios.tsx
git commit -m "feat(relatorios): templates de metricas por plataforma e aplicacao em massa"
```

---

### Task 12: Semana de cada cliente, geração, ajuste e copiar

**Files:**
- Create: `src/components/relatorios/DetalheCliente.tsx` (portar o painel direito do protótipo, linhas 382 a 478)
- Create: `src/components/relatorios/SemanaDialog.tsx` (portar o diálogo "Semana de cada cliente", linhas 484 a 566, **sem** "Melhorar tudo com IA" nem revisão de sugestões)
- Create: `src/lib/relatoriosMontar.ts` (liga banco → `gerarRelatorio`)
- Test: `src/lib/relatoriosMontar.test.ts`
- Modify: `src/routes/_authenticated/relatorios.tsx`

**Interfaces:**
- Consumes: Tarefas 2, 3, 5, 8.
- Produces:
  - `montarEntrada(a: ArgsMontar): EntradaRelatorio | { erro: string }` em `relatoriosMontar.ts`, pura:

```ts
export interface ArgsMontar {
  cliente: { nome: string };
  ini: string; fim: string; compIni: string; compFim: string;
  /** uma entrada por plataforma ligada: template (nomes das métricas, na ordem) e linhas da conta */
  plataformas: { rede: Rede; metricas: string[] | null; linhas: (Linha & { campanha: string })[] }[];
  semana: { descricao: string; acoes: string[]; ajustes: { rede: Rede; valor: number }[] };
}
```

- [ ] **Step 1: Teste de `montarEntrada` (falha)**

```ts
// src/lib/relatoriosMontar.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { montarEntrada } from "./relatoriosMontar.ts";

const dia = (campanha: string, data: string, m: Record<string, number>) => ({ campanha, data, data_fim: data, m });
const periodo = { ini: "2026-11-18", fim: "2026-11-19", compIni: "2026-11-16", compFim: "2026-11-17" };
const semana = { descricao: "x", acoes: [], ajustes: [] as { rede: "google" | "meta" | "tiktok"; valor: number }[] };

test("agrupa por campanha, separa período e comparativo, ordena por investimento", () => {
  const r = montarEntrada({
    cliente: { nome: "C" }, ...periodo, semana,
    plataformas: [{ rede: "google", metricas: ["Investimento"], linhas: [
      dia("Pequena", "2026-11-18", { investimento: 10 }),
      dia("Grande", "2026-11-18", { investimento: 90 }), dia("Grande", "2026-11-19", { investimento: 10 }),
      dia("Grande", "2026-11-17", { investimento: 50 }),
    ] }],
  });
  assert.ok(!("erro" in r));
  if ("erro" in r) return;
  const camps = r.plataformas[0].campanhas;
  assert.deepEqual(camps.map((c) => c.nome), ["Grande", "Pequena"]);
  assert.equal(camps[0].atual.investimento, 100);
  assert.equal(camps[0].anterior?.investimento, 50);
  assert.equal(camps[1].anterior, null);
});

test("ajuste substitui o resultado da plataforma e rateia entre campanhas", () => {
  const r = montarEntrada({
    cliente: { nome: "C" }, ...periodo, semana: { ...semana, ajustes: [{ rede: "google", valor: 8 }] },
    plataformas: [{ rede: "google", metricas: ["Conversões"], linhas: [
      dia("A", "2026-11-18", { investimento: 200, conversoes: 3 }), dia("B", "2026-11-18", { investimento: 100, conversoes: 1 }),
    ] }],
  });
  if ("erro" in r) throw new Error(r.erro);
  assert.equal(r.plataformas[0].campanhas.reduce((s, c) => s + c.atual.conversoes, 0), 8);
});

test("sem template ou sem dados no período volta erro legível", () => {
  const sem = montarEntrada({ cliente: { nome: "Fulano" }, ...periodo, semana, plataformas: [{ rede: "google", metricas: null, linhas: [] }] });
  assert.deepEqual(sem, { erro: "Fulano: Google Ads sem template de métricas." });
  const vazio = montarEntrada({ cliente: { nome: "Fulano" }, ...periodo, semana, plataformas: [{ rede: "meta", metricas: ["Investimento"], linhas: [dia("A", "2026-10-01", { investimento: 1 })] }] });
  assert.deepEqual(vazio, { erro: "Fulano: Meta Ads sem dados entre 18/11 e 19/11." });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/relatoriosMontar.test.ts`
Expected: FAIL, módulo não existe.

- [ ] **Step 3: Implementar `relatoriosMontar.ts`**

```ts
// src/lib/relatoriosMontar.ts
// Junta linhas do banco, template e ajustes na entrada do gerador de texto. Pura (sem banco).
import { NOME_REDE, RESULTADO, agregar, aplicarAjuste, type Base, type Linha, type Rede } from "./relatoriosCalculo.ts";
import type { CampanhaRel, EntradaRelatorio } from "./relatoriosFormato.ts";
import { dd } from "./relatoriosPeriodo.ts";

export interface ArgsMontar {
  cliente: { nome: string };
  ini: string; fim: string; compIni: string; compFim: string;
  plataformas: { rede: Rede; metricas: string[] | null; linhas: (Linha & { campanha: string })[] }[];
  semana: { descricao: string; acoes: string[]; ajustes: { rede: Rede; valor: number }[] };
}

export function montarEntrada(a: ArgsMontar): EntradaRelatorio | { erro: string } {
  const plataformas: EntradaRelatorio["plataformas"] = [];
  for (const p of a.plataformas) {
    if (!p.metricas?.length) return { erro: `${a.cliente.nome}: ${NOME_REDE[p.rede]} sem template de métricas.` };
    const nomes = [...new Set(p.linhas.map((l) => l.campanha))];
    let atuais: Record<string, Base> = {};
    for (const n of nomes) {
      const b = agregar(p.linhas.filter((l) => l.campanha === n), a.ini, a.fim);
      if (Object.keys(b).length) atuais[n] = b;
    }
    if (!Object.keys(atuais).length) return { erro: `${a.cliente.nome}: ${NOME_REDE[p.rede]} sem dados entre ${dd(a.ini)} e ${dd(a.fim)}.` };
    // campanhas do maior para o menor investimento (a primeira recebe tudo num ajuste sobre total zerado)
    atuais = Object.fromEntries(Object.entries(atuais).sort((x, y) => (y[1].investimento ?? 0) - (x[1].investimento ?? 0)));
    const ajuste = a.semana.ajustes.find((x) => x.rede === p.rede && Number.isFinite(x.valor));
    if (ajuste) atuais = aplicarAjuste(atuais, RESULTADO[p.rede], ajuste.valor);
    const campanhas: CampanhaRel[] = Object.entries(atuais).map(([nome, atual]) => {
      const ant = agregar(p.linhas.filter((l) => l.campanha === nome), a.compIni, a.compFim);
      return { nome, atual, anterior: Object.keys(ant).length ? ant : null };
    });
    plataformas.push({ rede: p.rede, metricas: p.metricas, campanhas });
  }
  return { cliente: a.cliente.nome, ini: a.ini, fim: a.fim, compIni: a.compIni, compFim: a.compFim, plataformas, semana: a.semana.descricao, acoes: a.semana.acoes };
}
```

Nota: o ajuste vale só para o período atual; o comparativo permanece original (o relatório mostra o número corrigido e a variação contra a semana anterior real).

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test src/lib/relatoriosMontar.test.ts`
Expected: PASS, 3 testes.

- [ ] **Step 5: DetalheCliente**

Portar o painel do protótipo: cabeçalho com nome, agência e botão Configurações; cartões de plataforma (Tarefa 10); card "O que aconteceu na semana" com `Textarea`, "Ações urgentes" (várias, "+ Adicionar ação") e "Ajustar números" (várias, "+ Ajustar outra plataforma"; só redes com conta ligada; o rótulo da opção é `Resultado/Conversões ({rede})` conforme `RESULTADO`); aba "Prévia do relatório" e aba "Métricas do período" (tabela por campanha, Métrica, Valor, Var.). Persistência: o texto, ações e ajustes salvam com `salvarSemana` **ao sair do campo** (onBlur) e ao fechar o diálogo, sempre com `semana: segundaDe(fim)`. A prévia é `gerarRelatorio(montarEntrada(...))` recalculada com `useMemo`; quando `montarEntrada` devolve `{ erro }`, mostrar a mensagem no lugar da prévia. As linhas vêm de `linhasDaConta(conta.id, min(ini, compIni), fim)` buscadas por conta quando o cliente é selecionado ou o período muda. O botão "Copiar para WhatsApp" usa `navigator.clipboard.writeText` com o fallback `textarea` do protótipo (linha 240) e mostra "Copiado" por 2 s.

- [ ] **Step 6: SemanaDialog**

Portar o diálogo (484 a 566) para os clientes do alvo, sem o bloco de revisão da IA, sem o botão "Melhorar tudo com IA" e sem `orig`/restaurar. Rodapé: contagem de descrições faltando e botão "Concluir".

- [ ] **Step 7: Gerar relatórios (botão do topo)**

Alvo = clientes visíveis do filtro com ao menos uma conta ligada. `podeGerar` = alvo não vazio e todos com descrição válida (semana atual, texto não vazio). Ao clicar: para cada cliente do alvo, buscar linhas, `montarEntrada`, `gerarRelatorio`, `salvarGerado`. Clientes com `{ erro }` não derrubam os demais: o toast final lista "N gerados" e, em texto, cada erro (cliente + motivo). Estado "Gerado hoje" na lista vem de `gerados[c.id]` (24 h). O botão "Copiar" do detalhe usa o texto gerado se existir e for do mesmo período, senão a prévia.

- [ ] **Step 8: Conferir no navegador (ponta a ponta)**

Com a conta Google real da Tarefa 7 ligada a um cliente de teste `[TESTE] Relatórios`:
1. Template aplicado; sem descrição, "Gerar" está desabilitado e a lista diz "Faltam N de M descrições".
2. Preencher descrição, uma ação urgente e um ajuste de conversões; "Gerar" libera.
3. Gerar: o texto bate com o golden da Tarefa 5 no formato, e os **totais de investimento e cliques batem com a tela do Google Ads** no mesmo período.
4. O ajuste aparece como número corrigido e custo por conversão recalculado; o resumo também.
5. Copiar e colar num bloco de notas: texto íntegro com emojis.
6. Conferir Chrome, e Firefox ou Safari uma vez, e a largura de celular (400px) sem rolagem horizontal da página.
7. As 3 aparências (Clássica, Painel e vidro, Editorial), claro e escuro, sem quebra.

- [ ] **Step 9: Rodar toda a suíte**

Run: `rtk npm test 2>&1 | tail -8`
Expected: todos os testes passam, incluindo os `relatorios*`.

- [ ] **Step 10: Commit**

```bash
git add src/lib/relatoriosMontar.ts src/lib/relatoriosMontar.test.ts src/components/relatorios src/routes/_authenticated/relatorios.tsx
git commit -m "feat(relatorios): semana de cada cliente, ajuste de numeros, geracao e copiar"
```

---

### Task 13: Publicar, limpar o teste e registrar no cofre

**Files:**
- Modify (cofre): `_memory/current-state.md`, `_memory/historico.md`, `_knowledge/modulos/relatorios.md` (novo), `_knowledge/tecnico/banco-de-dados.md`, `_decisions/2026-11-24-aba-relatorios-semanais-desenho.md` (status vira `implementada (Fase 1)`)
- Modify (memória): `MEMORY.md` + um arquivo `relatorios-semanais.md`

- [ ] **Step 1: Apagar os dados de teste**

SQL: apagar o cliente/conta `[TESTE]` criados na Tarefa 12 (`relatorios_*` do cliente de teste saem em cascata) e conferir `select count(*) from relatorios_contas where conta_nome like '[TESTE]%';` → 0. Manter o protótipo `prototipo-relatorios.tsx` (a spec manda apagar na Fase 4, depois do teste real nos dois computadores).

- [ ] **Step 2: Publicar**

Push em `main` = deploy no Cloudflare (nota `migracao-fora-do-lovable`). Conferir `https://gestao.andrelopes.digital/relatorios` logado.

```bash
git push
```

- [ ] **Step 3: Registrar no cofre**

Nota do módulo `relatorios.md` (como funciona, tabelas, ingest, script, armadilhas: alcance não soma, CSV sem dia exige período fechado, ajuste rateia por campanha, formato conferido ou não com os 4 modelos), linha curta no `current-state.md` (até 8.000 caracteres) e detalhe no topo do `historico.md`, seção nova em `banco-de-dados.md`. Sem chaves, tokens ou conteúdo de `.env`. Sem travessão. WikiLinks só para notas que existem.

- [ ] **Step 4: Backlog**

Criar issues (`gh issue create`, rótulo `enhancement`, procurar duplicada antes com `gh issue list --search relatorios`): Fase 2 (agente do vault, fila e Gravações), Fase 3 (IA), Fase 4 (limpeza e teste real), "Conversões por ação", "Métricas restantes por CSV real". Cada uma com contexto e critério de aceite.

- [ ] **Step 5: Commit final do plano**

```bash
git add docs/superpowers/plans/2026-11-24-relatorios-semanais-fase-1.md
git commit -m "docs(relatorios): plano da Fase 1"
```

---

## Self-Review

**Cobertura da spec (Fase 1):** banco (T1) · ingest do Google por script, 60 dias, cron de limpeza (T1, T6, T7) · CSV Meta/TikTok com "não veio no CSV" (T4, T5) · custo por seguidor calculado (T2) · geração por regras, um bloco por campanha, só o resumo soma (T5) · template por cliente e plataforma, ordem do template (T2, T5, T11) · comparativo com 4 modos (T3) · ajuste de números com recálculo (T2, T12) · "Gerar" só com descrição em todos os visíveis (T9, T12) · relatório gerado vive 24 h (T1, T8) · ocultar clientes e agências (T9) · seletor de contas e "Desligar conta" (T10) · modal "Semana de cada cliente" (T12) · cópia para o WhatsApp (T12). **Não cobertos de propósito:** conversões por ação, Gravar/Gravações, IA (fora da Fase 1, ver cabeçalho).

**Placeholders:** nenhum "TBD". Tarefas de tela (9 a 12) apontam linhas exatas do protótipo versionado no repositório e listam cada diferença em relação a ele; a lógica testável está toda em código completo nas tarefas 2 a 6 e 12.

**Consistência de tipos:** `Base`, `Linha`, `Rede`, `RESULTADO` definidos na T2 e usados igual nas T4, T5, T12. `LinhaImport.data_fim: string | null` (T4) é convertido para `data_fim = data` na T8 (`importarLinhas`) e na T6 (ingest). `agregar` trata linha como "agregada" só quando `data_fim !== data` (T2), coerente com o que a T8 grava. `PlataformaRel`/`CampanhaRel` (T5) são os mesmos que `montarEntrada` (T12) devolve.

**Riscos conhecidos:** (1) formato do relatório só fica "exato" depois do passo manual da T5 com os 4 modelos; (2) colunas reais dos CSVs (T10 passo 4); (3) `campaign_budget` no GAQL do script (T7 passo 3 tem o plano B); (4) tempo do script com várias contas (estimativa da spec, 5 a 15 s por conta; medir na T7).
