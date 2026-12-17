-- Prompts para edição (aba /prompts): prompt de edição de vídeo por cliente.
-- Spec: docs/superpowers/specs/2026-12-17-prompts-edicao-design.md. Idempotente.
-- O churn só esconde o prompt, e quem decide é a leitura (churnEncerrado no front): nada aqui apaga por status.
create table if not exists public.prompts_edicao (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  titulo text not null check (btrim(titulo) <> ''),
  conteudo text not null check (btrim(conteudo) <> ''),
  criado_em timestamptz not null default now()
);
create index if not exists prompts_edicao_cliente on public.prompts_edicao (cliente_id);

alter table public.prompts_edicao enable row level security;
drop policy if exists so_andre on public.prompts_edicao;
create policy so_andre on public.prompts_edicao as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.prompts_edicao from anon;

-- O grupo Ferramentas tem ordem salva e aba nova cairia no fim: entra logo depois da Central de arquivos.
update public.app_config c
set valor = jsonb_insert(c.valor, array['ordem', 'Ferramentas', p.i::text], '"/prompts"', true)
from (
  select e.ordinality - 1 as i
  from public.app_config a, jsonb_array_elements_text(a.valor -> 'ordem' -> 'Ferramentas') with ordinality e
  where a.chave = 'menu' and e.value = '/central'
) p
where c.chave = 'menu' and not (c.valor -> 'ordem' -> 'Ferramentas') ? '/prompts';

notify pgrst, 'reload schema';
