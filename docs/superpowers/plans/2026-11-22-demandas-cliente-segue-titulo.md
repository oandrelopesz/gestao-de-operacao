# Demandas: cliente segue o título editado — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ao editar o título de uma demanda no painel, o cliente acompanha o título (sai o que só estava pelo nome antigo, entra o que o novo cita), e o começo de um nome ("Grazi") passa a reconhecer o cliente ("Graziela Matana").

**Architecture:** Duas mudanças em `src/lib/clienteNoTitulo.ts` (regras puras, testadas com `node --test`): começo de palavra do nome vira forma reconhecida, e uma função nova `clientesAoEditarTitulo` calcula a troca. O painel da demanda (`DemandaDrawer.tsx`) chama a função no blur do título e grava título e clientes no mesmo `update`. Nada muda no banco.

**Tech Stack:** TypeScript, React, `node:test`, Supabase JS, `sonner` (toast).

**Spec:** não há spec separada. O pedido do André (22/11/2026) está em "Requisitos" abaixo. A regra que este plano estende está no cofre: `C:\Users\Andre\Sistemas\Gestão de Operação\Obsidian Gestão de Operação\Gestão de Operação\_decisions\2026-10-27-cliente-pelo-titulo-nas-demandas.md` (leia antes; a linha "Não vale para: editar título no painel" deixa de valer). Plano anterior: `docs/superpowers/plans/2026-10-27-demandas-cliente-pelo-titulo.md`.

## Requisitos (pedido do André, 22/11/2026)

1. Ele escreveu "Editar vídeos Grazi" e o sistema não soube que era a Graziela Matana. Ao editar o título, o sistema deve entender e atribuir o cliente certo, sem apagar e recriar a demanda e sem atribuir à mão.
2. Se a demanda foi criada com o nome de um cliente errado, editar o título troca o cliente: tira um e põe o outro, sozinho.

## Global Constraints

- Tudo em português do Brasil: comentários, mensagens de commit, textos da tela.
- `src/lib/clienteNoTitulo.ts` continua puro: só importa outros arquivos puros de `src/lib` com caminho relativo e extensão `.ts` (como `src/lib/agendadas.ts` faz). Nada de `@/` nem de Supabase nele.
- Testes: `node --test src/lib/<arquivo>.test.ts`; a suíte toda é `npm test` (roda `src/lib/*.test.ts`). Tipos: `npx tsc --noEmit`.
- Nada muda no banco: sem migration.
- Regras já decididas que continuam: palavra inteira, sem acento, sem diferença de maiúsculas; forma que serve para mais de um cliente não decide; a citação mais longa ganha; só clientes (não agências).
- Escolha à mão manda: demanda Pessoal ou de agência (`agencia_id`) nunca é mexida pelo automático.
- `git push` em `main` publica o site (Cloudflare). Só com OK do André.
- Commits terminam com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Backlog é GitHub Issues (`gh`). Ver `CLAUDE.md` do repo.

## Decisões deste plano (defaults; o André pode mudar)

- **Começo do nome:** uma palavra do título com 4 letras ou mais que é o começo de uma palavra própria (não genérica) de um único cliente reconhece esse cliente. "Grazi" → Graziela Matana; "Gra" (3 letras) não. Nome inteiro de outro cliente tem prioridade ("Dani" segue sendo a Dani Arruda mesmo com uma "Daniela" no cadastro). **Medição (22/11/2026, 480 demandas reais, 81 abertas e 399 concluídas):** a regra acrescenta 1 reconhecimento ("Editar vídeos Grazi" → Graziela Matana, certo) e nenhum errado.
- **Troca ao editar:** só age quando o título novo cita pelo menos um cliente e os clientes citados mudaram. Sai quem estava citado no título antigo e não está no novo; entra quem o novo cita. Cliente escolhido à mão (não citado no título antigo) fica. Título novo sem cliente reconhecido não tira ninguém.
- **Aviso:** quando troca, aparece o toast "Cliente: <nomes>", para a troca automática não passar despercebida.

## File Structure

- Modify: `src/lib/clienteNoTitulo.ts` — começo de palavra como forma reconhecida (Task 1) e `clientesAoEditarTitulo` (Task 2).
- Modify: `src/lib/clienteNoTitulo.test.ts` — testes das duas regras.
- Modify: `src/components/demandas/DemandaDrawer.tsx` — `handleTitleBlur` usa `clientesAoEditarTitulo` e mostra o toast (Task 2).
- Sem arquivo novo no repo. Um script de medição só leitura fica na pasta de rascunho da sessão (não vai para o git).

---

### Task 1: Começo do nome reconhece o cliente ("Grazi" → Graziela Matana)

**Files:**
- Modify: `src/lib/clienteNoTitulo.ts` (nova função `prefixosDoNome` e o laço de `donos` em `clientesNoTitulo`, linhas 60-67 hoje)
- Test: `src/lib/clienteNoTitulo.test.ts` (acrescentar no fim)

**Interfaces:**
- Consumes: nada de outras tasks.
- Produces: `clientesNoTitulo(titulo: string, clientes: ClienteNome[]): string[]` com a mesma assinatura, agora reconhecendo começo de palavra. `ClienteNome` = `{ id: string; nome: string }` (já existe).

- [ ] **Step 0: Issue no GitHub**

```bash
gh issue list --state all --search "cliente título editar"
gh issue view 1 --json labels --jq '.labels[].name'
```

Se não houver issue igual, crie uma com o mesmo rótulo da #1 (troque `<rótulo>` pelo nome que o comando acima mostrou):

```bash
gh issue create --title "Demandas: cliente segue o título editado e reconhece começo do nome" --label "<rótulo>" --body "Pedido do André (22/11/2026): ao editar o título no painel, o cliente acompanha o título (sai o do nome antigo, entra o do novo) e \"Grazi\" reconhece a Graziela Matana.

Critério de aceite:
- \"Editar vídeos Grazi\" nasce com Graziela Matana.
- Editar \"Subir criativos Amuny\" para \"Subir criativos Frutaria\" troca Amuny por Frutaria, com aviso.
- Pessoal, agência e cliente escolhido à mão não são mexidos.

Plano: docs/superpowers/plans/2026-11-22-demandas-cliente-segue-titulo.md"
```

Anote o número `n` da issue e comente nela que o trabalho começou: `gh issue comment <n> --body "Começando pela Task 1 do plano."`

- [ ] **Step 1: Medição de base (antes de mudar o código)**

Crie, na pasta de rascunho da sessão (fora do repo), o arquivo `divergencias.mjs`. Ele lista os títulos reais em que o reconhecimento aponta um cliente que a demanda não tem. É só leitura; a senha do banco fica em `%USERPROFILE%\.gestao\db.json` e não é impressa. Troque `<REPO>` pelo caminho do repo com barras normais (`C:/Users/Andre/Sistemas/Gestão de Operação/gestao-de-operacao`).

```js
// Títulos reais em que o reconhecimento aponta cliente que a demanda NÃO tem. Só leitura.
import { conectar } from "file:///<REPO>/tools/migracao/conexao.mjs";
import { clientesNoTitulo } from "file:///<REPO>/src/lib/clienteNoTitulo.ts";

const c = await conectar();
const clientes = (await c.query("select id, nome from clientes")).rows;
const demandas = (await c.query(
  "select titulo, cliente_id, clientes_extras, pessoal from demandas union all " +
  "select titulo, cliente_id, clientes_extras, pessoal from demanda_conclusoes")).rows;
await c.end();
const nome = Object.fromEntries(clientes.map((x) => [x.id, x.nome]));
let n = 0;
for (const d of demandas) {
  const tem = [d.cliente_id, ...(d.clientes_extras ?? [])].filter(Boolean);
  const errados = clientesNoTitulo(d.titulo, clientes).filter((id) => !tem.includes(id));
  if (errados.length && !d.pessoal) { n++; console.log(JSON.stringify(d.titulo), "->", errados.map((id) => nome[id]).join(", ")); }
}
console.log("divergencias:", n, "de", demandas.length);
```

Rode a partir do repo (o `pg` vem da `node_modules` dele) e guarde a saída:

```bash
node "<RASCUNHO>/divergencias.mjs" > "<RASCUNHO>/divergencias-antes.txt"
tail -1 "<RASCUNHO>/divergencias-antes.txt"
```

Expected: uma linha `divergencias: N de M` (em 22/11/2026 era `24 de 480`; são demandas antigas e da agência Effect).

- [ ] **Step 2: Escrever os testes que falham**

Acrescente no fim de `src/lib/clienteNoTitulo.test.ts`:

```ts
test("começo de palavra própria do nome, com 4 letras ou mais: Grazi é a Graziela Matana", () => {
  const lista = [...CLIENTES, { id: "Graziela Matana", nome: "Graziela Matana" }];
  assert.deepEqual(clientesNoTitulo("Editar vídeos Grazi", lista), ["Graziela Matana"]);
  assert.deepEqual(clientesNoTitulo("Reestruturar campanhas Amun", lista), ["Dra Amuny Gobato"]);
  assert.deepEqual(clientesNoTitulo("Editar vídeos Gra", lista), []); // 3 letras: curto demais
  assert.deepEqual(clientesNoTitulo("Subir vídeos Guil", lista), []); // começo dos dois Guilhermes: não decide
});

test("começo de palavra não rouba nome inteiro de outro cliente nem vale para palavra genérica", () => {
  const lista = [{ id: "Dani Arruda", nome: "Dani Arruda" }, { id: "Daniela Souza", nome: "Daniela Souza" }];
  assert.deepEqual(clientesNoTitulo("Relatório Dani", lista), ["Dani Arruda"]);
  assert.deepEqual(clientesNoTitulo("Relatório Danie", lista), ["Daniela Souza"]);
  assert.deepEqual(clientesNoTitulo("Agendar fisio", [{ id: "F", nome: "Fisioterapia Ativa" }]), []);
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `node --test src/lib/clienteNoTitulo.test.ts`
Expected: os 2 testes novos falham (ex.: `Editar vídeos Grazi` devolve `[]` em vez de `["Graziela Matana"]`); os 6 antigos passam.

- [ ] **Step 4: Implementar**

Em `src/lib/clienteNoTitulo.ts`, logo depois da função `formasDoNome` (antes de `export function clientesNoTitulo`), acrescente:

```ts
/**
 * Começos das palavras próprias do nome, com 4 letras ou mais ("graziela" → "graz", "grazi", "grazie", "graziel"):
 * o André abrevia ("Editar vídeos Grazi"). Palavra genérica não gera começo, e começo que é palavra genérica não conta.
 * Medido em 22/11/2026 nas 480 demandas reais (abertas e concluídas): 1 reconhecimento novo, certo, nenhum errado.
 * ponytail: começo de palavra comum pode puxar cliente (ex.: "fruta" de Frutaria); se acontecer, a palavra vai em GENERICAS.
 */
function prefixosDoNome(nome: string): string[] {
  const saida: string[] = [];
  for (const w of normalizar(nome).split(" ")) {
    if (GENERICAS.has(w)) continue;
    for (let n = 4; n < w.length; n++) {
      const p = w.slice(0, n);
      if (!GENERICAS.has(p)) saida.push(p);
    }
  }
  return saida;
}
```

E troque o começo de `clientesNoTitulo`, que hoje é:

```ts
export function clientesNoTitulo(titulo: string, clientes: ClienteNome[]): string[] {
  const donos = new Map<string, Set<string>>();
  for (const c of clientes) {
    for (const f of formasDoNome(c.nome)) {
      if (!donos.has(f)) donos.set(f, new Set());
      donos.get(f)!.add(c.id);
    }
  }
```

por:

```ts
export function clientesNoTitulo(titulo: string, clientes: ClienteNome[]): string[] {
  const juntar = (mapa: Map<string, Set<string>>, forma: string, id: string) => {
    if (!mapa.has(forma)) mapa.set(forma, new Set());
    mapa.get(forma)!.add(id);
  };
  const donos = new Map<string, Set<string>>();
  for (const c of clientes) for (const f of formasDoNome(c.nome)) juntar(donos, f, c.id);
  // Começo de palavra só vale onde não é a forma inteira de nenhum cliente: "Dani" segue sendo a Dani Arruda
  const prefixos = new Map<string, Set<string>>();
  for (const c of clientes) for (const p of prefixosDoNome(c.nome)) juntar(prefixos, p, c.id);
  for (const [p, ids] of prefixos) if (!donos.has(p)) donos.set(p, ids);
```

O resto da função (a partir de `const texto = ...`) não muda: forma com mais de um dono continua não decidindo, e a citação mais longa continua ganhando.

- [ ] **Step 5: Rodar e ver passar**

Run: `node --test src/lib/clienteNoTitulo.test.ts`
Expected: todos passam (8 testes), 0 falhas.

- [ ] **Step 6: Medição depois**

```bash
node "<RASCUNHO>/divergencias.mjs" > "<RASCUNHO>/divergencias-depois.txt"
diff "<RASCUNHO>/divergencias-antes.txt" "<RASCUNHO>/divergencias-depois.txt" && echo IGUAL
```

Expected: `IGUAL`. Se aparecer título novo, a regra puxou cliente errado: ponha a palavra que causou em `GENERICAS` (com a mesma explicação de `ponytail:` que já existe lá), rode de novo os Steps 5 e 6 e cite o caso no relatório.

- [ ] **Step 7: Suíte e tipos**

Run: `npm test` e `npx tsc --noEmit`
Expected: 0 falhas; `tsc` sem erros.

- [ ] **Step 8: Commit**

```bash
git add src/lib/clienteNoTitulo.ts src/lib/clienteNoTitulo.test.ts
git commit -m "feat(demandas): comeco do nome reconhece o cliente (Grazi -> Graziela Matana)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Editar o título troca o cliente

**Files:**
- Modify: `src/lib/clienteNoTitulo.ts` (import no topo, comentário do topo e função nova no fim)
- Modify: `src/components/demandas/DemandaDrawer.tsx` (imports nas linhas 44-48 hoje; `handleTitleBlur`, linhas 132-136 hoje)
- Test: `src/lib/clienteNoTitulo.test.ts`

**Interfaces:**
- Consumes: `clientesNoTitulo` (Task 1); `clientesDaDemanda(d: ClientesDaDemanda): string[]` e o tipo `ClientesDaDemanda = { cliente_id: string | null; clientes_extras?: string[] | null }`, de `src/lib/clientesDaDemanda.ts` (já existem).
- Produces:

```ts
export function clientesAoEditarTitulo(
  d: ClientesDaDemanda & { pessoal?: boolean | null; agencia_id?: string | null },
  tituloAntigo: string,
  tituloNovo: string,
  clientes: ClienteNome[],
): { cliente_id: string | null; clientes_extras: string[] } | null
```

Devolve `null` quando não há o que mudar.

- [ ] **Step 1: Escrever os testes que falham**

Em `src/lib/clienteNoTitulo.test.ts`, troque o import da linha 3:

```ts
import { clientesNoTitulo } from "./clienteNoTitulo.ts";
```

por:

```ts
import { clientesAoEditarTitulo, clientesNoTitulo } from "./clienteNoTitulo.ts";
```

E acrescente no fim do arquivo:

```ts
const LISTA = [...CLIENTES, { id: "Graziela Matana", nome: "Graziela Matana" }];
const editar = (d: Parameters<typeof clientesAoEditarTitulo>[0], antigo: string, novo: string) =>
  clientesAoEditarTitulo(d, antigo, novo, LISTA);

test("editar o título troca o cliente citado: sai o do nome antigo, entra o do novo", () => {
  assert.deepEqual(
    editar({ cliente_id: "Dra Amuny Gobato", clientes_extras: [] }, "Subir criativos Amuny", "Subir criativos Frutaria"),
    { cliente_id: "Frutaria Natural Food", clientes_extras: [] });
  // sem cliente: o título corrigido atribui
  assert.deepEqual(
    editar({ cliente_id: null, clientes_extras: [] }, "Editar vídeos Gaby", "Editar vídeos Graziela Matana"),
    { cliente_id: "Graziela Matana", clientes_extras: [] });
  // vários clientes: só troca o que mudou no título
  assert.deepEqual(
    editar({ cliente_id: "Futebol Star", clientes_extras: ["Easy Shop"] }, "Otimizar Futebol Star e Easy Shop", "Otimizar Futebol Star e Avelore"),
    { cliente_id: "Futebol Star", clientes_extras: ["Avelore"] });
});

test("editar o título mantém o escolhido à mão e não mexe quando não há o que trocar", () => {
  // escolhido à mão (não estava no título antigo) fica, e o citado entra junto
  assert.deepEqual(
    editar({ cliente_id: "Syntropia Lab", clientes_extras: [] }, "Carrossel Francisco", "Carrossel Francisco e Avelore"),
    { cliente_id: "Syntropia Lab", clientes_extras: ["Avelore"] });
  // título novo sem cliente reconhecido: fica como está
  assert.equal(editar({ cliente_id: "Dra Amuny Gobato", clientes_extras: [] }, "Subir criativos Amuny", "Subir criativos"), null);
  // mesmos clientes citados (só corrigiu o texto): fica, mesmo que o André tenha tirado o cliente à mão
  assert.equal(editar({ cliente_id: null, clientes_extras: [] }, "Subir criativs Amuny", "Subir criativos Amuny"), null);
  // Pessoal e agência são escolha à mão
  assert.equal(editar({ cliente_id: null, pessoal: true }, "Comprar presente", "Comprar presente Avelore"), null);
  assert.equal(editar({ cliente_id: null, agencia_id: "effect" }, "Relatórios semanais", "Relatórios semanais Avelore"), null);
  // já tem exatamente o que o título cita
  assert.equal(editar({ cliente_id: "Avelore", clientes_extras: [] }, "Integrar loja", "Integrar loja Avelore"), null);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test src/lib/clienteNoTitulo.test.ts`
Expected: FAIL, `clientesAoEditarTitulo` não existe (erro de import: "does not provide an export named 'clientesAoEditarTitulo'").

- [ ] **Step 3: Implementar a função**

No topo de `src/lib/clienteNoTitulo.ts`, troque as 3 primeiras linhas de comentário:

```ts
// Reconhece no título de uma demanda nova os clientes citados ("Subir criativos PopAgro" → Pop Agro), para a
// demanda já nascer atribuída. Nada reconhecido, ou só nome que serve para mais de um cliente, = sem cliente.
// Regras puras, sem imports do app, para poder testar com `node --test`.
```

por:

```ts
// Reconhece no título de uma demanda nova os clientes citados ("Subir criativos PopAgro" → Pop Agro), para a
// demanda já nascer atribuída. Nada reconhecido, ou só nome que serve para mais de um cliente, = sem cliente.
// Ao editar o título no painel, o cliente acompanha o título (clientesAoEditarTitulo).
// Regras puras, sem imports do app, para poder testar com `node --test`.
import { clientesDaDemanda, type ClientesDaDemanda } from "./clientesDaDemanda.ts";
```

E acrescente no fim do arquivo:

```ts
/**
 * Ao editar o título no painel: sai o cliente que só estava pelo título antigo e entra o que o novo cita
 * ("Subir criativos Amuny" → "Subir criativos Frutaria" troca Amuny por Frutaria). Cliente escolhido à mão (não
 * citado no título antigo) fica. Devolve null quando não há o que mudar: título novo sem cliente reconhecido, mesmos
 * clientes citados nos dois títulos (corrigir o texto não desfaz o que o André mudou à mão), demanda Pessoal ou de
 * agência (escolha à mão), ou a demanda já tem exatamente esses clientes.
 */
export function clientesAoEditarTitulo(
  d: ClientesDaDemanda & { pessoal?: boolean | null; agencia_id?: string | null },
  tituloAntigo: string,
  tituloNovo: string,
  clientes: ClienteNome[],
): { cliente_id: string | null; clientes_extras: string[] } | null {
  if (d.pessoal || d.agencia_id) return null;
  const depois = clientesNoTitulo(tituloNovo, clientes);
  if (!depois.length) return null;
  const antes = clientesNoTitulo(tituloAntigo, clientes);
  if (depois.length === antes.length && depois.every((id) => antes.includes(id))) return null;
  const atuais = clientesDaDemanda(d);
  const ficam = atuais.filter((id) => !antes.includes(id) || depois.includes(id));
  const novos = [...ficam, ...depois.filter((id) => !ficam.includes(id))];
  if (novos.length === atuais.length && novos.every((id, i) => id === atuais[i])) return null;
  return { cliente_id: novos[0] ?? null, clientes_extras: novos.slice(1) };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test src/lib/clienteNoTitulo.test.ts`
Expected: todos passam (10 testes), 0 falhas.

- [ ] **Step 5: Ligar no painel da demanda**

Em `src/components/demandas/DemandaDrawer.tsx`, logo abaixo da linha

```ts
import { clientesDaDemanda } from "@/lib/clientesDaDemanda";
```

acrescente:

```ts
import { clientesAoEditarTitulo } from "@/lib/clienteNoTitulo";
import { toast } from "sonner";
```

E troque `handleTitleBlur`, que hoje é:

```ts
  const handleTitleBlur = () => {
    if (titulo !== demanda.titulo) {
      saveUpdate({ titulo });
    }
  };
```

por:

```ts
  const handleTitleBlur = () => {
    if (titulo === demanda.titulo) return;
    // O cliente acompanha o título editado: sai o que só estava pelo nome antigo, entra o que o novo cita
    const troca = clientesAoEditarTitulo(demanda, demanda.titulo, titulo, clientes);
    saveUpdate(troca ? { titulo, ...troca } : { titulo });
    if (troca) {
      const nomes = clientesDaDemanda(troca).map((id) => clientes.find((c) => c.id === id)?.nome ?? "cliente");
      toast.success(`Cliente: ${nomes.join(" + ")}`);
    }
  };
```

O `update` vai pelo `onUpdate` de sempre (`handleUpdateDemanda` em `src/routes/_authenticated/index.tsx:339`), que devolve a linha com o join `clientes(nome, agencia)`: o card e o rótulo de cliente do painel trocam sozinhos.

- [ ] **Step 6: Tipos e suíte**

Run: `npx tsc --noEmit` e `npm test`
Expected: `tsc` sem erros; 0 falhas.

- [ ] **Step 7: Commit**

```bash
git add src/lib/clienteNoTitulo.ts src/lib/clienteNoTitulo.test.ts src/components/demandas/DemandaDrawer.tsx
git commit -m "feat(demandas): editar o titulo troca o cliente citado

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Publicar, testar logado em produção e registrar

**Files:**
- Nenhum arquivo de código. Cofre do Obsidian (fora do repo) no Step 6.

**Interfaces:**
- Consumes: os commits das Tasks 1 e 2.
- Produces: site publicado, teste real registrado, issue fechada.

- [ ] **Step 1: Pedir OK ao André para o push**

O push em `main` publica o site. Pergunte antes e espere o OK.

- [ ] **Step 2: Publicar**

```bash
git push origin main
```

Espere o build da Cloudflare terminar e confirme que o site novo está no ar (como em `_knowledge/tecnico/publicar-e-deploy.md` no cofre). Nada mudou em dependências, então o `bun install --frozen-lockfile` do build não muda.

- [ ] **Step 3: Teste real logado em `https://gestao.andrelopes.digital`**

Pelo navegador de automação, com o André logado. Use só demanda com `[TESTE]` no título:

1. No pé da coluna "Fazer hoje", adicione `[TESTE] Editar vídeos Grazi`. Esperado: o card nasce com Graziela Matana.
2. Abra o painel, troque o título para `[TESTE] Subir criativos Amuny` e aperte Enter. Esperado: toast "Cliente: Dra Amuny Gobato"; rótulo do painel e card mostram Dra Amuny Gobato. Recarregue: continua.
3. Troque o título para `[TESTE] Subir criativos Amuny agora`. Esperado: sem toast, cliente igual.
4. Pelo seletor de cliente, marque Pessoal. Troque o título para `[TESTE] Subir criativos Frutaria`. Esperado: continua Pessoal, sem toast.
5. Exclua a demanda de teste. Cuidado: se a exclusão abrir diálogo nativo do navegador, ele trava a automação; use o diálogo do próprio app.

- [ ] **Step 4: Conferir a limpeza**

Pelo banco (só leitura), confirme que não sobrou demanda de teste: `select count(*) from demandas where titulo ilike '[TESTE]%'` deve dar `0`.

- [ ] **Step 5: Fechar a issue**

```bash
gh issue comment <n> --body "Publicado e testado logado em produção (4 de 4). Commits: <hash Task 1>, <hash Task 2>."
gh issue close <n>
```

- [ ] **Step 6: Registrar no cofre**

No cofre (`C:\Users\Andre\Sistemas\Gestão de Operação\Obsidian Gestão de Operação\Gestão de Operação`), seguindo o `CLAUDE.md` dele, sem travessão e sem segredo:
- `_decisions/2026-10-27-cliente-pelo-titulo-nas-demandas.md`: seção "Evolução 22/11/2026" com as duas regras novas, a medição (480 demandas, 1 reconhecimento novo, nenhum errado) e os commits; na linha "Não vale para", tirar "editar título no painel".
- `_knowledge/modulos/demandas.md`: como funciona agora a troca ao editar o título.
- `_memory/historico.md` (topo) e `_memory/current-state.md` (uma linha, até 8.000 caracteres no total).
