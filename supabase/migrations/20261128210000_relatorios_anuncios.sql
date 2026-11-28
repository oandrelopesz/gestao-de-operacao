-- Top 3 criativos por campanha (só clientes marcados, hoje a Construflama): investimento e leads por anúncio e dia.
alter table public.relatorios_contas add column if not exists top_criativos boolean not null default false;
create table if not exists public.relatorios_anuncios_dia (
  conta uuid not null references public.relatorios_contas(id) on delete cascade,
  campanha text not null,
  anuncio_id text not null,
  anuncio text not null,
  data date not null,
  investimento numeric not null default 0,
  leads numeric not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (conta, anuncio_id, data)
);
alter table public.relatorios_anuncios_dia enable row level security;
drop policy if exists so_andre on public.relatorios_anuncios_dia;
create policy so_andre on public.relatorios_anuncios_dia as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.relatorios_anuncios_dia from anon;
update public.relatorios_contas set top_criativos = true where id = '02f808f6-71db-40a9-b076-a5a4398d4544'; -- Construflama (Meta)
