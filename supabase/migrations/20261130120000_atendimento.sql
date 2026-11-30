-- Atendimento: sugestões e alertas do Grok Bot no sistema (30/11/2026).
create table if not exists public.atendimento_sugestoes (
  id uuid primary key default gen_random_uuid(),
  rodada text not null,
  cliente text not null,
  cliente_id uuid references public.clientes(id) on delete set null,
  agencia text not null,
  etiqueta text not null check (etiqueta in ('effect','pessoal','spike','alt')),
  chat_nome text not null,
  chat_tipo text not null check (chat_tipo in ('grupo','privado')),
  telefone text,
  jid text,
  texto text not null,
  texto_original text not null,
  texto_antes_ia text,
  motivo text not null default '',
  estado text not null default 'pendente' check (estado in ('pendente','agendada','enviando','enviada','descartada','falhou','substituida')),
  erro text,
  aviso_mencao text,
  agendada_para timestamptz,
  lote uuid,
  enviando_ate timestamptz,
  enviada_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists atendimento_sugestoes_pendente
  on public.atendimento_sugestoes (lower(cliente), lower(chat_nome)) where estado = 'pendente';
create index if not exists atendimento_sugestoes_fila on public.atendimento_sugestoes (estado, agendada_para);
create index if not exists atendimento_sugestoes_dup on public.atendimento_sugestoes (jid, enviada_em desc) where estado = 'enviada';

create table if not exists public.atendimento_alertas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('sem_resposta','privado','pedido_spike','pedido_alt')),
  cliente text not null,
  etiqueta text not null check (etiqueta in ('effect','pessoal','spike','alt')),
  chat_nome text not null,
  chat_tipo text not null check (chat_tipo in ('grupo','privado')),
  telefone text,
  jid text,
  ultima_msg_em timestamptz,
  trecho text not null default '',
  estado text not null default 'aberto' check (estado in ('aberto','resolvido')),
  resolvido_por text,
  resolvido_em timestamptz,
  criado_em timestamptz not null default now()
);
create unique index if not exists atendimento_alertas_aberto
  on public.atendimento_alertas (tipo, lower(chat_nome)) where estado = 'aberto';

create table if not exists public.atendimento_contatos (
  chat_nome text primary key,
  jid text not null,
  atualizado_em timestamptz not null default now()
);

-- Uma linha só. ate = lease de quem está enviando; proximo_em = quando a próxima mensagem pode sair.
create table if not exists public.atendimento_fila (
  id int primary key default 1 check (id = 1),
  ate timestamptz not null default 'epoch',
  proximo_em timestamptz not null default 'epoch'
);
insert into public.atendimento_fila (id) values (1) on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['atendimento_sugestoes','atendimento_alertas','atendimento_contatos','atendimento_fila'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists so_andre on public.%I', t);
    execute format($p$create policy so_andre on public.%I as permissive for all to authenticated
      using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
      with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')$p$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- A cada minuto, se há mensagem agendada vencida (ou em envio), acorda a função. Sem nada na fila, não chama.
create or replace function public.atendimento_tick() returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  if exists (select 1 from public.atendimento_sugestoes where (estado = 'agendada' and agendada_para <= now()) or estado = 'enviando') then
    perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/atendimento',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
      timeout_milliseconds := 10000, body := jsonb_build_object('acao', 'tick'));
  end if;
end $$;
revoke all on function public.atendimento_tick() from public, anon, authenticated;
select cron.schedule('atendimento-tick', '* * * * *', $$select public.atendimento_tick()$$);

-- Limpeza: sugestões e alertas fechados há mais de 30 dias saem.
create or replace function public.atendimento_limpar() returns void language sql security definer set search_path = public as $$
  delete from public.atendimento_sugestoes where estado in ('enviada','descartada','substituida','falhou') and atualizado_em < now() - interval '30 days';
  delete from public.atendimento_alertas where estado = 'resolvido' and resolvido_em < now() - interval '30 days';
$$;
revoke all on function public.atendimento_limpar() from public, anon, authenticated;
select cron.schedule('atendimento-limpar', '40 3 * * *', $$select public.atendimento_limpar()$$);
