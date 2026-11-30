-- Clientes ocultos só no Atendimento (separado de relatorios_ocultos).
create table if not exists public.atendimento_ocultos (
  cliente_id uuid primary key references public.clientes(id) on delete cascade
);
alter table public.atendimento_ocultos enable row level security;
drop policy if exists so_andre on public.atendimento_ocultos;
create policy so_andre on public.atendimento_ocultos as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.atendimento_ocultos from anon;
