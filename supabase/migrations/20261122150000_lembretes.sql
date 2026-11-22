-- Lembretes (22/11/2026, aprovado pelo André): lembrete pontual ou recorrente; no horário sobe um popup
-- que trava o sistema até confirmar. Cada disparo vira uma linha em lembrete_avisos (chave única: não duplica).
-- Só o login do André (so_andre), como nas demais tabelas.

create table if not exists public.lembretes (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) between 1 and 120),
  descricao text,
  tipo text not null check (tipo in ('pontual','diario','semanal','dia_sim_dia_nao','mensal')),
  horarios text[] not null check (cardinality(horarios) >= 1),
  dias_semana smallint[] not null default '{}',
  dia_mes smallint check (dia_mes between 1 and 31),
  data_inicio date not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  constraint lembretes_semanal_tem_dias check (tipo <> 'semanal' or cardinality(dias_semana) >= 1),
  constraint lembretes_mensal_tem_dia check (tipo <> 'mensal' or dia_mes is not null),
  constraint lembretes_pontual_um_horario check (tipo <> 'pontual' or cardinality(horarios) = 1)
);

create table if not exists public.lembrete_avisos (
  id uuid primary key default gen_random_uuid(),
  lembrete_id uuid not null references public.lembretes(id) on delete cascade,
  disparo_em timestamptz not null,
  confirmado_em timestamptz,
  adiado_ate timestamptz,
  unique (lembrete_id, disparo_em)
);
create index if not exists lembrete_avisos_pendentes_idx on public.lembrete_avisos (disparo_em) where confirmado_em is null;

alter table public.lembretes enable row level security;
alter table public.lembrete_avisos enable row level security;

drop policy if exists so_andre on public.lembretes;
create policy so_andre on public.lembretes as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');

drop policy if exists so_andre on public.lembrete_avisos;
create policy so_andre on public.lembrete_avisos as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');

revoke all on public.lembretes from anon;
revoke all on public.lembrete_avisos from anon;
