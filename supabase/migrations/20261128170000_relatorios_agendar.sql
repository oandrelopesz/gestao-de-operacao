-- Agendar envios (28/11/2026).
-- 1) Relatório gerado dura 24 h; o texto da semana (o que aconteceu, ações, recomendações) some junto, e só volta quando o André preencher de novo.
--    A limpeza passa a rodar de hora em hora (antes: 1x/dia) para respeitar as 24 h.
create or replace function public.relatorios_limpar() returns void language sql security definer set search_path = public as $$
  delete from public.relatorios_metricas_dia where data_fim < current_date - 60;
  delete from public.relatorios_semana s using public.relatorios_gerados g
    where g.cliente_id = s.cliente_id and g.criado_em < now() - interval '24 hours';
  delete from public.relatorios_gerados where criado_em < now() - interval '24 hours';
$$;
revoke all on function public.relatorios_limpar() from public, anon, authenticated;
select cron.schedule('relatorios-limpar', '30 * * * *', $$select public.relatorios_limpar()$$);

-- 2) Agendamento: destino_teste só para testes (a função confere se está na lista de teste); iniciado_em marca a rodada.
alter table public.relatorios_envio_agendamentos
  add column if not exists destino_teste text,
  add column if not exists iniciado_em timestamptz;

-- 3) A cada minuto, se há agendamento vencido (ou rodando), acorda a função. Sem agendamento, não chama nada.
create or replace function public.relatorios_envio_tick() returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  if exists (select 1 from public.relatorios_envio_agendamentos where (estado = 'agendado' and quando <= now()) or estado = 'rodando') then
    perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-envio',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
      timeout_milliseconds := 10000, body := jsonb_build_object('acao', 'tick'));
  end if;
end $$;
revoke all on function public.relatorios_envio_tick() from public, anon, authenticated;
select cron.schedule('relatorios-envio-tick', '* * * * *', $$select public.relatorios_envio_tick()$$);
