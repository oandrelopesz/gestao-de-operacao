# Checklist de próximos passos (aba /checklist) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba em Ferramentas que monta o checklist de próximos passos de um cliente em onboarding (a partir de template ou em branco), gera o texto pronto para o WhatsApp (negrito, itálico, águia opcional), copia ou envia no grupo do cliente e guarda o checklist por 30 dias para atualizar e reenviar. Uma biblioteca de passos padrão aparece como lista ao digitar o passo, afunilando com a busca tolerante do sistema.

**Architecture:** Lógica do texto numa lib pura (`src/lib/checklist.ts`, testada com node:test). Duas tabelas (`checklist_templates`, `checklists`, uma por cliente) com RLS `so_andre` e limpeza diária por pg_cron. Envio reaproveita a fila do Atendimento (`enviarAvulsa`, ação `avulsa` da função `atendimento`) e o destino por cliente já usado nos Relatórios (`relatorios_envio_destinos`, componente `DestinoEnvio` com "Sincronizar grupos"). Nenhuma edge function nova.

**Tech Stack:** React + TanStack Router, shadcn/ui, Supabase (migration, pg_cron), node:test.

**Spec:** pedido do André em 10/12/2026 (este plano registra as regras em Global Constraints; não há spec separada).

## Global Constraints
- Só clientes com `clientes.em_onboarding = true` e `arquivado = false` aparecem para criar checklist. Marcar onboarding na aba Clientes Ativos já espelha aqui (a lista lê o banco ao abrir).
- Formato do texto (exato):
  - Título: `🦅 *CHECKLIST DE PRÓXIMOS PASSOS - NOME DO CLIENTE EM MAIÚSCULAS*`; sem a águia quando a alavanca estiver desligada.
  - Seções em negrito: `*Da parte da Effect:*` (nossa, bolinha 🔵) e `*Da parte do Dr Eduardo:*` (cliente, bolinha ⚪).
  - Passo: `🔵 *Texto do passo*`; linha seguinte `_Prazo: até 09/12_` (só se tiver prazo); linha seguinte o link do Drive (só se ligado e preenchido).
  - Passo concluído: sem prazo e sem link; a linha vira `_Concluído_ ✅`.
  - Em cada seção os concluídos vêm primeiro, mantendo a ordem entre si.
  - Blocos separados por uma linha em branco.
- Preposição do cliente automática (do/da por título, palavra de empresa ou nome), sempre editável no campo do título da seção.
- Checklists somem 30 dias depois da última atualização (`atualizado_em`).
- Passos padrão (pedido de 10/12/2026): biblioteca salva por parte (nossa ou do cliente). Ao focar um passo vazio abre a lista com todos os padrões daquela parte; ao digitar, a lista afunila. A busca é a tolerante do sistema (`buscar` de `src/lib/search.ts`): ignora acento e maiúscula, aceita erro de digitação e palavras coladas, e sem resultado exato mostra os parecidos. Escolher um padrão preenche o texto e o liga/desliga do Drive. Cada passo tem o botão "Salvar como passo padrão", e há uma aba para cadastrar, buscar e excluir.
- Interface com os componentes de `src/components/ui` e os tokens do tema; sem cara de vibecoding (cofre: decisão de 19/11/2026). Nas Tasks 4 e 5, usar a skill impeccable para conferir o acabamento.
- Envio real: a trava do Atendimento está desligada (`ATENDIMENTO_LIBERADO=sim`). Teste de envio só para o contato do André, nunca para grupo de cliente (ver Task 6).
- Tabelas novas: RLS com política `so_andre` (e-mail `contato@andrelopes.digital`) e `revoke all ... from anon`.
- Entrega visual conferida com `playwright-cli`, desktop e celular, antes do commit final. Português do Brasil em toda a interface. Sem travessão nos textos.
- Backlog: ao começar, `gh issue create` (rótulo `feature`) e comentar nela; o commit final leva `Closes #n`.

## File Structure
- Create `src/lib/checklist.ts` / `src/lib/checklist.test.ts`: tipos, preposição, títulos, ordenação, `montarMensagem` e `sugestoes` (passos padrão).
- Create `supabase/migrations/20261210140000_checklists.sql`: tabelas, RLS, limpeza, templates e passos padrão iniciais.
- Create `src/lib/checklistApi.ts`: leitura e gravação no banco.
- Create `src/components/checklist/EditorPassos.tsx`: lista editável de passos de uma seção, com o campo que sugere os passos padrão.
- Create `src/components/checklist/PassosPadrao.tsx`: aba para cadastrar, buscar e excluir passos padrão.
- Create `src/components/checklist/ChecklistCliente.tsx`: editor do checklist de um cliente, prévia, copiar, salvar, enviar.
- Create `src/components/checklist/TemplatesChecklist.tsx`: criar, editar e excluir templates.
- Create `src/routes/_authenticated/checklist.tsx`: página com as abas Onboarding, Enviados, Templates.
- Modify `src/lib/nav.tsx` (grupo Ferramentas) e `src/lib/menuConfig.ts` (grupo "Clientes" do menu novo).
- `src/routeTree.gen.ts` é regenerado pelo build.

---

### Task 1: Lib do texto do checklist (TDD)

**Files:**
- Create: `src/lib/checklist.ts`
- Test: `src/lib/checklist.test.ts`

**Interfaces:**
- Produces:
  - `type Parte = "nossa" | "cliente"`
  - `interface Passo { id: string; parte: Parte; texto: string; prazo: string | null; concluido: boolean; drive: boolean; link: string }` (`prazo` em `YYYY-MM-DD`)
  - `interface PassoTemplate { parte: Parte; texto: string; drive: boolean }`
  - `interface DadosMensagem { cliente: string; aguia: boolean; tituloNossa: string; tituloCliente: string; passos: Passo[] }`
  - `preposicao(nome: string): "do" | "da"`, `nomeCurto(nome: string): string`
  - `tituloCliente(nome: string): string`, `tituloEquipe(agenciaId: string, label: string): string`
  - `novoPasso(parte: Parte): Passo`, `passosDeTemplate(t: PassoTemplate[]): Passo[]`, `paraTemplate(p: Passo[]): PassoTemplate[]`
  - `ordenar(p: Passo[]): Passo[]`, `montarMensagem(d: DadosMensagem): string`
  - `mesmoPasso(a: string, b: string): boolean` (iguais sem acento, caixa e pontuação)
  - `sugestoes<T extends PassoTemplate>(padroes: T[], parte: Parte, texto: string, max?: number): { itens: T[]; mensagem: string | null }` (padrão `max = 8`; texto vazio devolve todos da parte; tira o padrão idêntico ao texto)

- [ ] **Step 1: Write the failing test**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mesmoPasso, montarMensagem, nomeCurto, ordenar, paraTemplate, passosDeTemplate, preposicao, sugestoes, tituloCliente, tituloEquipe, type Passo, type PassoTemplate } from "./checklist.ts";

const p = (parte: Passo["parte"], texto: string, extra: Partial<Passo> = {}): Passo =>
  ({ id: texto, parte, texto, prazo: null, concluido: false, drive: false, link: "", ...extra });

test("preposição: título, empresa e nome", () => {
  for (const [nome, esperado] of [
    ["Dr. Eduardo Sousa", "do"], ["Dr Eduardo Sousa", "do"], ["Dra Ana Paula", "da"], ["Sra. Lúcia", "da"],
    ["Clínica Sorriso", "da"], ["Instituto Vida", "do"], ["Mariana Costa", "da"], ["Beatriz Lima", "da"],
    ["Gisele Moda", "da"], ["Simone Alves", "da"], ["Carlos Silva", "do"], ["Kobe Growth", "do"],
  ] as const) assert.equal(preposicao(nome), esperado, nome);
});

test("nome curto: título + primeiro nome; sem título, o nome inteiro", () => {
  assert.equal(nomeCurto("Dr Eduardo Sousa"), "Dr Eduardo");
  assert.equal(nomeCurto("  Clínica Sorriso  "), "Clínica Sorriso");
  assert.equal(tituloCliente("Dr. Eduardo Sousa"), "Da parte do Dr. Eduardo:");
  assert.equal(tituloCliente("Mariana Costa"), "Da parte da Mariana Costa:");
});

test("título da equipe: agência ou 'nossa parte' nos pessoais", () => {
  assert.equal(tituloEquipe("effect", "Effect"), "Da parte da Effect:");
  assert.equal(tituloEquipe("pessoais", "Pessoais"), "Da nossa parte:");
});

test("concluídos primeiro, ordem estável", () => {
  const r = ordenar([p("nossa", "a"), p("nossa", "b", { concluido: true }), p("nossa", "c"), p("nossa", "d", { concluido: true })]);
  assert.deepEqual(r.map((x) => x.texto), ["b", "d", "a", "c"]);
});

test("template ida e volta mantém parte, texto e drive", () => {
  const t = [{ parte: "cliente" as const, texto: "Enviar materiais.", drive: true }];
  const ps = passosDeTemplate(t);
  assert.equal(ps[0].concluido, false);
  assert.equal(ps[0].prazo, null);
  assert.ok(ps[0].id);
  assert.deepEqual(paraTemplate(ps), t);
});

test("mensagem no formato do WhatsApp", () => {
  const texto = montarMensagem({
    cliente: "Dr. Eduardo Sousa", aguia: true, tituloNossa: "Da parte da Effect:", tituloCliente: "Da parte do Dr Eduardo:",
    passos: [
      p("nossa", "Criar e enviar o planejamento estratégico do projeto.", { prazo: "2026-12-09" }),
      p("nossa", "Campanhas ativas.", { prazo: "2026-12-16", concluido: true, drive: true, link: "https://x" }),
      p("nossa", "   "),
      p("cliente", "Conceder acesso ao Google Ads."),
      p("cliente", "Enviar os *materiais*\npela pasta.", { drive: true, link: " https://drive.google.com/a " }),
      p("cliente", "Link desligado.", { drive: false, link: "https://nao" }),
    ],
  });
  assert.equal(texto, [
    "🦅 *CHECKLIST DE PRÓXIMOS PASSOS - DR. EDUARDO SOUSA*",
    "*Da parte da Effect:*",
    "🔵 *Campanhas ativas.*\n_Concluído_ ✅",
    "🔵 *Criar e enviar o planejamento estratégico do projeto.*\n_Prazo: até 09/12_",
    "*Da parte do Dr Eduardo:*",
    "⚪ *Conceder acesso ao Google Ads.*",
    "⚪ *Enviar os materiais pela pasta.*\nhttps://drive.google.com/a",
    "⚪ *Link desligado.*",
  ].join("\n\n"));
});

test("sem águia e seção vazia some", () => {
  const texto = montarMensagem({ cliente: "Loja X", aguia: false, tituloNossa: "Da parte da Alt:", tituloCliente: "Da parte da Loja X:", passos: [p("nossa", "Passo.")] });
  assert.equal(texto, "*CHECKLIST DE PRÓXIMOS PASSOS - LOJA X*\n\n*Da parte da Alt:*\n\n🔵 *Passo.*");
});

const PADROES: PassoTemplate[] = [
  { parte: "nossa", texto: "Criar e enviar o planejamento estratégico do projeto.", drive: false },
  { parte: "nossa", texto: "Configurar o Pixel da Meta e os eventos de conversão.", drive: false },
  { parte: "nossa", texto: "Campanhas ativas no Google Ads.", drive: false },
  { parte: "cliente", texto: "Conceder à nossa equipe acesso à conta do Google Ads.", drive: false },
  { parte: "cliente", texto: "Enviar os materiais disponíveis pela pasta do Google Drive.", drive: true },
];
const textos = (r: { itens: PassoTemplate[] }) => r.itens.map((x) => x.texto);

test("sugestões: vazio lista todos da parte", () => {
  assert.equal(sugestoes(PADROES, "nossa", "  ").itens.length, 3);
  assert.equal(sugestoes(PADROES, "cliente", "").itens.length, 2);
});

test("sugestões: erro de digitação, acento e palavras coladas", () => {
  assert.deepEqual(textos(sugestoes(PADROES, "nossa", "planejamneto")), ["Criar e enviar o planejamento estratégico do projeto."]);
  assert.deepEqual(textos(sugestoes(PADROES, "nossa", "conversao pixel")), ["Configurar o Pixel da Meta e os eventos de conversão."]);
  assert.deepEqual(textos(sugestoes(PADROES, "cliente", "materiaisdisponiveis")), ["Enviar os materiais disponíveis pela pasta do Google Drive."]);
  assert.deepEqual(textos(sugestoes(PADROES, "nossa", "googleads")), ["Campanhas ativas no Google Ads."]);
});

test("sugestões: respeita a parte, tira o idêntico e mostra parecidos", () => {
  assert.equal(sugestoes(PADROES, "cliente", "pixel").itens.length, 0);
  assert.equal(sugestoes(PADROES, "nossa", "campanhas ativas no google ads").itens.length, 0);
  const r = sugestoes(PADROES, "nossa", "campanhas ativas tiktok");
  assert.deepEqual(textos(r), ["Campanhas ativas no Google Ads."]);
  assert.ok(r.mensagem);
  assert.ok(mesmoPasso("Campanhas ativas.", "campanhas  ATIVAS"));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test src/lib/checklist.test.ts`
Expected: FAIL, `Cannot find module ... checklist.ts`.

- [ ] **Step 3: Write minimal implementation**

```ts
// Checklist de próximos passos (aba /checklist): texto pronto para o WhatsApp.
// Negrito = *texto*, itálico = _texto_. Concluídos vêm primeiro em cada seção.
import { buscar, normalizarBusca } from "./search.ts";

export type Parte = "nossa" | "cliente";
export interface Passo { id: string; parte: Parte; texto: string; prazo: string | null; concluido: boolean; drive: boolean; link: string }
export interface PassoTemplate { parte: Parte; texto: string; drive: boolean }
export interface DadosMensagem { cliente: string; aguia: boolean; tituloNossa: string; tituloCliente: string; passos: Passo[] }

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\.$/, "");
const TITULO_M = new Set(["dr", "sr", "prof", "padre", "pastor"]);
const TITULO_F = new Set(["dra", "sra", "profa", "pastora"]);
const EMPRESA_F = new Set(["clinica", "loja", "academia", "empresa", "escola", "farmacia", "padaria", "pizzaria", "barbearia", "imobiliaria",
  "construtora", "agencia", "casa", "rede", "distribuidora", "otica", "estetica", "boutique", "confeitaria", "hamburgueria", "lanchonete",
  "sorveteria", "livraria", "papelaria", "odontologia", "pousada", "igreja", "faculdade", "creche"]);
const EMPRESA_M = new Set(["restaurante", "instituto", "grupo", "colegio", "centro", "studio", "estudio", "consultorio", "escritorio", "salao",
  "hospital", "laboratorio", "mercado", "supermercado", "posto", "hotel", "espaco", "atelie", "bar", "cafe", "condominio", "curso", "buffet"]);
// ponytail: nomes femininos que não terminam em "a" nem em ane/ine/ele/ise/ice/ene; o título da seção é editável para o resto.
const NOME_F = new Set(["beatriz", "raquel", "isabel", "ester", "ingrid", "carmen", "thais", "ines", "liz", "lis", "ruth", "rute", "miriam",
  "simone", "nicole", "ivone", "lourdes", "mercedes", "rachel", "yasmin", "jasmin", "evelyn", "kelly", "sueli", "suely", "nathaly"]);

const tokens = (nome: string) => nome.trim().split(/\s+/).filter(Boolean);

export function preposicao(nome: string): "do" | "da" {
  const t0 = sem(tokens(nome)[0] ?? "");
  if (TITULO_F.has(t0)) return "da";
  if (TITULO_M.has(t0)) return "do";
  if (EMPRESA_F.has(t0)) return "da";
  if (EMPRESA_M.has(t0)) return "do";
  return NOME_F.has(t0) || /a$/.test(t0) || /(ane|ine|ele|ise|ice|ene)$/.test(t0) ? "da" : "do";
}

/** Com título (Dr, Dra...): título + primeiro nome. Sem título: o nome inteiro. */
export function nomeCurto(nome: string): string {
  const t = tokens(nome);
  const t0 = sem(t[0] ?? "");
  return (TITULO_M.has(t0) || TITULO_F.has(t0)) && t.length >= 2 ? `${t[0]} ${t[1]}` : t.join(" ");
}

export const tituloCliente = (nome: string) => `Da parte ${preposicao(nome)} ${nomeCurto(nome)}:`;
export const tituloEquipe = (agenciaId: string, label: string) => (agenciaId === "pessoais" ? "Da nossa parte:" : `Da parte da ${label}:`);

export const novoPasso = (parte: Parte): Passo => ({ id: crypto.randomUUID(), parte, texto: "", prazo: null, concluido: false, drive: false, link: "" });
export const passosDeTemplate = (t: PassoTemplate[]): Passo[] => t.map((x) => ({ ...novoPasso(x.parte), texto: x.texto, drive: x.drive }));
export const paraTemplate = (p: Passo[]): PassoTemplate[] => p.map(({ parte, texto, drive }) => ({ parte, texto, drive }));

export const ordenar = (p: Passo[]): Passo[] => [...p.filter((x) => x.concluido), ...p.filter((x) => !x.concluido)];

// Asterisco no meio quebra o negrito do WhatsApp; quebra de linha dentro do passo também.
const limpar = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim();
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function montarMensagem(d: DadosMensagem): string {
  const blocos = [`${d.aguia ? "🦅 " : ""}*CHECKLIST DE PRÓXIMOS PASSOS - ${limpar(d.cliente).toLocaleUpperCase("pt-BR")}*`];
  for (const [parte, titulo, bola] of [["nossa", d.tituloNossa, "🔵"], ["cliente", d.tituloCliente, "⚪"]] as const) {
    const passos = ordenar(d.passos.filter((p) => p.parte === parte && limpar(p.texto)));
    if (!passos.length) continue;
    blocos.push(`*${limpar(titulo)}*`);
    for (const p of passos) {
      const linhas = [`${bola} *${limpar(p.texto)}*`];
      if (p.concluido) linhas.push("_Concluído_ ✅");
      else {
        if (p.prazo) linhas.push(`_Prazo: até ${dataCurta(p.prazo)}_`);
        if (p.drive && p.link.trim()) linhas.push(p.link.trim());
      }
      blocos.push(linhas.join("\n"));
    }
  }
  return blocos.join("\n\n");
}

/** Mesmo passo, ignorando acento, caixa, pontuação e espaços. */
export const mesmoPasso = (a: string, b: string) => normalizarBusca(a) === normalizarBusca(b);

/** Passos padrão da parte que batem com o que está digitado (busca tolerante do sistema). Vazio: todos da parte. */
export function sugestoes<T extends PassoTemplate>(padroes: T[], parte: Parte, texto: string, max = 8): { itens: T[]; mensagem: string | null } {
  const daParte = padroes.filter((p) => p.parte === parte && !mesmoPasso(p.texto, texto));
  const r = buscar(daParte, texto, (p) => [p.texto]);
  return { itens: r.itens.slice(0, texto.trim() ? max : daParte.length), mensagem: r.modo === "parecidos" ? r.mensagem : null };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test src/lib/checklist.test.ts`
Expected: 10 pass. Se algum nome da preposição falhar, ajustar a lista (não o teste) e rodar de novo.

- [ ] **Step 5: Commit**

```bash
git add src/lib/checklist.ts src/lib/checklist.test.ts
git commit -m "feat(checklist): texto do checklist de próximos passos para o WhatsApp"
```

---

### Task 2: Tabelas, limpeza de 30 dias e templates iniciais

**Files:**
- Create: `supabase/migrations/20261210140000_checklists.sql`

**Interfaces:**
- Produces:
  - `checklist_templates(id uuid, nome text unique, passos jsonb [{parte, texto, drive}], ordem int, atualizado_em)`
  - `checklists(id uuid, cliente_id uuid unique → clientes, aguia bool, titulo_nossa text, titulo_cliente text, passos jsonb [Passo], enviado_em timestamptz null, atualizado_em)`
  - `checklist_passos_padrao(id uuid, parte text ('nossa'|'cliente'), texto text, drive bool, criado_em)`, único por `(parte, texto)`.
  - Templates: "Meta" (8 passos), "Google" (8), "Meta + Google" (12), "Meta + TikTok" (11), "Meta + Google + TikTok" (15). Os 15 passos também entram como passos padrão.

- [ ] **Step 1: Write the migration**

```sql
-- Checklist de próximos passos (aba /checklist): templates, passos padrão e um checklist por cliente em onboarding.
-- checklists some 30 dias depois da última atualização (rotina diária). Idempotente.
create table if not exists public.checklist_passos_padrao (
  id uuid primary key default gen_random_uuid(),
  parte text not null check (parte in ('nossa', 'cliente')),
  texto text not null,
  drive boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (parte, texto)
);

create table if not exists public.checklist_templates (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  passos jsonb not null default '[]',   -- [{parte:'nossa'|'cliente', texto, drive}]
  ordem int not null default 100,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.checklists (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null unique references public.clientes(id) on delete cascade,
  aguia boolean not null default true,
  titulo_nossa text not null,
  titulo_cliente text not null,
  passos jsonb not null default '[]',   -- [{id, parte, texto, prazo, concluido, drive, link}]
  enviado_em timestamptz,
  atualizado_em timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['checklist_templates','checklists','checklist_passos_padrao'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($p$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$p$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

create or replace function public.checklists_limpar() returns void language sql security definer set search_path = public as $$
  delete from public.checklists where atualizado_em < now() - interval '30 days';
$$;
revoke all on function public.checklists_limpar() from public, anon, authenticated;
select cron.schedule('checklists-limpar', '50 3 * * *', $$select public.checklists_limpar()$$);

-- Templates e passos padrão iniciais: cada passo diz em quais plataformas entra; o template junta os passos das plataformas dele.
-- Uma instrução só (CTE com insert): os 15 passos viram passos padrão e montam os 5 templates.
with passos(ordem, parte, texto, drive, plats) as (values
  (1,  'nossa',   'Criar e enviar o planejamento estratégico do projeto.', false, '{meta,google,tiktok}'::text[]),
  (2,  'nossa',   'Configurar o Pixel da Meta e os eventos de conversão.', false, '{meta}'),
  (3,  'nossa',   'Configurar as conversões do Google Ads e o Google Tag Manager.', false, '{google}'),
  (4,  'nossa',   'Documento de otimização do perfil no Google Meu Negócio.', false, '{google}'),
  (5,  'nossa',   'Otimização da landing page.', false, '{meta,google,tiktok}'),
  (6,  'nossa',   'Configurar o Pixel do TikTok e os eventos de conversão.', false, '{tiktok}'),
  (7,  'nossa',   'Produzir os criativos e enviar para aprovação.', false, '{meta,tiktok}'),
  (8,  'nossa',   'Campanhas ativas no Meta Ads.', false, '{meta}'),
  (9,  'nossa',   'Campanhas ativas no Google Ads.', false, '{google}'),
  (10, 'nossa',   'Campanhas ativas no TikTok Ads.', false, '{tiktok}'),
  (11, 'cliente', 'Conceder à nossa equipe acesso ao Gerenciador de Negócios, à página do Facebook e ao Instagram.', false, '{meta}'),
  (12, 'cliente', 'Conceder à nossa equipe acesso à conta do Google Ads, ao Google Meu Negócio e à landing page.', false, '{google}'),
  (13, 'cliente', 'Conceder à nossa equipe acesso ao TikTok Business Center e à conta do TikTok.', false, '{tiktok}'),
  (14, 'cliente', 'Cadastrar a forma de pagamento nas contas de anúncio.', false, '{meta,google,tiktok}'),
  (15, 'cliente', 'Enviar os materiais disponíveis, como fotos profissionais, vídeos, depoimentos e logomarca, por meio da pasta compartilhada do Google Drive.', true, '{meta,google,tiktok}')
), templates(ordem, nome, plats) as (values
  (1, 'Meta', '{meta}'::text[]),
  (2, 'Google', '{google}'),
  (3, 'Meta + Google', '{meta,google}'),
  (4, 'Meta + TikTok', '{meta,tiktok}'),
  (5, 'Meta + Google + TikTok', '{meta,google,tiktok}')
), padroes as (
  insert into public.checklist_passos_padrao (parte, texto, drive)
  select parte, texto, drive from passos order by ordem
  on conflict (parte, texto) do nothing
)
insert into public.checklist_templates (nome, ordem, passos)
select t.nome, t.ordem, jsonb_agg(jsonb_build_object('parte', p.parte, 'texto', p.texto, 'drive', p.drive) order by p.ordem)
from templates t join passos p on p.plats && t.plats
group by t.nome, t.ordem
on conflict (nome) do nothing;
```

- [ ] **Step 2: Apply**

Run: `supabase db push --linked`
Expected: migration aplicada sem erro.

- [ ] **Step 3: Verify**

Run: `supabase db query --linked "select nome, jsonb_array_length(passos) n from public.checklist_templates order by ordem; select count(*) from public.checklist_passos_padrao; select jobname from cron.job where jobname = 'checklists-limpar'; select policyname from pg_policies where tablename in ('checklists','checklist_templates','checklist_passos_padrao')"`
Expected: Meta 8, Google 8, Meta + Google 12, Meta + TikTok 11, Meta + Google + TikTok 15; 15 passos padrão; job presente; 3 políticas `so_andre`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261210140000_checklists.sql
git commit -m "feat(checklist): tabelas, limpeza de 30 dias, 5 templates e 15 passos padrão iniciais"
```

---

### Task 3: Acesso ao banco

**Files:**
- Create: `src/lib/checklistApi.ts`

**Interfaces:**
- Consumes: `Passo`, `PassoTemplate` (Task 1); tabelas (Task 2).
- Produces:
  - `interface ClienteOnboarding { id: string; nome: string; agencia: string }`
  - `interface TemplateChecklist { id: string; nome: string; passos: PassoTemplate[]; ordem: number }`
  - `interface ChecklistSalvo { id: string; cliente_id: string; aguia: boolean; titulo_nossa: string; titulo_cliente: string; passos: Passo[]; enviado_em: string | null; atualizado_em: string; cliente: { nome: string; agencia: string; em_onboarding: boolean | null } | null }`
  - `type ChecklistGravar = Pick<ChecklistSalvo, "cliente_id" | "aguia" | "titulo_nossa" | "titulo_cliente" | "passos" | "enviado_em">`
  - `clientesEmOnboarding()`, `listarChecklists()`, `salvarChecklist(c: ChecklistGravar)`, `excluirChecklist(id)`, `listarTemplates()`, `salvarTemplate(t: { id?: string; nome: string; passos: PassoTemplate[] })`, `excluirTemplate(id)`, `diasRestantes(atualizadoEm: string, agora?: Date): number`
  - `interface PassoPadrao extends PassoTemplate { id: string }`
  - `listarPassosPadrao(): Promise<PassoPadrao[]>`, `salvarPassoPadrao(p: PassoTemplate): Promise<void>` (ignora repetido), `excluirPassoPadrao(id: string): Promise<void>`

- [ ] **Step 1: Write the file**

```ts
// Checklist de próximos passos: tabelas checklists e checklist_templates.
// O types.ts gerado ainda não conhece as tabelas novas: por isso `as any` no `.from(...)`.
import { supabase } from "@/integrations/supabase/client";
import type { Passo, PassoTemplate } from "@/lib/checklist";

const t = (nome: string) => supabase.from(nome as any) as any;
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

export interface ClienteOnboarding { id: string; nome: string; agencia: string }
export interface TemplateChecklist { id: string; nome: string; passos: PassoTemplate[]; ordem: number }
export interface ChecklistSalvo {
  id: string; cliente_id: string; aguia: boolean; titulo_nossa: string; titulo_cliente: string; passos: Passo[];
  enviado_em: string | null; atualizado_em: string;
  cliente: { nome: string; agencia: string; em_onboarding: boolean | null } | null;
}
export type ChecklistGravar = Pick<ChecklistSalvo, "cliente_id" | "aguia" | "titulo_nossa" | "titulo_cliente" | "passos" | "enviado_em">;

/** Só quem está marcado "em onboarding" na aba Clientes Ativos. */
export async function clientesEmOnboarding(): Promise<ClienteOnboarding[]> {
  const { data, error } = await t("clientes").select("id, nome, agencia").eq("em_onboarding", true).eq("arquivado", false).order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function listarChecklists(): Promise<ChecklistSalvo[]> {
  const { data, error } = await t("checklists").select("*, cliente:clientes(nome, agencia, em_onboarding)").order("atualizado_em", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Um checklist por cliente: grava por cima do anterior. */
export async function salvarChecklist(c: ChecklistGravar): Promise<void> {
  ok(await t("checklists").upsert({ ...c, atualizado_em: new Date().toISOString() }, { onConflict: "cliente_id" }));
}

export async function excluirChecklist(id: string): Promise<void> { ok(await t("checklists").delete().eq("id", id)); }

export async function listarTemplates(): Promise<TemplateChecklist[]> {
  const { data, error } = await t("checklist_templates").select("id, nome, passos, ordem").order("ordem").order("nome");
  if (error) throw error;
  return data ?? [];
}

export async function salvarTemplate(m: { id?: string; nome: string; passos: PassoTemplate[] }): Promise<void> {
  const linha = { nome: m.nome.trim(), passos: m.passos, atualizado_em: new Date().toISOString() };
  ok(m.id ? await t("checklist_templates").update(linha).eq("id", m.id) : await t("checklist_templates").insert(linha));
}

export async function excluirTemplate(id: string): Promise<void> { ok(await t("checklist_templates").delete().eq("id", id)); }

export interface PassoPadrao extends PassoTemplate { id: string }

export async function listarPassosPadrao(): Promise<PassoPadrao[]> {
  const { data, error } = await t("checklist_passos_padrao").select("id, parte, texto, drive").order("criado_em");
  if (error) throw error;
  return data ?? [];
}

/** Repetido (mesma parte e mesmo texto) é ignorado. */
export async function salvarPassoPadrao(p: PassoTemplate): Promise<void> {
  const texto = p.texto.replace(/\s+/g, " ").trim();
  if (!texto) throw new Error("Escreva o passo.");
  ok(await t("checklist_passos_padrao").upsert({ parte: p.parte, texto, drive: p.drive }, { onConflict: "parte,texto", ignoreDuplicates: true }));
}

export async function excluirPassoPadrao(id: string): Promise<void> { ok(await t("checklist_passos_padrao").delete().eq("id", id)); }

/** Dias até a limpeza automática (30 dias depois da última atualização). */
export const diasRestantes = (atualizadoEm: string, agora = new Date()) =>
  Math.max(0, 30 - Math.floor((agora.getTime() - new Date(atualizadoEm).getTime()) / 86_400_000));
```

- [ ] **Step 2: Typecheck**

Run: `rtk npx tsc --noEmit`
Expected: sem erros novos.

- [ ] **Step 3: Commit**

```bash
git add src/lib/checklistApi.ts
git commit -m "feat(checklist): leitura e gravação de checklists, templates e passos padrão"
```

---

### Task 4: Editor de passos e editor do cliente

**Files:**
- Create: `src/components/checklist/EditorPassos.tsx`
- Create: `src/components/checklist/ChecklistCliente.tsx`

**Interfaces:**
- Consumes: Task 1 (`Passo`, `Parte`, `novoPasso`, `passosDeTemplate`, `montarMensagem`, `tituloCliente`, `tituloEquipe`, `sugestoes`, `mesmoPasso`), Task 3 (`ClienteOnboarding`, `ChecklistSalvo`, `TemplateChecklist`, `salvarChecklist`, `PassoPadrao`, `salvarPassoPadrao`), `useAgencias` (`@/lib/agencias`), `DestinoEnvio` (`@/components/relatorios/DestinoEnvio`), `destinoDoCliente`, `salvarDestino`, `type DestinoEnvio` (`@/lib/relatoriosApi`), `enviarAvulsa` (`@/lib/atendimentoApi`, retorna `{ agendadas, sem_destino }`).
- Produces:
  - `EditorPassos({ titulo, parte, passos, onMudar, padroes, onPadroesMudou, modo }: { titulo: string; parte: Parte; passos: Passo[]; onMudar: (p: Passo[]) => void; padroes: PassoPadrao[]; onPadroesMudou: () => void; modo?: "checklist" | "template" })`
  - `ChecklistCliente({ cliente, salvo, templates, padroes, onMudou, onFechar }: { cliente: ClienteOnboarding; salvo: ChecklistSalvo | null; templates: TemplateChecklist[]; padroes: PassoPadrao[]; onMudou: () => void; onFechar: () => void })`

- [ ] **Step 1: `EditorPassos.tsx`**

O campo do passo é um combobox: ao focar vazio abre a lista com todos os passos padrão da parte; ao digitar, afunila com `sugestoes` (busca tolerante). Setas sobem e descem, Enter escolhe, Esc fecha. O clique usa `onMouseDown` com `preventDefault` para não perder o foco antes de escolher.

```tsx
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Bookmark, BookmarkCheck, Check, Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { mesmoPasso, novoPasso, sugestoes, type Parte, type Passo } from "@/lib/checklist";
import { salvarPassoPadrao, type PassoPadrao } from "@/lib/checklistApi";

/* Campo do passo com a lista dos passos padrão: abre vazio com todos e afunila conforme digita (busca tolerante). */
function CampoPasso({ passo, padroes, onMudar }: { passo: Passo; padroes: PassoPadrao[]; onMudar: (m: Partial<Passo>) => void }) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const id = useId();
  const { itens, mensagem } = useMemo(() => sugestoes(padroes, passo.parte, passo.texto), [padroes, passo.parte, passo.texto]);
  const mostrar = aberto && itens.length > 0;
  const escolher = (p: PassoPadrao | undefined) => { if (p) onMudar({ texto: p.texto, drive: p.drive }); setAberto(false); };
  return (
    <div className="relative flex-1">
      <Textarea rows={1} className="min-h-10 resize-y" placeholder="Digite ou escolha um passo padrão" aria-label="Passo"
        role="combobox" aria-expanded={mostrar} aria-controls={id} aria-autocomplete="list"
        aria-activedescendant={mostrar ? `${id}-${ativo}` : undefined}
        value={passo.texto}
        onFocus={() => { if (!passo.texto.trim()) { setAberto(true); setAtivo(0); } }}
        onBlur={() => setAberto(false)}
        onChange={(e) => { onMudar({ texto: e.target.value }); setAberto(true); setAtivo(0); }}
        onKeyDown={(e) => {
          if (!mostrar) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((a) => (a + 1) % itens.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((a) => (a - 1 + itens.length) % itens.length); }
          else if (e.key === "Enter") { e.preventDefault(); escolher(itens[ativo] ?? itens[0]); }
          else if (e.key === "Escape") setAberto(false);
        }} />
      {mostrar && (
        <div id={id} role="listbox" aria-label="Passos padrão"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md">
          {mensagem && <p className="px-2 py-1 text-xs text-muted-foreground">{mensagem}</p>}
          {itens.map((p, i) => (
            <div key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === ativo}
              className={cn("cursor-pointer rounded-md px-2 py-1.5 text-sm", i === ativo && "bg-accent text-accent-foreground")}
              onMouseDown={(e) => { e.preventDefault(); escolher(p); }} onMouseEnter={() => setAtivo(i)}>
              {p.texto}{p.drive && <Link2 className="ml-1 inline h-3 w-3 text-muted-foreground" aria-label="com link do Drive" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* Passos de uma seção (nossa ou do cliente). Modo "template": sem prazo, sem concluir e sem campo de link (só o liga/desliga do Drive). */
export function EditorPassos({ titulo, parte, passos, onMudar, padroes, onPadroesMudou, modo = "checklist" }: {
  titulo: string; parte: Parte; passos: Passo[]; onMudar: (p: Passo[]) => void;
  padroes: PassoPadrao[]; onPadroesMudou: () => void; modo?: "checklist" | "template";
}) {
  const daParte = passos.filter((p) => p.parte === parte);
  const mudar = (id: string, m: Partial<Passo>) => onMudar(passos.map((p) => (p.id === id ? { ...p, ...m } : p)));
  const ehPadrao = (p: Passo) => padroes.some((x) => x.parte === p.parte && mesmoPasso(x.texto, p.texto));
  const guardar = async (p: Passo) => {
    try { await salvarPassoPadrao({ parte: p.parte, texto: p.texto, drive: p.drive }); toast.success("Salvo nos passos padrão"); onPadroesMudou(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  const mover = (i: number, delta: -1 | 1) => {
    const j = i + delta;
    if (j < 0 || j >= daParte.length) return;
    const a = passos.indexOf(daParte[i]), b = passos.indexOf(daParte[j]);
    const n = [...passos];
    [n[a], n[b]] = [n[b], n[a]];
    onMudar(n);
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{titulo}</p>
      {daParte.map((p, i) => (
        <div key={p.id} className={cn("space-y-2 rounded-lg border p-2", p.concluido && "border-emerald-500/40 bg-emerald-500/5")}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <CampoPasso passo={p} padroes={padroes} onMudar={(m) => mudar(p.id, m)} />
            <div className="flex flex-wrap items-center gap-1">
              {modo === "checklist" && (
                <>
                  <Input type="date" className="h-10 w-[9.5rem]" aria-label="Prazo" disabled={p.concluido}
                    value={p.prazo ?? ""} onChange={(e) => mudar(p.id, { prazo: e.target.value || null })} />
                  <Button type="button" size="sm" variant={p.concluido ? "default" : "outline"} aria-pressed={p.concluido}
                    className={cn("h-10 gap-1", p.concluido && "bg-emerald-600 text-white hover:bg-emerald-600/90")}
                    onClick={() => mudar(p.id, { concluido: !p.concluido })}>
                    <Check className="h-4 w-4" />{p.concluido ? "Concluído" : "Concluir"}
                  </Button>
                </>
              )}
              <Button type="button" size="icon" variant={p.drive ? "secondary" : "ghost"} className="h-10 w-10" aria-pressed={p.drive}
                title={p.drive ? "Tirar link do Drive" : "Pôr link do Drive"} aria-label="Link do Drive" onClick={() => mudar(p.id, { drive: !p.drive })}>
                <Link2 className={cn("h-4 w-4", p.drive && "text-primary")} />
              </Button>
              {ehPadrao(p) ? (
                <span className="flex h-10 w-10 items-center justify-center text-primary" title="Já é um passo padrão" aria-label="Já é um passo padrão"><BookmarkCheck className="h-4 w-4" /></span>
              ) : (
                <Button type="button" size="icon" variant="ghost" className="h-10 w-10" title="Salvar como passo padrão" aria-label="Salvar como passo padrão"
                  disabled={!p.texto.trim()} onClick={() => void guardar(p)}><Bookmark className="h-4 w-4" /></Button>
              )}
              <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
              <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Descer" disabled={i === daParte.length - 1} onClick={() => mover(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
              <Button type="button" size="icon" variant="ghost" className="h-10 w-10 text-destructive" aria-label="Remover passo" onClick={() => onMudar(passos.filter((x) => x.id !== p.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
          {modo === "checklist" && p.drive && !p.concluido && (
            <Input placeholder="Cole o link do Google Drive" aria-label="Link do Drive" inputMode="url"
              value={p.link} onChange={(e) => mudar(p.id, { link: e.target.value })} />
          )}
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => onMudar([...passos, novoPasso(parte)])}>
        <Plus className="h-4 w-4" />Adicionar passo
      </Button>
    </div>
  );
}
```

- [ ] **Step 2: `ChecklistCliente.tsx`**

```tsx
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Copy, Loader2, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EditorPassos } from "@/components/checklist/EditorPassos";
import { DestinoEnvio } from "@/components/relatorios/DestinoEnvio";
import { useAgencias } from "@/lib/agencias";
import { montarMensagem, passosDeTemplate, tituloCliente, tituloEquipe, type Passo } from "@/lib/checklist";
import { salvarChecklist, type ChecklistSalvo, type ClienteOnboarding, type PassoPadrao, type TemplateChecklist } from "@/lib/checklistApi";
import { destinoDoCliente, salvarDestino, type DestinoEnvio as Destino } from "@/lib/relatoriosApi";
import { enviarAvulsa } from "@/lib/atendimentoApi";

const erro = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível concluir.");

/* Checklist de um cliente: template ou em branco, passos, prévia do WhatsApp, copiar, salvar e enviar no grupo. */
export function ChecklistCliente({ cliente, salvo, templates, padroes, onMudou, onFechar }: {
  cliente: ClienteOnboarding; salvo: ChecklistSalvo | null; templates: TemplateChecklist[]; padroes: PassoPadrao[]; onMudou: () => void; onFechar: () => void;
}) {
  const { label } = useAgencias();
  const [aguia, setAguia] = useState(salvo?.aguia ?? true);
  const [tNossa, setTNossa] = useState(salvo?.titulo_nossa ?? tituloEquipe(cliente.agencia, label(cliente.agencia)));
  const [tCliente, setTCliente] = useState(salvo?.titulo_cliente ?? tituloCliente(cliente.nome));
  const [passos, setPassos] = useState<Passo[]>(salvo?.passos ?? []);
  const [destino, setDestino] = useState<Destino | null>(null);
  const [trocarDestino, setTrocarDestino] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => { destinoDoCliente(cliente.id).then(setDestino).catch(() => setDestino(null)); }, [cliente.id]);

  const texto = useMemo(() => montarMensagem({ cliente: cliente.nome, aguia, tituloNossa: tNossa, tituloCliente: tCliente, passos }),
    [cliente.nome, aguia, tNossa, tCliente, passos]);
  const temPasso = passos.some((p) => p.texto.trim());

  const gravar = (enviadoEm: string | null) => salvarChecklist({
    cliente_id: cliente.id, aguia, titulo_nossa: tNossa, titulo_cliente: tCliente, passos, enviado_em: enviadoEm,
  });

  const aplicarTemplate = (id: string) => {
    const m = templates.find((x) => x.id === id);
    setPassos(m ? passosDeTemplate(m.passos) : []);
  };

  const salvar = async () => {
    setOcupado(true);
    try { await gravar(salvo?.enviado_em ?? null); toast.success("Checklist salvo"); onMudou(); }
    catch (e) { toast.error(erro(e)); } finally { setOcupado(false); }
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); } catch { toast.error("Não consegui copiar. Selecione o texto da prévia."); return; }
    try { await gravar(salvo?.enviado_em ?? null); onMudou(); toast.success("Copiado e salvo"); } catch (e) { toast.error(`Copiado, mas não salvou: ${erro(e)}`); }
  };

  const escolherDestino = async (d: Destino | null) => {
    try { await salvarDestino(cliente.id, d); setDestino(d); setTrocarDestino(false); } catch (e) { toast.error(erro(e)); }
  };

  const enviar = async () => {
    if (!destino) { setTrocarDestino(true); toast.error("Escolha o grupo do cliente primeiro."); return; }
    if (!confirmar) { setConfirmar(true); return; }
    setOcupado(true);
    try {
      const r = await enviarAvulsa([cliente.id], texto, null);
      if (!r.agendadas) throw new Error("O cliente está sem grupo cadastrado.");
      await gravar(new Date().toISOString());
      toast.success(`Na fila: sai em ${destino.nome} em até 1 minuto.`);
      onMudou();
    } catch (e) { toast.error(erro(e)); } finally { setOcupado(false); setConfirmar(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="gap-1" onClick={onFechar}><ArrowLeft className="h-4 w-4" />Voltar</Button>
        <h2 className="text-lg font-semibold">{cliente.nome}</h2>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <Card><CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[12rem] flex-1 space-y-1">
              <Label>Template</Label>
              <Select onValueChange={aplicarTemplate}>
                <SelectTrigger><SelectValue placeholder={passos.length ? "Trocar os passos por um template" : "Escolha um template"} /></SelectTrigger>
                <SelectContent>
                  {templates.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
                  <SelectItem value="__branco">Em branco</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="flex h-10 items-center gap-2 text-sm"><Switch checked={aguia} onCheckedChange={setAguia} />🦅 no título</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="t-nossa">Título da nossa parte</Label><Input id="t-nossa" value={tNossa} onChange={(e) => setTNossa(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="t-cliente">Título da parte do cliente</Label><Input id="t-cliente" value={tCliente} onChange={(e) => setTCliente(e.target.value)} /></div>
          </div>
          <EditorPassos titulo={tNossa} parte="nossa" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
          <EditorPassos titulo={tCliente} parte="cliente" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
        </CardContent></Card>

        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <Card><CardContent className="space-y-3 p-4">
            <p className="text-sm font-semibold">Prévia do WhatsApp</p>
            <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 font-sans text-sm">{texto}</pre>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-1" onClick={() => void copiar()} disabled={!temPasso}><Copy className="h-4 w-4" />Copiar</Button>
              <Button variant="outline" className="gap-1" onClick={() => void salvar()} disabled={ocupado}><Save className="h-4 w-4" />Salvar</Button>
            </div>
          </CardContent></Card>

          <Card><CardContent className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm"><span className="text-muted-foreground">Grupo: </span><span className="font-medium">{destino?.nome ?? "nenhum"}</span></p>
              <Button variant="ghost" size="sm" onClick={() => setTrocarDestino((v) => !v)}>{destino ? "Trocar" : "Escolher"}</Button>
            </div>
            {trocarDestino && <DestinoEnvio valor={destino} onMudar={(d) => void escolherDestino(d)} />}
            <Button className="w-full gap-1" variant={confirmar ? "destructive" : "default"} onClick={() => void enviar()} disabled={ocupado || !temPasso}>
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {confirmar ? `Confirmar envio para ${destino?.nome}` : "Enviar no grupo"}
            </Button>
            {salvo?.enviado_em && <p className="text-xs text-muted-foreground">Último envio: {new Date(salvo.enviado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p>}
          </CardContent></Card>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Typecheck**

Run: `rtk npx tsc --noEmit`
Expected: sem erros novos. Se `useAgencias().label` tiver outra assinatura, ajustar a chamada (ver `src/lib/agencias.tsx:100`).

- [ ] **Step 4: Commit**

```bash
git add src/components/checklist/EditorPassos.tsx src/components/checklist/ChecklistCliente.tsx
git commit -m "feat(checklist): editor de passos com passos padrão, prévia, copiar e enviar no grupo"
```

---

### Task 5: Templates, página e menu

**Files:**
- Create: `src/components/checklist/TemplatesChecklist.tsx`
- Create: `src/components/checklist/PassosPadrao.tsx`
- Create: `src/routes/_authenticated/checklist.tsx`
- Modify: `src/lib/nav.tsx` (import de `ListChecks` e link no grupo "Ferramentas", depois de "Calculadora de taxas")
- Modify: `src/lib/menuConfig.ts:39` (grupo "Clientes" do menu novo: `"/checklist"` depois de `"/onboarding"`)

**Interfaces:**
- Consumes: Tasks 1, 3, 4; `BotaoSincronizarGrupos` (`@/components/relatorios/DestinoEnvio`); `useBusca` (`@/lib/useBusca`); `MensagemBusca` (`@/components/MensagemBusca`).
- Produces: rota `/checklist` com search `{ aba?: "enviados" | "templates" | "padroes"; cliente?: string }`.

- [ ] **Step 1: `TemplatesChecklist.tsx`**

```tsx
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EditorPassos } from "@/components/checklist/EditorPassos";
import { paraTemplate, passosDeTemplate, type Passo } from "@/lib/checklist";
import { excluirTemplate, salvarTemplate, type PassoPadrao, type TemplateChecklist } from "@/lib/checklistApi";
import { cn } from "@/lib/utils";

/* Templates do checklist: lista à esquerda, edição à direita. Excluir pede o segundo clique. */
export function TemplatesChecklist({ templates, padroes, onMudou }: { templates: TemplateChecklist[]; padroes: PassoPadrao[]; onMudou: () => void }) {
  const [id, setId] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [passos, setPassos] = useState<Passo[]>([]);
  const [aberto, setAberto] = useState(false);
  const [excluir, setExcluir] = useState(false);

  const abrir = (m: TemplateChecklist | null) => {
    setId(m?.id ?? null); setNome(m?.nome ?? ""); setPassos(m ? passosDeTemplate(m.passos) : []); setAberto(true); setExcluir(false);
  };
  const salvar = async () => {
    if (!nome.trim()) { toast.error("Dê um nome ao template."); return; }
    try { await salvarTemplate({ id: id ?? undefined, nome, passos: paraTemplate(passos.filter((p) => p.texto.trim())) }); toast.success("Template salvo"); onMudou(); setAberto(false); }
    catch (e) { toast.error(/duplicate|unique/i.test(String((e as Error).message)) ? "Já existe um template com esse nome." : (e as Error).message); }
  };
  const apagar = async () => {
    if (!id) return;
    if (!excluir) { setExcluir(true); return; }
    try { await excluirTemplate(id); toast.success("Template excluído"); onMudou(); setAberto(false); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="space-y-2">
        <Button variant="outline" className="w-full gap-1" onClick={() => abrir(null)}><Plus className="h-4 w-4" />Novo template</Button>
        {templates.map((m) => (
          <button key={m.id} type="button" onClick={() => abrir(m)}
            className={cn("w-full rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted/50", aberto && id === m.id && "border-primary bg-primary/5")}>
            <span className="block font-medium">{m.nome}</span>
            <span className="text-xs text-muted-foreground">{m.passos.length} passos</span>
          </button>
        ))}
      </div>
      {aberto ? (
        <Card><CardContent className="space-y-4 p-4">
          <Input placeholder="Nome do template (ex.: Meta + Google)" value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome do template" />
          <EditorPassos modo="template" titulo="Nossa parte" parte="nossa" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
          <EditorPassos modo="template" titulo="Parte do cliente" parte="cliente" passos={passos} onMudar={setPassos} padroes={padroes} onPadroesMudou={onMudou} />
          <div className="flex flex-wrap gap-2">
            <Button className="gap-1" onClick={() => void salvar()}><Save className="h-4 w-4" />Salvar template</Button>
            {id && <Button variant={excluir ? "destructive" : "ghost"} className="gap-1" onClick={() => void apagar()}><Trash2 className="h-4 w-4" />{excluir ? "Confirmar exclusão" : "Excluir"}</Button>}
          </div>
        </CardContent></Card>
      ) : <p className="text-sm text-muted-foreground">Escolha um template para editar ou crie um novo.</p>}
    </div>
  );
}
```

- [ ] **Step 2: `PassosPadrao.tsx`**

```tsx
import { useState } from "react";
import { toast } from "sonner";
import { Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MensagemBusca } from "@/components/MensagemBusca";
import { useBusca } from "@/lib/useBusca";
import type { Parte } from "@/lib/checklist";
import { excluirPassoPadrao, salvarPassoPadrao, type PassoPadrao } from "@/lib/checklistApi";

const NOMES: Record<Parte, string> = { nossa: "Nossa parte", cliente: "Parte do cliente" };

/* Biblioteca de passos padrão: cadastrar, buscar (tolerante) e excluir (segundo clique confirma). */
export function PassosPadrao({ padroes, onMudou }: { padroes: PassoPadrao[]; onMudou: () => void }) {
  const [busca, setBusca] = useState("");
  const [parte, setParte] = useState<Parte>("nossa");
  const [texto, setTexto] = useState("");
  const [drive, setDrive] = useState(false);
  const [excluir, setExcluir] = useState<string | null>(null);
  const resultado = useBusca(padroes, busca, (p) => [p.texto]);

  const adicionar = async () => {
    try { await salvarPassoPadrao({ parte, texto, drive }); setTexto(""); setDrive(false); toast.success("Passo padrão salvo"); onMudou(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
  };
  const apagar = async (id: string) => {
    if (excluir !== id) { setExcluir(id); return; }
    try { await excluirPassoPadrao(id); toast.success("Passo padrão excluído"); onMudou(); } catch (e) { toast.error((e as Error).message); }
    finally { setExcluir(null); }
  };

  return (
    <div className="space-y-4">
      <Card><CardContent className="flex flex-col gap-2 p-4 md:flex-row md:items-center">
        <Select value={parte} onValueChange={(v) => setParte(v as Parte)}>
          <SelectTrigger className="md:w-44" aria-label="Parte"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="nossa">{NOMES.nossa}</SelectItem><SelectItem value="cliente">{NOMES.cliente}</SelectItem></SelectContent>
        </Select>
        <Input className="flex-1" placeholder="Novo passo padrão" aria-label="Novo passo padrão" value={texto}
          onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void adicionar(); }} />
        <label className="flex h-10 items-center gap-2 text-sm"><Switch checked={drive} onCheckedChange={setDrive} />Link do Drive</label>
        <Button className="gap-1" onClick={() => void adicionar()} disabled={!texto.trim()}><Plus className="h-4 w-4" />Adicionar</Button>
      </CardContent></Card>

      <Input placeholder="Buscar passo padrão" aria-label="Buscar passo padrão" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <MensagemBusca resultado={resultado} />
      {(["nossa", "cliente"] as const).map((pt) => {
        const lista = resultado.itens.filter((p) => p.parte === pt);
        if (!lista.length) return null;
        return (
          <div key={pt} className="space-y-1">
            <p className="text-sm font-semibold">{NOMES[pt]} <span className="font-normal text-muted-foreground">({lista.length})</span></p>
            {lista.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <span className="flex-1">{p.texto}</span>
                {p.drive && <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="com link do Drive" />}
                <Button variant={excluir === p.id ? "destructive" : "ghost"} size="sm" className="gap-1" onClick={() => void apagar(p.id)}
                  aria-label={excluir === p.id ? "Confirmar exclusão" : `Excluir ${p.texto}`}>
                  <Trash2 className="h-4 w-4" />{excluir === p.id && "Confirmar"}
                </Button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 3: `checklist.tsx`**

```tsx
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ListChecks, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChecklistCliente } from "@/components/checklist/ChecklistCliente";
import { TemplatesChecklist } from "@/components/checklist/TemplatesChecklist";
import { PassosPadrao } from "@/components/checklist/PassosPadrao";
import { BotaoSincronizarGrupos } from "@/components/relatorios/DestinoEnvio";
import { useAgencias } from "@/lib/agencias";
import {
  clientesEmOnboarding, diasRestantes, excluirChecklist, listarChecklists, listarPassosPadrao, listarTemplates,
  type ChecklistSalvo, type ClienteOnboarding, type PassoPadrao, type TemplateChecklist,
} from "@/lib/checklistApi";

type Aba = "onboarding" | "enviados" | "templates" | "padroes";

// Checklist de próximos passos dos clientes em onboarding. ?aba=enviados|templates|padroes e ?cliente=<id> abre o editor.
export const Route = createFileRoute("/_authenticated/checklist")({
  validateSearch: (s: Record<string, unknown>): { aba?: "enviados" | "templates" | "padroes"; cliente?: string } => ({
    ...(s.aba === "enviados" || s.aba === "templates" || s.aba === "padroes" ? { aba: s.aba } : {}),
    ...(typeof s.cliente === "string" && s.cliente ? { cliente: s.cliente } : {}),
  }),
  component: ChecklistPage,
});

const progresso = (c: ChecklistSalvo) => {
  const preenchidos = c.passos.filter((p) => p.texto.trim());
  return `${preenchidos.filter((p) => p.concluido).length} de ${preenchidos.length} concluídos`;
};
const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

function ChecklistPage() {
  const { aba, cliente } = Route.useSearch();
  const navigate = useNavigate();
  const { label } = useAgencias();
  const [clientes, setClientes] = useState<ClienteOnboarding[]>([]);
  const [checklists, setChecklists] = useState<ChecklistSalvo[]>([]);
  const [templates, setTemplates] = useState<TemplateChecklist[]>([]);
  const [padroes, setPadroes] = useState<PassoPadrao[]>([]);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    try {
      const [c, k, m, p] = await Promise.all([clientesEmOnboarding(), listarChecklists(), listarTemplates(), listarPassosPadrao()]);
      setClientes(c); setChecklists(k); setTemplates(m); setPadroes(p);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao carregar"); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const porCliente = useMemo(() => new Map(checklists.map((c) => [c.cliente_id, c])), [checklists]);
  const abaAtual: Aba = aba ?? "onboarding";
  const ir = (a: Aba, clienteId?: string) =>
    navigate({ to: "/checklist", search: { ...(a !== "onboarding" ? { aba: a } : {}), ...(clienteId ? { cliente: clienteId } : {}) } });

  // Cliente aberto: da lista de onboarding ou de um checklist salvo (cliente que já saiu do onboarding ainda pode ser atualizado)
  const salvo = cliente ? porCliente.get(cliente) ?? null : null;
  const aberto: ClienteOnboarding | null = cliente
    ? clientes.find((c) => c.id === cliente) ?? (salvo?.cliente ? { id: cliente, nome: salvo.cliente.nome, agencia: salvo.cliente.agencia } : null)
    : null;

  const apagar = async (c: ChecklistSalvo) => {
    try { await excluirChecklist(c.id); toast.success("Checklist excluído"); void carregar(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex"><ListChecks size={20} /></span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight">Checklist de próximos passos</h1>
          <p className="text-sm text-muted-foreground">Para clientes em onboarding: monta, copia ou envia no grupo e atualiza depois</p>
        </div>
        <BotaoSincronizarGrupos />
      </div>

      {aberto ? (
        <ChecklistCliente key={aberto.id} cliente={aberto} salvo={salvo} templates={templates} padroes={padroes} onMudou={() => void carregar()} onFechar={() => ir(abaAtual)} />
      ) : (
        <Tabs value={abaAtual} onValueChange={(v) => ir(v as Aba)}>
          <TabsList>
            <TabsTrigger value="onboarding">Em onboarding{clientes.length ? ` (${clientes.length})` : ""}</TabsTrigger>
            <TabsTrigger value="enviados">Enviados{checklists.length ? ` (${checklists.length})` : ""}</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="padroes">Passos padrão{padroes.length ? ` (${padroes.length})` : ""}</TabsTrigger>
          </TabsList>

          <TabsContent value="onboarding" className="mt-4">
            {!carregando && !clientes.length && <p className="text-sm text-muted-foreground">Nenhum cliente em onboarding. Marque "Em onboarding" no cliente, na aba Clientes Ativos.</p>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {clientes.map((c) => {
                const k = porCliente.get(c.id);
                return (
                  <button key={c.id} type="button" onClick={() => ir("onboarding", c.id)} className="rounded-xl border p-4 text-left hover:bg-muted/50">
                    <span className="block font-medium">{c.nome}</span>
                    <span className="text-xs text-muted-foreground">{label(c.agencia)} · {k ? `${progresso(k)} · atualizado ${dataCurta(k.atualizado_em)}` : "Sem checklist"}</span>
                  </button>
                );
              })}
            </div>
          </TabsContent>

          <TabsContent value="enviados" className="mt-4 space-y-2">
            <p className="text-xs text-muted-foreground">Cada checklist some 30 dias depois da última atualização.</p>
            {!carregando && !checklists.length && <p className="text-sm text-muted-foreground">Nenhum checklist salvo.</p>}
            {checklists.map((c) => (
              <Card key={c.id}><CardContent className="flex flex-wrap items-center gap-3 p-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => ir("enviados", c.cliente_id)}>
                  <span className="block font-medium">{c.cliente?.nome ?? "Cliente"}</span>
                  <span className="text-xs text-muted-foreground">
                    {progresso(c)} · {c.enviado_em ? `enviado ${dataCurta(c.enviado_em)}` : "não enviado"} · sai em {diasRestantes(c.atualizado_em)} dias
                  </span>
                </button>
                <Button variant="ghost" size="icon" aria-label="Excluir checklist" onClick={() => void apagar(c)}><Trash2 className="h-4 w-4" /></Button>
              </CardContent></Card>
            ))}
          </TabsContent>

          <TabsContent value="templates" className="mt-4">
            <TemplatesChecklist templates={templates} padroes={padroes} onMudou={() => void carregar()} />
          </TabsContent>

          <TabsContent value="padroes" className="mt-4">
            <PassosPadrao padroes={padroes} onMudou={() => void carregar()} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Menu**

Em `src/lib/nav.tsx`: acrescentar `ListChecks` ao import do `lucide-react` e, no grupo "Ferramentas", logo depois da linha da "Calculadora de taxas":

```tsx
      { label: "Checklist de onboarding", icon: <ListChecks size={17} />, to: "/checklist", palavras: ["checklist", "próximos passos", "onboarding", "passos", "whatsapp", "cliente novo", "prazos"] },
```

Em `src/lib/menuConfig.ts:39`, no grupo "Clientes": trocar `"/onboarding", "/roadmap"` por `"/onboarding", "/checklist", "/roadmap"`.

- [ ] **Step 5: Build e testes**

Run: `npm run build` (regenera `src/routeTree.gen.ts`), depois `npm test` e `rtk npx tsc --noEmit`.
Expected: build ok, todos os testes passam (inclusive `menuConfig.test.ts`, que exige a rota nova no menu novo).

- [ ] **Step 6: Commit**

```bash
git add src/components/checklist/TemplatesChecklist.tsx src/components/checklist/PassosPadrao.tsx src/routes/_authenticated/checklist.tsx src/lib/nav.tsx src/lib/menuConfig.ts src/routeTree.gen.ts
git commit -m "feat(checklist): aba Checklist de onboarding com enviados, templates e passos padrão"
```

---

### Task 6: Conferência visual, envio de teste e publicação

**Files:** nenhum novo (só prints no scratchpad).

- [ ] **Step 1: Preparar o cliente de teste (nunca grupo de cliente)**

Criar pelo SQL um cliente temporário marcado em onboarding e com destino no contato do André (o jid está em `ENVIO_TESTE_JIDS`; ver `_knowledge/modulos/atendimento.md` no cofre):

```sql
insert into public.clientes (nome, agencia, em_onboarding) values ('[TESTE] Checklist', 'effect', true) returning id;
-- com o id retornado e o jid do contato do André:
insert into public.relatorios_envio_destinos (cliente_id, jid, nome, tipo) values ('<id>', '<jid do André>', 'André (teste)', 'contato');
```
Se `clientes` exigir outras colunas obrigatórias, copiar os valores de um cliente existente na mesma consulta.

- [ ] **Step 2: Conferir com playwright-cli (skill), desktop e celular**

Roteiro: abrir `/checklist`; ver "[TESTE] Checklist" na aba Em onboarding; abrir; primeiro "Em branco" (testar os passos padrão abaixo do zero), depois trocar para "Meta + Google"; dar prazo em 2 passos da nossa parte, concluir 1, ligar o Drive no último passo do cliente e colar um link; desligar a águia e ligar de novo; conferir na prévia: concluído primeiro com `_Concluído_ ✅`, prazo em itálico, link só no passo com Drive. Passos padrão: "Adicionar passo" na nossa parte, focar o campo vazio (a lista abre com todos os padrões da nossa parte), digitar `planejamneto` (a lista afunila para o planejamento), escolher com seta + Enter; digitar `materiaisdisponiveis` num passo do cliente e escolher com o mouse (o Drive liga sozinho); escrever um passo novo e clicar em "Salvar como passo padrão" (o ícone vira o de "já é padrão"). Copiar; Enviar no grupo (2 cliques). Abrir a aba Enviados: o checklist aparece com "1 de N concluídos" (N = passos preenchidos; passo vazio não conta) e "sai em 30 dias"; abrir de novo, concluir mais 1 e reenviar. Aba Templates: criar "Teste", salvar, excluir. Aba Passos padrão: buscar `pixl meta`, achar o passo do Pixel; excluir o passo salvo no teste (2 cliques). Prints em `C:\Users\Andre\AppData\Local\Temp\claude\23b9349d351cd0a8\b7b16f5e-ccfa-41f8-a448-5a432463a5b8\scratchpad`.
Expected: as duas mensagens chegam no WhatsApp do André (fila do Atendimento, até 1 min) com negrito e itálico certos; nada quebra no celular (passos empilham, prévia abaixo).

- [ ] **Step 3: Limpar o teste**

```sql
delete from public.clientes where nome = '[TESTE] Checklist';   -- cascata leva checklist e destino
delete from public.checklist_templates where nome = 'Teste';
```

- [ ] **Step 4: Publicar e fechar**

Run: `git push` (push na main publica no Cloudflare). Conferir `/checklist` em `gestao.andrelopes.digital`.
Commit final (se houver ajuste) com `Closes #n` da issue aberta no início.

- [ ] **Step 5: Registrar no cofre**

Nota nova `_knowledge/modulos/checklist.md` (como funciona, tabelas, formato da mensagem, passos padrão com a busca tolerante, limpeza de 30 dias, reuso do envio do Atendimento), linha em `_memory/current-state.md`, topo de `_memory/historico.md`, `_knowledge/tecnico/banco-de-dados.md` (3 tabelas e o cron `checklists-limpar`). Sem segredos nem o jid do André.
