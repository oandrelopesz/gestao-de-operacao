-- Saldo real: alerta IMEDIATO ao cair abaixo de R$ 200 (tipo 'baixo_agora') + rotina diária das 09:00 com o saldo atual. Idempotente.
-- ciclo do baixo_agora = 'agora#' || ok_em, onde ok_em = última leitura com saldo >= R$ 200 (convertido pela cotação, mesma regra da view).
-- (positivo_em não serve: avança a cada leitura positiva.) Recarga que volta a passar de R$ 200 avança ok_em e rearma o alerta.

alter table public.saldo_leituras add column if not exists ok_em timestamptz;
update public.saldo_leituras set ok_em = lido_em
  where ok_em is null and saldo is not null and saldo * public.cotacao_brl(moeda) >= 200;

alter table public.alertas_saldo_real_enviados drop constraint if exists alertas_saldo_real_enviados_tipo_check;
alter table public.alertas_saldo_real_enviados add constraint alertas_saldo_real_enviados_tipo_check
  check (tipo in ('baixo','baixo_agora','esgotado','pagamento'));

create or replace function public.saldo_leitura_gravar(p_conta uuid, p_tipo text, p_saldo numeric, p_moeda text, p_pagamento text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_pagamento = 'ok' and exists (select 1 from public.saldo_leituras where conta = p_conta and pagamento <> 'ok') then
    update public.saldo_ads s set alerta_dispensado_em = null
    from public.relatorios_contas rc
    where rc.id = p_conta and s.cliente_id = rc.cliente_id and lower(s.plataformas[1]) = lower(rc.plataforma);
  end if;
  insert into public.saldo_leituras (conta, tipo, saldo, moeda, pagamento, lido_em, positivo_em, pagamento_ok_em, ok_em, erro)
  values (p_conta, p_tipo, p_saldo, coalesce(p_moeda, 'BRL'), p_pagamento, now(), case when p_saldo > 0 then now() end,
          case when p_pagamento = 'ok' then now() end,
          case when p_saldo * public.cotacao_brl(coalesce(p_moeda, 'BRL')) >= 200 then now() end, null)
  on conflict (conta) do update set tipo = excluded.tipo, saldo = excluded.saldo, moeda = excluded.moeda,
    pagamento = excluded.pagamento, lido_em = now(), erro = null,
    positivo_em = case when excluded.saldo > 0 then now() else public.saldo_leituras.positivo_em end,
    pagamento_ok_em = case when excluded.pagamento = 'ok' then now() else public.saldo_leituras.pagamento_ok_em end,
    ok_em = case when excluded.saldo * public.cotacao_brl(excluded.moeda) >= 200 then now() else public.saldo_leituras.ok_em end;
end $$;

-- View: mesma definição vigente, com ok_em no fim.
create or replace view public.saldo_ads_view with (security_invoker = true) as
select
  e.id, e.user_id, e.cliente_id, e.cliente_nome, e.cliente_agencia, e.cliente_status_operacional, e.cliente_trafego_ativo,
  e.metodo_pagamento, e.plataformas, e.verba_diaria, e.ativo, e.observacoes, e.created_at, e.updated_at, e.alerta_dispensado_em,
  e.operacao_id, e.operacao_nome, e.operacao_ordem, e.moeda, e.cotacao_brl, e.verba_diaria_calc,
  e.saldo_total_acumulado, e.qtd_recargas, e.data_ultima_recarga, e.valor_ultima_recarga,
  case when r.saldo is not null then r.saldo_op else e.saldo_atual_estimado end as saldo_atual_estimado,
  case when r.saldo is not null then (case when e.verba_diaria_calc > 0 then r.saldo_op / e.verba_diaria_calc end) else e.dias_restantes end as dias_restantes,
  case when r.conta is not null and r.pagamento <> 'ok'
         then (e.alerta_dispensado_em is not null and e.alerta_dispensado_em > coalesce(r.pagamento_ok_em, '-infinity'::timestamptz))
         else e.alerta_dispensado end as alerta_dispensado,
  case when r.saldo is not null then (case when e.verba_diaria_calc > 0 then current_date + floor(r.saldo_op / e.verba_diaria_calc)::int end) else e.data_prevista_fim end as data_prevista_fim,
  case
    when e.status_alerta in ('pausado', 'inativo') then e.status_alerta
    when r.conta is not null and r.pagamento <> 'ok' then 'pagamento'
    when r.saldo is not null then case when r.saldo <= 0 then 'zerado'
                                       when r.saldo_brl < 200 then 'alerta'   -- ponytail: limite fixo de R$ 200 (decisão do André); virar coluna se precisar variar por cliente
                                       else 'ok' end
    else e.status_alerta
  end as status_alerta,
  e.ultimo_ajuste, e.plataforma_pausada, e.plataforma_pausada_desde,
  case when r.conta is not null then 'real' else 'estimado' end as origem,
  r.lido_em, r.pagamento, r.positivo_em, r.tipo as leitura_tipo, r.pagamento_ok_em, r.ok_em
from public.saldo_ads_estimado_view e
left join lateral (
  -- ponytail: casa por cliente + plataforma; cliente com 2 contas Meta em operações diferentes mostra a mesma leitura nas duas
  select sl.*,
         sl.saldo * public.cotacao_brl(sl.moeda) / nullif(e.cotacao_brl, 0) as saldo_op,
         sl.saldo * public.cotacao_brl(sl.moeda) as saldo_brl
  from public.saldo_leituras sl
  join public.relatorios_contas rc on rc.id = sl.conta
  where rc.ativa and rc.cliente_id = e.cliente_id and lower(rc.plataforma) = lower(e.plataformas[1])
    and sl.lido_em > now() - interval '2 hours'
  order by sl.lido_em desc limit 1
) r on true;
revoke all on public.saldo_ads_view from anon;
grant select on public.saldo_ads_view to authenticated, service_role;

create or replace function public.alertas_saldo_real_pendentes(p_tipos text[])
returns table (saldo_ads_id uuid, tipo text, ciclo text, mensagem text)
language sql stable as $$
  with c as (
    select v.id, v.cliente_nome, v.operacao_nome, v.plataformas[1] as plataforma, v.moeda,
           v.saldo_atual_estimado as saldo, v.pagamento, v.lido_em, v.positivo_em, v.pagamento_ok_em, v.ok_em,
           (now() at time zone 'America/Sao_Paulo')::date::text as hoje,
           -- saldo baixo gera dois candidatos: o aviso imediato e a rotina diária; o resto, um só
           case v.status_alerta when 'pagamento' then array['pagamento'] when 'zerado' then array['esgotado'] else array['baixo', 'baixo_agora'] end as tipos
    from public.saldo_ads_view v
    where v.origem = 'real' and v.status_alerta in ('pagamento', 'zerado', 'alerta') and coalesce(v.alerta_dispensado, false) = false
  ), m as (
    select c.*, t.tipo,
           case t.tipo when 'esgotado' then coalesce(c.positivo_em::text, 'nunca')
                when 'baixo_agora' then 'agora#' || coalesce(c.ok_em::text, 'nunca')
                when 'pagamento' then c.hoje || case when (c.pagamento_ok_em at time zone 'America/Sao_Paulo')::date::text = c.hoje   -- voltou a ok hoje e falhou de novo: ciclo novo
                                                     then '#' || to_char(c.pagamento_ok_em at time zone 'UTC', 'HH24MISSMS') else '' end
                else c.hoje end as ciclo,
           c.cliente_nome || case when coalesce(c.operacao_nome, '') <> '' and lower(c.operacao_nome) <> 'principal' then ' (' || c.operacao_nome || ')' else '' end as titulo
    from c cross join lateral unnest(c.tipos) as t(tipo)
  )
  select m.id, m.tipo, m.ciclo,
    case m.tipo
      when 'baixo_agora' then '⚠️ *SALDO BAIXO - ' || m.titulo || '*' || E'\n\n'
        || 'O saldo do *' || coalesce(m.plataforma, 'conta') || '* abaixou de R$ 200: *' || public.formatar_moeda(m.saldo, m.moeda) || '* (lido há ' || round(extract(epoch from now() - m.lido_em) / 60) || ' min).'
      when 'baixo' then '⚠️ *SALDO BAIXO - ' || m.titulo || '*' || E'\n\n'
        || 'Saldo atual lido do *' || coalesce(m.plataforma, 'conta') || '*: *' || public.formatar_moeda(m.saldo, m.moeda) || '* (lido há ' || round(extract(epoch from now() - m.lido_em) / 60) || ' min). Segue abaixo de R$ 200.'
      when 'esgotado' then '🚨 *SALDO ESGOTADO - ' || m.titulo || '*' || E'\n\n'
        || 'A verba do *' || coalesce(m.plataforma, 'conta') || '* *acabou* (saldo real zerado).'
      else '💳 *FALHA DE PAGAMENTO - ' || m.titulo || '*' || E'\n\n'
        || 'A conta do *' || coalesce(m.plataforma, 'anúncios') || '* está com pagamento '
        || case m.pagamento when 'pendente' then 'pendente' when 'graca' then 'em período de graça' else 'desativada' end || '.'
    end
  from m
  where m.tipo = any (p_tipos)
    and not exists (select 1 from public.alertas_saldo_real_enviados e where e.saldo_ads_id = m.id and e.tipo = m.tipo and e.ciclo = m.ciclo)
    -- rotina diária some quando o aviso imediato já saiu nas últimas 12 h, ou acabou de cruzar (o próximo tick de 15 min ainda vai mandar o imediato)
    and not (m.tipo = 'baixo' and (
          coalesce(m.ok_em, '-infinity'::timestamptz) > now() - interval '30 minutes'
          or exists (select 1 from public.alertas_saldo_real_enviados e where e.saldo_ads_id = m.id and e.tipo = 'baixo_agora' and e.enviado_em > now() - interval '12 hours')))
  order by m.tipo, m.cliente_nome;
$$;
