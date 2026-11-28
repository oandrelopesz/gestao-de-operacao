-- Envio automático dos relatórios pelo WhatsApp (Evolution, instância "André Lopes - Business").
-- grupos: cache da lista de grupos do número (a Evolution leva ~2 min para listar, então o seletor lê daqui).
-- destinos: para onde cada cliente envia. sequencias: blocos fixos (imagem, texto, relatório) por agência ou por cliente.
-- agendamentos: envio marcado para um dia e hora. log: uma linha por envio feito ou que falhou.
create table if not exists public.relatorios_envio_grupos (
  jid text primary key,
  nome text not null,
  membros int,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.relatorios_envio_destinos (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  jid text not null,
  nome text not null,
  tipo text not null default 'grupo' check (tipo in ('grupo','contato')),
  sequencia_modo text not null default 'agencia' check (sequencia_modo in ('agencia','propria','nenhuma')),
  atualizado_em timestamptz not null default now()
);

-- blocos: [{tipo:'imagem'|'texto'|'relatorio', texto?, imagem_url?, legenda?}], o bloco 'relatorio' existe sempre uma vez.
create table if not exists public.relatorios_envio_sequencias (
  id uuid primary key default gen_random_uuid(),
  agencia text,
  cliente_id uuid references public.clientes(id) on delete cascade,
  blocos jsonb not null default '[{"tipo":"relatorio"}]',
  atualizado_em timestamptz not null default now(),
  check ((agencia is not null) <> (cliente_id is not null))
);
create unique index if not exists relatorios_envio_sequencias_agencia on public.relatorios_envio_sequencias (agencia) where agencia is not null;
create unique index if not exists relatorios_envio_sequencias_cliente on public.relatorios_envio_sequencias (cliente_id) where cliente_id is not null;

create table if not exists public.relatorios_envio_agendamentos (
  id uuid primary key default gen_random_uuid(),
  quando timestamptz not null,
  clientes uuid[] not null,
  periodo_dias int not null default 7,
  estado text not null default 'agendado' check (estado in ('agendado','rodando','feito','cancelado')),
  criado_em timestamptz not null default now()
);
create index if not exists relatorios_envio_agendamentos_estado on public.relatorios_envio_agendamentos (estado, quando);

create table if not exists public.relatorios_envio_log (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  destino_jid text,
  origem text not null check (origem in ('botao','agendado','teste')),
  status text not null check (status in ('enviado','falhou','pulado')),
  erro text,
  agendamento_id uuid references public.relatorios_envio_agendamentos(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists relatorios_envio_log_cliente on public.relatorios_envio_log (cliente_id, criado_em desc);

do $$
declare t text;
begin
  foreach t in array array['relatorios_envio_grupos','relatorios_envio_destinos','relatorios_envio_sequencias','relatorios_envio_agendamentos','relatorios_envio_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($p$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$p$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
