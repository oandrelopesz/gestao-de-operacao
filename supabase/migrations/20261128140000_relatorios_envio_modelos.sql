-- Modelos de sequência de envio: um nome e os blocos [{tipo:'imagem'|'texto'|'relatorio', texto?, imagem_caminho?, legenda?}].
-- imagem_caminho é o caminho no módulo "arquivos" do R2 (ex.: relatorios-envio/<uuid>.png).
create table if not exists public.relatorios_envio_modelos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  blocos jsonb not null default '[{"tipo":"relatorio"}]',
  atualizado_em timestamptz not null default now()
);

alter table public.relatorios_envio_modelos enable row level security;
drop policy if exists so_andre on public.relatorios_envio_modelos;
create policy so_andre on public.relatorios_envio_modelos as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.relatorios_envio_modelos from anon;
