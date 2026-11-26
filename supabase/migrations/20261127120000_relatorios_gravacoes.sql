-- Fila de gravação das notas de relatório no Obsidian. O navegador só enfileira; o agente local (tools/vault-agent) grava.
create table if not exists public.relatorios_gravacoes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  cliente_nome text not null,
  plataforma text not null,
  nome text not null,
  inicio date not null,
  fim date not null,
  conteudo text not null,
  status text not null default 'pendente' check (status in ('pendente','gravando','gravado','ja_existia','erro')),
  lease_ate timestamptz,
  erro text,
  criado_em timestamptz not null default now(),
  gravado_em timestamptz
);
create index if not exists relatorios_gravacoes_status on public.relatorios_gravacoes (status, criado_em);
alter table public.relatorios_gravacoes enable row level security;
drop policy if exists so_andre on public.relatorios_gravacoes;
create policy so_andre on public.relatorios_gravacoes as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.relatorios_gravacoes from anon;
