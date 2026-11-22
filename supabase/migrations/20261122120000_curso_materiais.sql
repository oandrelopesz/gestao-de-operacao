-- Materiais dos cursos: árvore de pastas, arquivos, links e notas por curso.
create table if not exists public.curso_materiais (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references public.cursos(id) on delete cascade,
  parent_id uuid references public.curso_materiais(id) on delete cascade,
  tipo text not null check (tipo in ('pasta','arquivo','link','nota')),
  nome text not null check (length(btrim(nome)) > 0),
  descricao text,
  ordem int not null default 0,
  storage_path text,
  arquivo_nome text,
  tamanho bigint,
  url text,
  doc jsonb,
  conteudo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curso_materiais_arquivo_exige_path check (tipo <> 'arquivo' or storage_path is not null),
  constraint curso_materiais_link_exige_url check (tipo <> 'link' or (url is not null and length(btrim(url)) > 0))
);
create index if not exists curso_materiais_curso_idx on public.curso_materiais (curso_id);
create index if not exists curso_materiais_parent_idx on public.curso_materiais (parent_id);

drop trigger if exists curso_materiais_updated_at on public.curso_materiais;
create trigger curso_materiais_updated_at before update on public.curso_materiais
  for each row execute function public.handle_updated_at();

alter table public.curso_materiais enable row level security;
drop policy if exists so_andre on public.curso_materiais;
create policy so_andre on public.curso_materiais as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.curso_materiais from anon;

-- Ordem personalizada dos cursos na área de materiais (independente da aba Cursos)
alter table public.cursos add column if not exists ordem_materiais int;

-- Realtime: consumo de espaço e árvore atualizam sem recarregar
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'curso_materiais') then
    alter publication supabase_realtime add table public.curso_materiais;
  end if;
end $$;
