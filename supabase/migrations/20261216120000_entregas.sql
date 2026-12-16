-- Entregas pendentes (16/12/2026). Spec: docs/superpowers/specs/2026-12-16-entregas-pendentes-design.md
-- Idempotente. Só objetos novos; atendimento_sugestoes só ganha um trigger.
create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null default '',
  cliente_id uuid references public.clientes(id) on delete set null,
  validade_dias int not null default 2 check (validade_dias between 1 and 15),
  expira_em timestamptz not null default (now() + interval '2 days'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.entrega_passos (
  id uuid primary key default gen_random_uuid(),
  entrega_id uuid not null references public.entregas(id) on delete cascade,
  ordem int not null,
  tipo text not null check (tipo in ('texto','audio','arquivo')),
  texto text,
  anexo jsonb,
  sugestao_id uuid references public.atendimento_sugestoes(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists entrega_passos_entrega on public.entrega_passos (entrega_id, ordem);
create index if not exists entrega_passos_sugestao on public.entrega_passos (sugestao_id) where sugestao_id is not null;
create index if not exists entregas_expira on public.entregas (expira_em);

alter table public.entregas enable row level security;
alter table public.entrega_passos enable row level security;
do $$
declare t text;
begin
  foreach t in array array['entregas','entrega_passos'] loop
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($f$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$f$, t);
  end loop;
end $$;
revoke all on public.entregas, public.entrega_passos from anon;
grant select, insert, update, delete on public.entregas, public.entrega_passos to authenticated;
grant all on public.entregas, public.entrega_passos to service_role;

-- Enviado = apagado: quando a sugestão vira 'enviada', o passo some; se a entrega ficou sem passos, ela também.
create or replace function public.entrega_passo_enviado() returns trigger language plpgsql security definer set search_path = public as $$
declare ent uuid;
begin
  delete from public.entrega_passos where sugestao_id = new.id returning entrega_id into ent;
  if ent is not null and not exists (select 1 from public.entrega_passos where entrega_id = ent) then
    delete from public.entregas where id = ent;
  end if;
  return new;
end $$;
revoke all on function public.entrega_passo_enviado() from public, anon, authenticated;
drop trigger if exists entrega_passo_enviado on public.atendimento_sugestoes;
create trigger entrega_passo_enviado after update of estado on public.atendimento_sugestoes
  for each row when (new.estado = 'enviada' and old.estado is distinct from 'enviada') execute function public.entrega_passo_enviado();
