-- Relatórios semanais, Fase 1 (24/11/2026). Spec: docs/superpowers/specs/2026-11-24-relatorios-semanais-design.md
-- Linhas diárias do Google (script) e CSV do Meta/TikTok; templates de métricas; texto da semana; relatório gerado (24 h).
-- Só o login do André (so_andre). O ingest grava com service_role.

create table if not exists public.relatorios_contas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  plataforma text not null check (plataforma in ('meta','google','tiktok')),
  conta_id text not null,
  conta_nome text not null,
  grupo text,                       -- BM, login do Google ou Business Center
  ativa boolean not null default true,
  ultimo_envio timestamptz,
  criado_em timestamptz not null default now(),
  unique (plataforma, conta_id)
);
-- um cliente tem no máximo uma conta ligada por plataforma
create unique index if not exists relatorios_contas_cliente_plataforma_idx
  on public.relatorios_contas (cliente_id, plataforma) where cliente_id is not null;

-- data_fim = data nas linhas diárias; data_fim > data nas linhas de CSV sem coluna de dia (período fechado)
create table if not exists public.relatorios_metricas_dia (
  id bigint generated always as identity primary key,
  conta uuid not null references public.relatorios_contas(id) on delete cascade,
  campanha text not null,
  data date not null,
  data_fim date not null,
  m jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  unique (conta, campanha, data, data_fim)
);
create index if not exists relatorios_metricas_dia_busca_idx on public.relatorios_metricas_dia (conta, data_fim, data);

create table if not exists public.relatorios_templates (
  id uuid primary key default gen_random_uuid(),
  plataforma text not null check (plataforma in ('meta','google','tiktok')),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  metricas jsonb not null check (jsonb_typeof(metricas) = 'array' and jsonb_array_length(metricas) >= 1),
  criado_em timestamptz not null default now(),
  unique (plataforma, nome)
);

create table if not exists public.relatorios_template_uso (
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  plataforma text not null check (plataforma in ('meta','google','tiktok')),
  template_id uuid not null references public.relatorios_templates(id) on delete cascade,
  primary key (cliente_id, plataforma)
);

-- Uma linha por cliente (sem histórico). `semana` = segunda-feira da semana a que o texto se refere;
-- o texto só vale para "Gerar" se a semana for a do relatório atual.
create table if not exists public.relatorios_semana (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  semana date not null,
  descricao text not null default '',
  acoes jsonb not null default '[]'::jsonb,
  ajustes jsonb not null default '[]'::jsonb,   -- [{ "rede": "google", "valor": 6 }]
  atualizado_em timestamptz not null default now()
);

create table if not exists public.relatorios_ocultos (
  tipo text not null check (tipo in ('cliente','agencia')),
  ref text not null,
  primary key (tipo, ref)
);

create table if not exists public.relatorios_gerados (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  texto text not null,
  ini date not null,
  fim date not null,
  plataformas text[] not null default '{}',
  criado_em timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['relatorios_contas','relatorios_metricas_dia','relatorios_templates','relatorios_template_uso','relatorios_semana','relatorios_ocultos','relatorios_gerados']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($f$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$f$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Limpeza diária (03:30 UTC): linhas com mais de 60 dias e relatórios gerados há mais de 24 h
create or replace function public.relatorios_limpar() returns void language sql security definer set search_path = public as $$
  delete from public.relatorios_metricas_dia where data_fim < current_date - 60;
  delete from public.relatorios_gerados where criado_em < now() - interval '24 hours';
$$;
revoke all on function public.relatorios_limpar() from public, anon, authenticated;
select cron.schedule('relatorios-limpar', '30 3 * * *', $$select public.relatorios_limpar()$$);
