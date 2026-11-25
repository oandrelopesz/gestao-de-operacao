-- Relatórios: Meta pela API (26/11/2026). Decisão: _decisions/2026-11-25-meta-api-relatorios.md do cofre.
-- Liga cada BM ao secret do Supabase com o token dela. A conta de anúncio aponta para a BM por
-- relatorios_contas.grupo (= relatorios_meta_bms.bm). O token em si nunca fica no banco, só o NOME do secret.

create table if not exists public.relatorios_meta_bms (
  bm text primary key,
  secret text not null unique check (secret ~ '^META_TOKEN_[A-Z0-9_]+$'),
  ativa boolean not null default true
);

insert into public.relatorios_meta_bms (bm, secret) values
  ('André Lopes - Portfólio', 'META_TOKEN_ANDRE_LOPES'),
  ('Alt Digital', 'META_TOKEN_ALT'),
  ('Effect Digital Marketing', 'META_TOKEN_EFFECT'),
  ('Spike & Co', 'META_TOKEN_SPIKE')
on conflict (bm) do nothing;

alter table public.relatorios_meta_bms enable row level security;
drop policy if exists so_andre on public.relatorios_meta_bms;
create policy so_andre on public.relatorios_meta_bms as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.relatorios_meta_bms from anon;
