-- Mensagem do alerta: título só com status e cliente (nunca a operação 'Principal'), linha em branco, depois o que aconteceu.
create or replace function public.alertas_saldo_real_pendentes(p_tipos text[])
returns table (saldo_ads_id uuid, tipo text, ciclo text, mensagem text)
language sql stable as $$
  with c as (
    select v.id, v.cliente_nome, v.operacao_nome, v.plataformas[1] as plataforma, v.moeda,
           v.saldo_atual_estimado as saldo, v.pagamento, v.lido_em, v.positivo_em, v.pagamento_ok_em,
           case v.status_alerta when 'pagamento' then 'pagamento' when 'zerado' then 'esgotado' else 'baixo' end as tipo,
           (now() at time zone 'America/Sao_Paulo')::date::text as hoje
    from public.saldo_ads_view v
    where v.origem = 'real' and v.status_alerta in ('pagamento', 'zerado', 'alerta') and coalesce(v.alerta_dispensado, false) = false
  ), m as (
    select c.*, case c.tipo when 'esgotado' then coalesce(c.positivo_em::text, 'nunca')
                when 'pagamento' then c.hoje || case when (c.pagamento_ok_em at time zone 'America/Sao_Paulo')::date::text = c.hoje   -- voltou a ok hoje e falhou de novo: ciclo novo
                                                     then '#' || to_char(c.pagamento_ok_em at time zone 'UTC', 'HH24MISSMS') else '' end
                else c.hoje end as ciclo,
           c.cliente_nome || case when coalesce(c.operacao_nome, '') <> '' and lower(c.operacao_nome) <> 'principal' then ' (' || c.operacao_nome || ')' else '' end as titulo
    from c
  )
  select m.id, m.tipo, m.ciclo,
    case m.tipo
      when 'baixo' then '⚠️ *SALDO BAIXO - ' || m.titulo || '*' || E'\n\n'
        || 'Saldo real do *' || coalesce(m.plataforma, 'conta') || '*: *' || public.formatar_moeda(m.saldo, m.moeda) || '* (lido há ' || round(extract(epoch from now() - m.lido_em) / 60) || ' min)' || E'\n'
        || 'Aviso quando fica abaixo de R$ 200.'
      when 'esgotado' then '🚨 *SALDO ESGOTADO - ' || m.titulo || '*' || E'\n\n'
        || 'A verba do *' || coalesce(m.plataforma, 'conta') || '* *acabou* (saldo real zerado).'
      else '💳 *FALHA DE PAGAMENTO - ' || m.titulo || '*' || E'\n\n'
        || 'A conta do *' || coalesce(m.plataforma, 'anúncios') || '* está com pagamento '
        || case m.pagamento when 'pendente' then 'pendente' when 'graca' then 'em período de graça' else 'desativada' end || '.'
    end
  from m
  where m.tipo = any (p_tipos)
    and not exists (select 1 from public.alertas_saldo_real_enviados e where e.saldo_ads_id = m.id and e.tipo = m.tipo and e.ciclo = m.ciclo)
  order by m.tipo, m.cliente_nome;
$$;
