-- Saldo real: alertas de saldo baixo, esgotado e falha de pagamento (spec 2026-12-10). Idempotente.
create table if not exists public.alertas_saldo_real_enviados (
  id uuid primary key default gen_random_uuid(),
  saldo_ads_id uuid not null references public.saldo_ads(id) on delete cascade,
  tipo text not null check (tipo in ('baixo','esgotado','pagamento')),
  ciclo text not null,     -- baixo e pagamento: a data; esgotado: o último instante com saldo positivo
  mensagem text,
  enviado_em timestamptz not null default now(),
  unique (saldo_ads_id, tipo, ciclo)
);
alter table public.alertas_saldo_real_enviados enable row level security;
drop policy if exists so_andre on public.alertas_saldo_real_enviados;
create policy so_andre on public.alertas_saldo_real_enviados as permissive for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital')
  with check ((select auth.jwt() ->> 'email') = 'contato@andrelopes.digital');
revoke all on public.alertas_saldo_real_enviados from anon;

create or replace function public.alertas_saldo_real_pendentes(p_tipos text[])
returns table (saldo_ads_id uuid, tipo text, ciclo text, mensagem text)
language sql stable as $$
  with c as (
    select v.id, v.cliente_nome, v.operacao_nome, v.plataformas[1] as plataforma, v.moeda,
           v.saldo_atual_estimado as saldo, v.pagamento, v.lido_em, v.positivo_em,
           case v.status_alerta when 'pagamento' then 'pagamento' when 'zerado' then 'esgotado' else 'baixo' end as tipo,
           (now() at time zone 'America/Sao_Paulo')::date::text as hoje
    from public.saldo_ads_view v
    where v.origem = 'real' and v.status_alerta in ('pagamento', 'zerado', 'alerta') and coalesce(v.alerta_dispensado, false) = false
  ), m as (
    select c.*, case c.tipo when 'esgotado' then coalesce(c.positivo_em::text, 'nunca') else c.hoje end as ciclo,
           c.cliente_nome || case when coalesce(c.operacao_nome, '') <> '' then ' (' || c.operacao_nome || ')' else '' end
             || ' · ' || coalesce(c.plataforma, '') as titulo
    from c
  )
  select m.id, m.tipo, m.ciclo,
    case m.tipo
      when 'baixo' then '⚠️ *SALDO BAIXO - ' || m.titulo || '*' || E'\n'
        || 'Saldo real: *' || public.formatar_moeda(m.saldo, m.moeda) || '* (lido há ' || round(extract(epoch from now() - m.lido_em) / 60) || ' min)' || E'\n'
        || 'Aviso quando fica abaixo de R$ 200.'
      when 'esgotado' then '🚨 *SALDO ESGOTADO - ' || m.titulo || '*' || E'\n'
        || 'A verba do *' || coalesce(m.plataforma, 'conta') || '* *acabou* (saldo real zerado).'
      else '💳 *FALHA DE PAGAMENTO - ' || m.titulo || '*' || E'\n'
        || 'A conta do *' || coalesce(m.plataforma, 'anúncios') || '* está com pagamento '
        || case m.pagamento when 'pendente' then 'pendente' when 'graca' then 'em período de graça' else 'desativada' end || '.'
    end
  from m
  where m.tipo = any (p_tipos)
    and not exists (select 1 from public.alertas_saldo_real_enviados e where e.saldo_ads_id = m.id and e.tipo = m.tipo and e.ciclo = m.ciclo)
  order by m.tipo, m.cliente_nome;
$$;

create or replace function public.alertas_saldo_real_marcar(p_saldo_ads_id uuid, p_tipo text, p_ciclo text, p_mensagem text default null)
returns void language sql as $$
  insert into public.alertas_saldo_real_enviados (saldo_ads_id, tipo, ciclo, mensagem)
  values (p_saldo_ads_id, p_tipo, p_ciclo, p_mensagem) on conflict do nothing;
$$;
revoke all on function public.alertas_saldo_real_pendentes(text[]) from public, anon, authenticated;
revoke all on function public.alertas_saldo_real_marcar(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.alertas_saldo_real_pendentes(text[]) to service_role;
grant execute on function public.alertas_saldo_real_marcar(uuid, text, text, text) to service_role;

-- A RPC antiga (estimada) passa a ignorar conta com leitura real: sem aviso duplicado. Edita a definição vigente no lugar (idempotente).
do $$
declare def text := pg_get_functiondef('public.alertas_saldo_pendentes()'::regprocedure);
begin
  if position('v.origem = ''estimado''' in def) = 0 then
    if position('WHERE v.status_alerta IN' in def) = 0 then raise exception 'trecho esperado não encontrado em alertas_saldo_pendentes'; end if;
    execute replace(def, 'WHERE v.status_alerta IN', 'WHERE v.origem = ''estimado'' AND v.status_alerta IN');
  end if;
end $$;
