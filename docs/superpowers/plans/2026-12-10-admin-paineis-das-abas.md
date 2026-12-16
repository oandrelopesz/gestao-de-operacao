# Admin com painéis das abas (plano A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin com navegação agrupada, seções novas (Checklist, Taxas, Fluxogramas, Relatórios, Atendimento, NPS, Financeiro) e botão "Configurar no Admin" nas abas.

**Architecture:** As seções do Admin e os grupos ficam em `src/lib/adminSecoes.ts` (puro, testável). A navegação é um componente novo (`AdminNav`: lista lateral no computador, Select no celular) que substitui a `TabsList`; os `TabsContent` ficam como estão. Regras de NPS e Financeiro ficam em `app_config` e são aplicadas por funções puras ao abrir o sistema (`carregarRegras` no layout autenticado).

**Tech Stack:** React, TanStack Router, shadcn/ui, Supabase (`app_config`), `node --test` (`npm test`), playwright-cli para a conferência visual.

**Spec:** `docs/superpowers/specs/2026-12-10-admin-paineis-das-abas-design.md`

## Desvios da spec (descobertos lendo o código em 10/12)

- **NPS e Financeiro só no front.** `nps_status` da `clientes_view` e `status_mes` da `financeiro_view` não são lidos por nada: o app recalcula com `categoriaDoScore` (`src/lib/data.ts:125`) e `statusDaParcela`. Nenhuma migration nem edge function é necessária; a divergência 45/35/25 do banco fica dormente (ninguém a lê).
- **Relatórios e Atendimento por atalho.** Os diálogos de Relatórios dependem de ~10 estados carregados pela página (clientes, contas, templates, uso, ocultos). A seção do Admin lista o que é gerenciável e abre o diálogo na aba (`/relatorios?config=metricas`). Extrair o carregamento para o Admin fica como plano C, se o André quiser.
- **CRM é o plano B** (`2026-12-10-admin-crm-regras.md`, escrito depois deste, porque mexe em ~13 arquivos do front e das edge functions).
- **Financeiro entra no grupo Pessoal** (é onde está no menu), não em Comercial. Sem busca por nome de seção (22 itens agrupados não precisam).

## Global Constraints

- Falar e escrever em português do Brasil; sem travessão nos textos.
- Padrão de cada regra = valor atual: sem a chave em `app_config`, nada muda (NPS 40/30/20, tolerância 5 dias).
- Valor inválido guardado em `app_config` é ignorado (vale o padrão); nunca quebra a tela.
- Tabela ou policy nova: não há neste plano. `app_config` já existe com a policy `so_andre`.
- Dados de teste com sufixo "(teste)" e apagados no fim. Sem envio de WhatsApp em teste.
- Conferir cada entrega com playwright-cli antes do commit: Clássica, Painel e Editorial, claro e escuro, computador (1366) e celular (390).
- Arquivos do projeto usam CRLF: scripts que editam por texto devem normalizar `\r\n`.
- Commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Seções agrupadas e navegação do Admin

**Files:**
- Create: `src/lib/adminSecoes.ts`, `src/lib/adminSecoes.test.ts`, `src/components/admin/AdminNav.tsx`
- Modify: `src/routes/_authenticated/admin.tsx` (bloco `SECOES` linhas ~54-73, `validateSearch`, `<Tabs>` linhas ~646-655, `max-w-4xl`)

**Interfaces:**
- Produces: `SECOES` (lista `{id,label}`), `type Secao`, `ehSecao(v): v is Secao`, `GRUPOS_ADMIN: {titulo:string; ids: readonly Secao[]}[]`, `rotuloDaSecao(id: Secao): string`, componente `AdminNav({secao, onChange})`.

- [ ] **Step 1: Teste que falha**

`src/lib/adminSecoes.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { GRUPOS_ADMIN, SECOES, ehSecao, rotuloDaSecao } from "./adminSecoes.ts";

test("toda seção está em exatamente um grupo e todo id de grupo existe", () => {
  const nos = GRUPOS_ADMIN.flatMap((g) => g.ids);
  assert.equal(new Set(nos).size, nos.length, "id repetido em grupos");
  assert.deepEqual([...nos].sort(), SECOES.map((s) => s.id).sort());
});

test("ehSecao e rotuloDaSecao", () => {
  assert.equal(ehSecao("taxas"), true);
  assert.equal(ehSecao("nada"), false);
  assert.equal(rotuloDaSecao("pdfs"), "Arquivos");
});

test("seções novas existem", () => {
  for (const id of ["checklist", "taxas", "fluxogramas", "relatorios", "atendimento", "nps", "financeiro"]) assert.equal(ehSecao(id), true, id);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/adminSecoes.test.ts` → FAIL (módulo não existe).

- [ ] **Step 3: Implementar a lib**

`src/lib/adminSecoes.ts`:

```ts
// Seções do Admin (?secao= na URL) e os grupos da navegação, na mesma ordem do menu lateral do sistema.
export const SECOES = [
  { id: "geral", label: "Geral" },
  { id: "demandas", label: "Demandas" },
  { id: "ideias", label: "Ideias" },
  { id: "onboarding", label: "Onboarding" },
  { id: "roadmap", label: "Roadmap" },
  { id: "relatorios", label: "Relatórios" },
  { id: "atendimento", label: "Atendimento" },
  { id: "nps", label: "NPS" },
  { id: "instagram", label: "Instagram" },
  { id: "financeiro", label: "Financeiro" },
  { id: "cursos", label: "Cursos" },
  { id: "livros", label: "Livros" },
  { id: "habilidades", label: "Habilidades" },
  { id: "ver-depois", label: "Ver depois" },
  { id: "transcritor", label: "Transcritor" },
  { id: "swipe", label: "Swipe file" },
  { id: "taxas", label: "Taxas" },
  { id: "checklist", label: "Checklist" },
  { id: "pdfs", label: "Arquivos" },
  { id: "links", label: "Links" },
  { id: "notas", label: "Notas" },
  { id: "fluxogramas", label: "Fluxogramas" },
] as const;

export type Secao = (typeof SECOES)[number]["id"];

export const GRUPOS_ADMIN: { titulo: string; ids: readonly Secao[] }[] = [
  { titulo: "Geral", ids: ["geral"] },
  { titulo: "Operação", ids: ["demandas", "ideias", "onboarding", "roadmap", "relatorios", "atendimento", "nps", "instagram"] },
  { titulo: "Pessoal", ids: ["financeiro", "cursos", "livros", "habilidades", "ver-depois"] },
  { titulo: "Ferramentas", ids: ["transcritor", "swipe", "taxas", "checklist", "pdfs", "links", "notas", "fluxogramas"] },
];

export const ehSecao = (v: unknown): v is Secao => SECOES.some((s) => s.id === v);
export const rotuloDaSecao = (id: Secao): string => SECOES.find((s) => s.id === id)!.label;
```

Run: `node --test src/lib/adminSecoes.test.ts` → PASS.

- [ ] **Step 4: Componente de navegação**

`src/components/admin/AdminNav.tsx`:

```tsx
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GRUPOS_ADMIN, rotuloDaSecao, type Secao } from "@/lib/adminSecoes";
import { cn } from "@/lib/utils";

/** Navegação do Admin: lista lateral agrupada no computador, seletor no celular. */
export function AdminNav({ secao, onChange }: { secao: Secao; onChange: (s: Secao) => void }) {
  return (
    <>
      <div className="md:hidden">
        <Select value={secao} onValueChange={(v) => onChange(v as Secao)}>
          <SelectTrigger aria-label="Seção do Admin"><SelectValue /></SelectTrigger>
          <SelectContent>
            {GRUPOS_ADMIN.map((g) => (
              <SelectGroup key={g.titulo}>
                <SelectLabel>{g.titulo}</SelectLabel>
                {g.ids.map((id) => <SelectItem key={id} value={id}>{rotuloDaSecao(id)}</SelectItem>)}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      <nav aria-label="Seções do Admin" className="sticky top-4 hidden w-48 shrink-0 space-y-4 self-start md:block">
        {GRUPOS_ADMIN.map((g) => (
          <div key={g.titulo}>
            <p className="mb-1 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.titulo}</p>
            <ul className="space-y-0.5">
              {g.ids.map((id) => (
                <li key={id}>
                  <button type="button" aria-current={id === secao ? "page" : undefined} onClick={() => onChange(id)}
                    className={cn("w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors", id === secao ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                    {rotuloDaSecao(id)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
```

- [ ] **Step 5: Ligar no admin.tsx**

Em `src/routes/_authenticated/admin.tsx`:
1. Apagar o bloco `// Seções do Admin...` até `const ehSecao = (v: unknown): v is Secao => SECOES.some((s) => s.id === v);` (SECOES, `type Secao`, `ehSecao`) e importar: `import { ehSecao, type Secao } from "@/lib/adminSecoes";` e `import { AdminNav } from "@/components/admin/AdminNav";`.
2. Trocar `<div className="space-y-6 max-w-4xl">` por `<div className="space-y-6 max-w-6xl">`.
3. Trocar o trecho

```tsx
      <Tabs value={secao} onValueChange={(v) => navigate({ search: { secao: v as Secao }, replace: true })}>
        <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <TabsList className="w-max max-w-none justify-start">
            {SECOES.map((s) => (
              <TabsTrigger key={s.id} value={s.id}>{s.label}</TabsTrigger>
            ))}
          </TabsList>
        </div>

        <div className="mt-4">
```

por

```tsx
      <Tabs value={secao} onValueChange={(v) => navigate({ search: { secao: v as Secao }, replace: true })} className="md:flex md:items-start md:gap-6">
        <AdminNav secao={secao} onChange={(s) => navigate({ search: { secao: s }, replace: true })} />

        <div className="mt-4 min-w-0 flex-1 md:mt-0">
```
4. Remover `TabsList, TabsTrigger` do import de `@/components/ui/tabs` (ficam `Tabs, TabsContent`).

- [ ] **Step 6: Verificar**

Run: `npx tsc --noEmit -p . && npm test` → sem erro; 1044+3 testes passam.
Conferir com playwright-cli: `/admin?secao=cursos` mostra a lista lateral a 1366 px e o Select a 390 px, link antigo `?secao=swipe` continua abrindo, trocar de seção atualiza a URL.

- [ ] **Step 7: Commit**

```bash
git add src/lib/adminSecoes.ts src/lib/adminSecoes.test.ts src/components/admin/AdminNav.tsx src/routes/_authenticated/admin.tsx
git commit -m "feat(admin): navegação agrupada (lista lateral e seletor no celular)"
```

---

### Task 2: Regras de NPS e Financeiro (lib, aplicação e cards)

**Files:**
- Create: `src/lib/regras.ts`, `src/lib/regras.test.ts`, `src/lib/regrasConfig.ts`, `src/components/admin/RegrasCards.tsx`
- Modify: `src/lib/nps.ts` (após `NPS_SCORE_CATEGORIES`), `src/lib/financeiro.ts:80-82,118`, `src/routes/_authenticated.tsx` (`AuthenticatedLayout`), `src/routes/_authenticated/admin.tsx` (dois `TabsContent`)

**Interfaces:**
- Produces: `NpsFaixas = {ancora:number; saudavel:number; em_risco:number}`, `NPS_FAIXAS_PADRAO`, `validarNpsFaixas(f): string|null`, `FinanceiroRegras = {diasTolerancia:number}`, `FINANCEIRO_PADRAO`, `validarFinanceiro(r): string|null` (em `regras.ts`, sem imports); `aplicarFaixasNps(f: NpsFaixas): void` (em `nps.ts`); `definirTolerancia(n: number): void` e `diasDeTolerancia(): number` (em `financeiro.ts`); `carregarRegras(): Promise<boolean>` (true se algo diferente do padrão foi aplicado); cards `NpsFaixasCard`, `FinanceiroRegrasCard`. Chaves `app_config`: `nps_faixas`, `financeiro_regras`.

- [ ] **Step 1: Testes que falham**

`src/lib/regras.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { FINANCEIRO_PADRAO, NPS_FAIXAS_PADRAO, validarFinanceiro, validarNpsFaixas } from "./regras.ts";
import { aplicarFaixasNps, categoriaDoScore } from "./nps.ts";
import { definirTolerancia, diasDeTolerancia, statusDaParcela } from "./financeiro.ts";

test("padrões são os valores atuais", () => {
  assert.deepEqual(NPS_FAIXAS_PADRAO, { ancora: 40, saudavel: 30, em_risco: 20 });
  assert.deepEqual(FINANCEIRO_PADRAO, { diasTolerancia: 5 });
});

test("validarNpsFaixas", () => {
  assert.equal(validarNpsFaixas(NPS_FAIXAS_PADRAO), null);
  assert.ok(validarNpsFaixas({ ancora: 30, saudavel: 30, em_risco: 20 }));
  assert.ok(validarNpsFaixas({ ancora: 40, saudavel: 20, em_risco: 25 }));
  assert.ok(validarNpsFaixas({ ancora: 51, saudavel: 30, em_risco: 20 }));
  assert.ok(validarNpsFaixas({ ancora: 40, saudavel: 30, em_risco: 0 }));
  assert.ok(validarNpsFaixas({ ancora: 40.5, saudavel: 30, em_risco: 20 }));
});

test("validarFinanceiro", () => {
  assert.equal(validarFinanceiro({ diasTolerancia: 0 }), null);
  assert.equal(validarFinanceiro({ diasTolerancia: 30 }), null);
  assert.ok(validarFinanceiro({ diasTolerancia: -1 }));
  assert.ok(validarFinanceiro({ diasTolerancia: 31 }));
  assert.ok(validarFinanceiro({ diasTolerancia: 2.5 }));
});

test("aplicarFaixasNps muda categoriaDoScore e volta ao padrão", () => {
  aplicarFaixasNps({ ancora: 45, saudavel: 35, em_risco: 25 });
  assert.equal(categoriaDoScore(43), "saudavel");
  assert.equal(categoriaDoScore(24), "critico");
  aplicarFaixasNps(NPS_FAIXAS_PADRAO);
  assert.equal(categoriaDoScore(43), "ancora");
  assert.equal(categoriaDoScore(19), "critico");
});

test("tolerância do financeiro é configurável", () => {
  assert.equal(diasDeTolerancia(), 5);
  assert.equal(statusDaParcela("2026-12-01", false, "2026-12-08"), "atrasado");
  definirTolerancia(10);
  assert.equal(statusDaParcela("2026-12-01", false, "2026-12-08"), "pendente");
  definirTolerancia(5);
});
```

Run: `node --test src/lib/regras.test.ts` → FAIL.

- [ ] **Step 2: `src/lib/regras.ts` (puro)**

```ts
// Regras editáveis no Admin (guardadas em app_config). O padrão é o valor que o sistema já usava.
export interface NpsFaixas { ancora: number; saudavel: number; em_risco: number }
/** Nota mínima de cada faixa (a nota máxima é 50; abaixo de em_risco é crítico). */
export const NPS_FAIXAS_PADRAO: NpsFaixas = { ancora: 40, saudavel: 30, em_risco: 20 };

export function validarNpsFaixas(f: NpsFaixas): string | null {
  const v = [f?.ancora, f?.saudavel, f?.em_risco];
  if (v.some((n) => !Number.isInteger(n) || n < 1 || n > 50)) return "Use números inteiros de 1 a 50.";
  if (!(f.ancora > f.saudavel && f.saudavel > f.em_risco)) return "Âncora precisa ser maior que Saudável, e Saudável maior que Em risco.";
  return null;
}

export interface FinanceiroRegras { diasTolerancia: number }
export const FINANCEIRO_PADRAO: FinanceiroRegras = { diasTolerancia: 5 };

export function validarFinanceiro(r: FinanceiroRegras): string | null {
  const n = r?.diasTolerancia;
  if (!Number.isInteger(n) || n < 0 || n > 30) return "Use um número inteiro de dias, de 0 a 30.";
  return null;
}
```

- [ ] **Step 3: `nps.ts`** (logo depois do array `NPS_SCORE_CATEGORIES`; o array continua exportado e é alterado no lugar, para as telas que o leem verem os novos limites)

```ts
import type { NpsFaixas } from "@/lib/regras";
```
(no topo; se `nps.ts` não tiver imports, usar `import type { NpsFaixas } from "./regras.ts";` para o teste rodar sem alias. Em todo este plano, módulos testados com `node --test` importam com caminho relativo e `.ts`.)

```ts
/** Aplica as notas mínimas do Admin nas 4 faixas (as faixas ficam na ordem âncora, saudável, em risco, crítico). */
export function aplicarFaixasNps(f: NpsFaixas): void {
  const minimos = [f.ancora, f.saudavel, f.em_risco, 0];
  NPS_SCORE_CATEGORIES.forEach((c, i) => {
    c.min = minimos[i];
    c.max = i === 0 ? 50 : minimos[i - 1] - 1;
  });
}
```

- [ ] **Step 4: `financeiro.ts`** — trocar

```ts
export const DIAS_DE_TOLERANCIA = 5;
```
por
```ts
let diasTolerancia = 5;
export const diasDeTolerancia = () => diasTolerancia;
/** Muda a tolerância (regra do Admin, chave financeiro_regras). */
export function definirTolerancia(n: number): void { diasTolerancia = n; }
```
e em `statusDaParcela` trocar `DIAS_DE_TOLERANCIA` por `diasTolerancia`. Conferir `grep -rn DIAS_DE_TOLERANCIA src` sem resultado.

Run: `node --test src/lib/regras.test.ts` → PASS; `npm test` → tudo passa.

- [ ] **Step 5: Carregar as regras ao abrir o sistema**

`src/lib/regrasConfig.ts`:

```ts
import { getConfig } from "@/lib/appConfig";
import { aplicarFaixasNps } from "@/lib/nps";
import { definirTolerancia } from "@/lib/financeiro";
import { FINANCEIRO_PADRAO, NPS_FAIXAS_PADRAO, validarFinanceiro, validarNpsFaixas } from "@/lib/regras";

/** Lê as regras do Admin e aplica. Devolve true se alguma difere do padrão (a tela deve recarregar). Valor inválido é ignorado. */
export async function carregarRegras(): Promise<boolean> {
  const [nps, fin] = await Promise.all([getConfig("nps_faixas", NPS_FAIXAS_PADRAO), getConfig("financeiro_regras", FINANCEIRO_PADRAO)]);
  let mudou = false;
  if (!validarNpsFaixas(nps) && JSON.stringify(nps) !== JSON.stringify(NPS_FAIXAS_PADRAO)) { aplicarFaixasNps(nps); mudou = true; }
  if (!validarFinanceiro(fin) && fin.diasTolerancia !== FINANCEIRO_PADRAO.diasTolerancia) { definirTolerancia(fin.diasTolerancia); mudou = true; }
  return mudou;
}
```

Em `src/routes/_authenticated.tsx`, dentro de `AuthenticatedLayout`, logo depois de `const recarregarPagina = ...`:

```tsx
  // Regras do Admin (faixas do NPS, tolerância do Financeiro): aplica ao abrir; se mudou algo, remonta a tela uma vez.
  useEffect(() => { void carregarRegras().then((mudou) => { if (mudou) recarregarPagina(); }).catch(() => {}); }, [recarregarPagina]);
```
e `import { carregarRegras } from "@/lib/regrasConfig";`.

- [ ] **Step 6: Cards do Admin**

`src/components/admin/RegrasCards.tsx`:

```tsx
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConfig } from "@/lib/appConfig";
import { aplicarFaixasNps } from "@/lib/nps";
import { definirTolerancia } from "@/lib/financeiro";
import { FINANCEIRO_PADRAO, NPS_FAIXAS_PADRAO, validarFinanceiro, validarNpsFaixas, type FinanceiroRegras, type NpsFaixas } from "@/lib/regras";

const num = (t: string) => (t.trim() === "" ? NaN : Number(t));

export function NpsFaixasCard() {
  const [salvo, salvar, carregando] = useConfig<NpsFaixas>("nps_faixas", NPS_FAIXAS_PADRAO);
  const [t, setT] = useState({ ancora: "", saudavel: "", em_risco: "" });
  useEffect(() => { setT({ ancora: String(salvo.ancora), saudavel: String(salvo.saudavel), em_risco: String(salvo.em_risco) }); }, [salvo]);
  const gravar = async (f: NpsFaixas) => {
    const erro = validarNpsFaixas(f);
    if (erro) { toast.error(erro); return; }
    try { await salvar(f); aplicarFaixasNps(f); toast.success("Faixas do NPS salvas"); } catch (e) { toast.error((e as Error).message || "Erro ao salvar"); }
  };
  const campo = (k: keyof NpsFaixas, rotulo: string) => (
    <div className="space-y-1">
      <Label htmlFor={`nps-${k}`}>{rotulo}</Label>
      <Input id={`nps-${k}`} inputMode="numeric" className="w-28" value={t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value })} />
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Faixas de classificação</CardTitle>
        <CardDescription>Nota mínima (de 0 a 50) de cada faixa. Abaixo de "Em risco" o cliente é crítico. Vale na aba NPS, em Clientes e na exportação.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-4">{campo("ancora", "Âncora a partir de")}{campo("saudavel", "Saudável a partir de")}{campo("em_risco", "Em risco a partir de")}</div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={carregando} onClick={() => void gravar({ ancora: num(t.ancora), saudavel: num(t.saudavel), em_risco: num(t.em_risco) })}>Salvar</Button>
          <Button variant="outline" disabled={carregando} onClick={() => void gravar(NPS_FAIXAS_PADRAO)}>Restaurar padrão (40, 30, 20)</Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function FinanceiroRegrasCard() {
  const [salvo, salvar, carregando] = useConfig<FinanceiroRegras>("financeiro_regras", FINANCEIRO_PADRAO);
  const [dias, setDias] = useState("");
  useEffect(() => { setDias(String(salvo.diasTolerancia)); }, [salvo]);
  const gravar = async (r: FinanceiroRegras) => {
    const erro = validarFinanceiro(r);
    if (erro) { toast.error(erro); return; }
    try { await salvar(r); definirTolerancia(r.diasTolerancia); toast.success("Tolerância salva"); } catch (e) { toast.error((e as Error).message || "Erro ao salvar"); }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tolerância do atraso</CardTitle>
        <CardDescription>Dias depois do vencimento em que a parcela ainda aparece como pendente. Passou disso, vira atrasada (Financeiro, Hoje e sino de avisos).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="fin-dias">Dias de tolerância</Label>
          <Input id="fin-dias" inputMode="numeric" className="w-28" value={dias} onChange={(e) => setDias(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={carregando} onClick={() => void gravar({ diasTolerancia: num(dias) })}>Salvar</Button>
          <Button variant="outline" disabled={carregando} onClick={() => void gravar(FINANCEIRO_PADRAO)}>Restaurar padrão (5 dias)</Button>
        </div>
      </CardContent>
    </Card>
  );
}
```

Em `admin.tsx`, importar `{ NpsFaixasCard, FinanceiroRegrasCard } from "@/components/admin/RegrasCards"` e acrescentar, depois do `TabsContent value="instagram"`:

```tsx
          <TabsContent value="nps" className="mt-0 space-y-6">
            <NpsFaixasCard />
          </TabsContent>

          <TabsContent value="financeiro" className="mt-0 space-y-6">
            <FinanceiroRegrasCard />
          </TabsContent>
```

- [ ] **Step 7: Verificar**

Run: `npx tsc --noEmit -p . && npm test` → passa.
Playwright (script manual): em `/admin?secao=nps` salvar 45/35/25, abrir `/nps` e conferir a legenda; restaurar. Em `/admin?secao=financeiro` salvar 10 e restaurar. Valor inválido (35, 40, 20) mostra o aviso e não grava. Confirmar no banco: `select valor from app_config where chave in ('nps_faixas','financeiro_regras')` volta ao padrão depois do teste (apagar as linhas de teste).

- [ ] **Step 8: Commit**

```bash
git add src/lib/regras.ts src/lib/regras.test.ts src/lib/regrasConfig.ts src/lib/nps.ts src/lib/financeiro.ts src/components/admin/RegrasCards.tsx src/routes/_authenticated.tsx src/routes/_authenticated/admin.tsx
git commit -m "feat(admin): faixas do NPS e tolerância do Financeiro editáveis"
```

---

### Task 3: Seções Checklist, Taxas e Fluxogramas

**Files:**
- Create: `src/components/admin/ChecklistAdminSecao.tsx`, `src/components/admin/TaxasAdminCard.tsx`
- Modify: `src/lib/taxasGuardadas.ts` (nova `atualizarTaxa`), `src/components/fluxos/TemasFluxo.tsx` (novo `FluxosTemasCard`), `src/routes/_authenticated/admin.tsx`

**Interfaces:**
- Consumes: `listarTemplates`, `listarPassosPadrao`, `TemplateChecklist`, `PassoPadrao` (`src/lib/checklistApi.ts`); `TemplatesChecklist({templates, padroes, onMudou})`, `PassosPadrao({padroes, onMudou})`; `fetchTaxas`, `excluirTaxa`, `traduzErroTaxa`, `TaxaTemplate` (`taxasGuardadas.ts`); `Metodo = "fora" | "dentro"` (`taxas.ts`); `TemasLista`, `apiTemasFluxo`.
- Produces: `ChecklistAdminSecao()`, `TaxasAdminCard()`, `FluxosTemasCard()`, `atualizarTaxa(id: string, campos: Omit<TaxaTemplate,"id">): Promise<void>`.

- [ ] **Step 1: `atualizarTaxa`** em `src/lib/taxasGuardadas.ts` (no fim do arquivo)

```ts
/** Edita um template pelo id (nome, taxa e método). Nome repetido falha pela chave única do banco. */
export async function atualizarTaxa(id: string, campos: Omit<TaxaTemplate, "id">): Promise<void> {
  const { error } = await tabela().update({ nome: campos.nome.trim(), taxa: campos.taxa, metodo: campos.metodo }).eq("id", id);
  if (error) throw error;
}
```

- [ ] **Step 2: Card de Taxas**

`src/components/admin/TaxasAdminCard.tsx`:

```tsx
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { atualizarTaxa, excluirTaxa, fetchTaxas, traduzErroTaxa, type TaxaTemplate } from "@/lib/taxasGuardadas";
import type { Metodo } from "@/lib/taxas";

function Linha({ t, onMudou }: { t: TaxaTemplate; onMudou: () => void }) {
  const [nome, setNome] = useState(t.nome);
  const [taxa, setTaxa] = useState(String(t.taxa).replace(".", ","));
  const [metodo, setMetodo] = useState<Metodo>(t.metodo);
  const [apagar, setApagar] = useState(false);
  const valor = Number(taxa.replace(",", "."));
  const mudou = nome.trim() !== t.nome || valor !== t.taxa || metodo !== t.metodo;
  const salvar = async () => {
    if (!nome.trim()) { toast.error("Dê um nome ao template."); return; }
    if (!(valor > 0 && valor < 100)) { toast.error("A taxa precisa ficar entre 0 e 100."); return; }
    try { await atualizarTaxa(t.id, { nome, taxa: valor, metodo }); toast.success("Template atualizado"); onMudou(); }
    catch (e) { toast.error(/duplicate|unique/i.test(String((e as Error).message)) ? "Já existe um template com esse nome." : traduzErroTaxa(e)); }
  };
  const excluir = async () => {
    if (!apagar) { setApagar(true); return; }
    try { await excluirTaxa(t.id); toast.success(`"${t.nome}" excluído`); onMudou(); } catch (e) { toast.error(traduzErroTaxa(e)); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
      <Input className="min-w-[10rem] flex-1" aria-label="Nome do template" value={nome} onChange={(e) => setNome(e.target.value)} />
      <Input className="w-24" inputMode="decimal" aria-label="Taxa em porcentagem" value={taxa} onChange={(e) => setTaxa(e.target.value)} />
      <Select value={metodo} onValueChange={(v) => setMetodo(v as Metodo)}>
        <SelectTrigger className="w-32" aria-label="Método"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="fora">Por fora</SelectItem><SelectItem value="dentro">Por dentro</SelectItem></SelectContent>
      </Select>
      <Button disabled={!mudou} onClick={() => void salvar()}>Salvar</Button>
      {apagar
        ? <Button variant="destructive" onClick={() => void excluir()} onBlur={() => setApagar(false)} autoFocus>Confirmar exclusão</Button>
        : <Button variant="ghost" size="icon" aria-label="Excluir template" onClick={() => void excluir()}><Trash2 className="h-4 w-4" /></Button>}
    </div>
  );
}

/** Modelos de taxa da Calculadora (Admin). Criar continua na aba, pelo botão de salvar o cálculo. */
export function TaxasAdminCard() {
  const [lista, setLista] = useState<TaxaTemplate[] | null>(null);
  const carregar = useCallback(async () => {
    try { setLista(await fetchTaxas()); } catch (e) { toast.error(traduzErroTaxa(e)); setLista([]); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Modelos de taxa</CardTitle>
        <CardDescription>Os modelos que aparecem como botões na Calculadora de taxas. Para criar um novo, calcule na aba e salve o modelo.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {lista === null ? <p className="text-sm text-muted-foreground">Carregando…</p>
          : lista.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum modelo salvo ainda.</p>
          : lista.map((t) => <Linha key={`${t.id}:${t.nome}:${t.taxa}:${t.metodo}`} t={t} onMudou={() => void carregar()} />)}
      </CardContent>
    </Card>
  );
}
```

(Conferir no código de `taxas.tsx` o rótulo exato de `fora`/`dentro` nos botões e usar o mesmo texto nos `SelectItem`.)

- [ ] **Step 3: Card de Fluxogramas**

Em `src/components/fluxos/TemasFluxo.tsx`, acrescentar imports `Card, CardContent, CardDescription, CardHeader, CardTitle` de `@/components/ui/card` e no fim:

```tsx
/** Card da seção "Fluxogramas" do Admin. */
export function FluxosTemasCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Temas dos quadros</CardTitle>
        <CardDescription>Os filtros da aba Fluxogramas, nesta ordem. Ao excluir um tema, os quadros dele ficam em "Sem tema".</CardDescription>
      </CardHeader>
      <CardContent><TemasLista api={apiTemasFluxo} /></CardContent>
    </Card>
  );
}
```

- [ ] **Step 4: Seção do Checklist**

`src/components/admin/ChecklistAdminSecao.tsx`:

```tsx
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PassosPadrao } from "@/components/checklist/PassosPadrao";
import { TemplatesChecklist } from "@/components/checklist/TemplatesChecklist";
import { listarPassosPadrao, listarTemplates, type PassoPadrao, type TemplateChecklist } from "@/lib/checklistApi";

/** Templates e passos padrão do Checklist de onboarding (os mesmos editores da aba). */
export function ChecklistAdminSecao() {
  const [templates, setTemplates] = useState<TemplateChecklist[]>([]);
  const [padroes, setPadroes] = useState<PassoPadrao[]>([]);
  const carregar = useCallback(async () => {
    try { const [t, p] = await Promise.all([listarTemplates(), listarPassosPadrao()]); setTemplates(t); setPadroes(p); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao carregar"); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  return (
    <>
      <Card>
        <CardHeader><CardTitle>Templates</CardTitle><CardDescription>Os modelos de passos para cada combinação de plataformas.</CardDescription></CardHeader>
        <CardContent><TemplatesChecklist templates={templates} padroes={padroes} onMudou={() => void carregar()} /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Passos padrão</CardTitle><CardDescription>As sugestões que aparecem ao digitar um passo no checklist.</CardDescription></CardHeader>
        <CardContent><PassosPadrao padroes={padroes} onMudou={() => void carregar()} /></CardContent>
      </Card>
    </>
  );
}
```

- [ ] **Step 5: Ligar no admin.tsx**

Importar `ChecklistAdminSecao`, `TaxasAdminCard`, `FluxosTemasCard` e acrescentar depois do `TabsContent value="notas"`:

```tsx
          <TabsContent value="taxas" className="mt-0 space-y-6">
            <TaxasAdminCard />
          </TabsContent>

          <TabsContent value="checklist" className="mt-0 space-y-6">
            <ChecklistAdminSecao />
          </TabsContent>

          <TabsContent value="fluxogramas" className="mt-0 space-y-6">
            <FluxosTemasCard />
          </TabsContent>
```

- [ ] **Step 6: Verificar**

Run: `npx tsc --noEmit -p . && npm test`.
Playwright: `/admin?secao=checklist` abre os templates e os passos padrão e salva um template "(teste)"; `/admin?secao=taxas` edita um modelo "(teste)" criado na aba e exclui com dois cliques; `/admin?secao=fluxogramas` cria, renomeia e apaga um tema "(teste)". Apagar os dados de teste.

- [ ] **Step 7: Commit**

```bash
git add src/lib/taxasGuardadas.ts src/components/admin/ChecklistAdminSecao.tsx src/components/admin/TaxasAdminCard.tsx src/components/fluxos/TemasFluxo.tsx src/routes/_authenticated/admin.tsx
git commit -m "feat(admin): seções Checklist, Taxas e Fluxogramas"
```

---

### Task 4: Seções Relatórios e Atendimento (atalhos para os diálogos)

**Files:**
- Create: `src/components/admin/AtalhosAdminSecoes.tsx`
- Modify: `src/routes/_authenticated/relatorios.tsx` (`Route`, efeito de abertura), `src/routes/_authenticated/atendimento.tsx` (`Route`, efeito), `src/routes/_authenticated/admin.tsx`

**Interfaces:**
- Produces: rota `/relatorios` com `validateSearch → { config?: "metricas" | "ocultar" }`; rota `/atendimento` com `{ config?: "clientes" }`; `RelatoriosAdminSecao()`, `AtendimentoAdminSecao()`.

- [ ] **Step 1: Relatórios aceita `?config=`**

Em `relatorios.tsx` trocar

```tsx
export const Route = createFileRoute("/_authenticated/relatorios")({ component: RelatoriosPage });
```
por
```tsx
export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: (s: Record<string, unknown>): { config?: "metricas" | "ocultar" } => ({
    config: s.config === "metricas" || s.config === "ocultar" ? s.config : undefined,
  }),
  component: RelatoriosPage,
});
```
Dentro de `RelatoriosPage`, depois das declarações de `dlgMet`/`dlgVis` e do estado `carregou`:

```tsx
  // Atalho vindo do Admin (/relatorios?config=metricas|ocultar): abre o diálogo quando os dados já carregaram e limpa o parâmetro.
  const { config } = Route.useSearch();
  const irPara = useNavigate({ from: "/relatorios" });
  useEffect(() => {
    if (!config || !carregou) return;
    if (config === "metricas") setDlgMet(true); else setDlgVis(true);
    void irPara({ search: {}, replace: true });
  }, [config, carregou, irPara]);
```
(importar `useNavigate` de `@tanstack/react-router`).

- [ ] **Step 2: Atendimento aceita `?config=clientes`**

Mesma forma: `validateSearch: (s) => ({ config: s.config === "clientes" ? "clientes" as const : undefined })`; no componente `Atendimento`, depois de `const [aba, setAba] = useEstadoF5(...)`:

```tsx
  const { config } = Route.useSearch();
  const irPara = useNavigate({ from: "/atendimento" });
  useEffect(() => {
    if (config !== "clientes") return;
    setAba("clientes");
    void irPara({ search: {}, replace: true });
  }, [config, setAba, irPara]);
```
(importar `useNavigate`.)

- [ ] **Step 3: Seções do Admin**

`src/components/admin/AtalhosAdminSecoes.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function RelatoriosAdminSecao() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Relatórios</CardTitle>
        <CardDescription>Estes ajustes abrem direto na aba Relatórios, onde ficam os dados de cada cliente.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div><p className="font-medium">Métricas por template</p><p className="mb-2 text-muted-foreground">Quais números cada plataforma mostra no relatório.</p>
          <Button asChild variant="outline"><Link to="/relatorios" search={{ config: "metricas" }}>Abrir métricas</Link></Button></div>
        <div><p className="font-medium">Visibilidade</p><p className="mb-2 text-muted-foreground">Clientes e agências que ficam fora dos relatórios.</p>
          <Button asChild variant="outline"><Link to="/relatorios" search={{ config: "ocultar" }}>Abrir visibilidade</Link></Button></div>
        <div><p className="font-medium">Envio</p><p className="mb-2 text-muted-foreground">Sequências e modelos de mensagem ficam na aba Envio.</p>
          <Button asChild variant="outline"><Link to="/relatorios" search={{}}>Abrir Relatórios</Link></Button></div>
      </CardContent>
    </Card>
  );
}

export function AtendimentoAdminSecao() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Atendimento</CardTitle>
        <CardDescription>Grupo de WhatsApp de cada cliente (o mesmo usado em Relatórios e Checklist), clientes ocultos e arquivados.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline"><Link to="/atendimento" search={{ config: "clientes" }}>Abrir clientes do Atendimento</Link></Button>
      </CardContent>
    </Card>
  );
}
```

Em `admin.tsx` importar os dois e acrescentar `TabsContent` `relatorios` e `atendimento` (mesmo formato do Task 3).

- [ ] **Step 4: Verificar**

Run: `npx tsc --noEmit -p . && npm test`.
Playwright: no Admin clicar "Abrir métricas" abre o diálogo de métricas em `/relatorios`; "Abrir visibilidade" abre o de visibilidade; "Abrir clientes do Atendimento" cai na subaba Clientes; a URL fica sem `?config=`; abrir `/relatorios` sem parâmetro continua normal.

- [ ] **Step 5: Commit**

```bash
git add src/components/admin/AtalhosAdminSecoes.tsx src/routes/_authenticated/relatorios.tsx src/routes/_authenticated/atendimento.tsx src/routes/_authenticated/admin.tsx
git commit -m "feat(admin): seções Relatórios e Atendimento com atalho para os ajustes"
```

---

### Task 5: Botão "Configurar no Admin" nas abas, roteiro de tela, cofre

**Files:**
- Create: `src/components/admin/ConfigurarNoAdmin.tsx`, `tools/auditoria-mobile/testar-admin-paineis.mjs`
- Modify: `src/routes/_authenticated/{checklist,taxas,nps,financeiro,relatorios,atendimento}.tsx` e a rota de Fluxogramas (`grep -ln "TemasFluxoDialog" src/routes -r`), cofre `_knowledge/modulos/admin.md`, `_memory/current-state.md`, `_memory/historico.md`

**Interfaces:**
- Consumes: `Secao` (`src/lib/adminSecoes.ts`).
- Produces: `ConfigurarNoAdmin({secao}: {secao: Secao})`.

- [ ] **Step 1: Componente**

`src/components/admin/ConfigurarNoAdmin.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Secao } from "@/lib/adminSecoes";

/** Atalho da aba para a seção dela no Admin. */
export function ConfigurarNoAdmin({ secao }: { secao: Secao }) {
  return (
    <Button asChild variant="outline" size="sm" className="gap-1.5">
      <Link to="/admin" search={{ secao }}><Settings className="h-4 w-4" />Configurar no Admin</Link>
    </Button>
  );
}
```

- [ ] **Step 2: Colocar nas abas**

Em cada cabeçalho (linhas do `<h1>`: checklist.tsx:78, taxas.tsx:121, nps.tsx:200, financeiro.tsx:591, relatorios.tsx:222, atendimento.tsx:188, fluxogramas) pôr `<ConfigurarNoAdmin secao="checklist" />` (e `taxas`, `nps`, `financeiro`, `relatorios`, `atendimento`, `fluxogramas`) como último item da área de ações do cabeçalho; se o cabeçalho não tiver área de ações, envolver o título e o botão em `<div className="flex flex-wrap items-center justify-between gap-2">`. Conferir cada aba a 1366 e 390 px: o botão não pode quebrar o layout nem cobrir outros botões.

- [ ] **Step 3: Roteiro de tela**

`tools/auditoria-mobile/testar-admin-paineis.mjs` (modelo: `testar-checklist-ordem.mjs`; mesmo `CHROME`, `abrirEstavel`, `conectar`). Conferências:
1. Para cada id de `SECOES` (importar de `src/lib/adminSecoes.ts` não funciona no Node puro com alias; listar os 22 ids no script): abrir `/admin?secao=<id>` e exigir título da seção visível (`getByRole("button", {name: rotulo})` com `aria-current=page` a 1366 px, `getByLabel("Seção do Admin")` a 390 px) e zero erros de console.
2. NPS: salvar 45/35/25, abrir `/nps` e conferir que a legenda mostra "45", restaurar (padrão) e conferir "40"; `select valor from app_config where chave='nps_faixas'` e apagar a linha no fim.
3. Financeiro: salvar 10, conferir o toast, restaurar; apagar a linha `financeiro_regras`.
4. Valor inválido (40, 30, 30) mostra o toast de erro e não grava.
5. Botão "Configurar no Admin" em cada aba leva para `/admin?secao=<id>` certo.
6. `MOBILE=1` roda tudo a 390 px. Sem envio de WhatsApp.

Run: `cd tools/auditoria-mobile && SITE=http://127.0.0.1:5199 npm run teste -- testar-admin-paineis.mjs` (e com `MOBILE=1`) → TUDO OK. Rodar também `varrer-aparencias.mjs` em `/admin?secao=checklist` e `/admin?secao=nps` nas 3 aparências, claro e escuro.

- [ ] **Step 4: Cofre**

Reescrever `_knowledge/modulos/admin.md` (seções novas, navegação, chaves `nps_faixas` e `financeiro_regras`, o que fica de fora, pendência do plano B do CRM e do plano C de Relatórios), acrescentar a entrada no topo de `_memory/historico.md` e a linha de `_memory/current-state.md` (manter abaixo de 8.000 caracteres).

- [ ] **Step 5: Commit e publicação**

```bash
git add src/components/admin/ConfigurarNoAdmin.tsx src/routes tools/auditoria-mobile/testar-admin-paineis.mjs
git commit -m "feat(admin): botão Configurar no Admin nas abas e roteiro de tela"
git push origin main
```
Depois: comentar na issue do Admin com o que foi feito e o que falta (plano B do CRM).

---

## Self-review

- **Spec:** navegação (T1), regras em `app_config` para NPS e Financeiro (T2, com a correção de escopo explicada), Checklist/Taxas/Fluxogramas (T3), Relatórios/Atendimento (T4, por atalho, desvio explicado), botões e testes (T5). CRM fica no plano B. Faltam do spec: nada além dos desvios listados.
- **Placeholders:** nenhum. Os dois pontos que dependem de leitura no momento (rótulo de `fora`/`dentro` no T3 e o cabeçalho exato de cada aba no T5) têm instrução objetiva e conferência visual.
- **Tipos:** `Secao`, `NpsFaixas`, `FinanceiroRegras`, `aplicarFaixasNps`, `definirTolerancia`, `carregarRegras`, `atualizarTaxa` com a mesma assinatura em todas as tarefas.
