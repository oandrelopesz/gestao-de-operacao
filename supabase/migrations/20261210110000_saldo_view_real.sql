-- Saldo real: a view antiga vira "estimada" e a view com o nome de sempre passa a preferir a leitura real fresca (< 2 h).
-- Mesmas colunas e ordem de antes; novas no fim. Só funções leem a antiga por nome (late binding), nenhuma view depende dela. Idempotente.
do $$ begin
  if to_regclass('public.saldo_ads_estimado_view') is null and to_regclass('public.saldo_ads_view') is not null then
    alter view public.saldo_ads_view rename to saldo_ads_estimado_view;
  end if;
end $$;

create or replace view public.saldo_ads_view with (security_invoker = true) as
select
  e.id, e.user_id, e.cliente_id, e.cliente_nome, e.cliente_agencia, e.cliente_status_operacional, e.cliente_trafego_ativo,
  e.metodo_pagamento, e.plataformas, e.verba_diaria, e.ativo, e.observacoes, e.created_at, e.updated_at, e.alerta_dispensado_em,
  e.operacao_id, e.operacao_nome, e.operacao_ordem, e.moeda, e.cotacao_brl, e.verba_diaria_calc,
  e.saldo_total_acumulado, e.qtd_recargas, e.data_ultima_recarga, e.valor_ultima_recarga,
  case when r.saldo is not null then r.saldo_op else e.saldo_atual_estimado end as saldo_atual_estimado,
  case when r.saldo is not null then (case when e.verba_diaria_calc > 0 then r.saldo_op / e.verba_diaria_calc end) else e.dias_restantes end as dias_restantes,
  e.alerta_dispensado,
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
  r.lido_em, r.pagamento, r.positivo_em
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
