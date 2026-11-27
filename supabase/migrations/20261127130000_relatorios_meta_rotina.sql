-- Sincronização automática da Meta (27/11/2026): até hoje só o botão Sincronizar gravava dados novos; na sexta de manhã o banco parava na quarta.
-- Toda manhã (05:00 e 06:00 de Brasília) relê, conta a conta, a semana de relatório (sexta..quinta), a anterior e os dias até ONTEM (o dia de hoje nunca entra).
-- Uma chamada por conta e janela, escalonada por BM (cron separado), para não estourar o tempo da função nem o limite da Meta.
-- Brasília = UTC-3: 08:00 UTC = 05:00; 09:00 UTC = 06:00 (a 2ª passada pega ajustes tardios da Meta).
create or replace function public.relatorios_meta_rotina(p_bm text) returns void language plpgsql security definer set search_path = public as $$
declare
  ontem date := (now() at time zone 'America/Sao_Paulo')::date - 1;
  qui date; a_ini date; b_ini date; b_fim date;
  c record;
  chave text := (select valor from public.segredos_internos where nome = 'cron_key');
  hdr jsonb;
begin
  qui := ontem - ((extract(dow from ontem)::int - 4 + 7) % 7);  -- última quinta até ontem (semana do relatório: sexta..quinta)
  a_ini := qui - 6; b_fim := qui - 7; b_ini := qui - 13;
  hdr := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave);
  for c in select conta_id from public.relatorios_contas
           where plataforma = 'meta' and ativa and cliente_id is not null and grupo = p_bm order by conta_id loop
    perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-meta', headers := hdr, timeout_milliseconds := 150000,
      body := jsonb_build_object('acao', 'sincronizar', 'bm', p_bm, 'conta', c.conta_id, 'desde', b_ini, 'ate', b_fim, 'periodos', jsonb_build_array(jsonb_build_array(b_ini, b_fim))));
    perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-meta', headers := hdr, timeout_milliseconds := 150000,
      body := jsonb_build_object('acao', 'sincronizar', 'bm', p_bm, 'conta', c.conta_id, 'desde', a_ini, 'ate', ontem, 'periodos', jsonb_build_array(jsonb_build_array(a_ini, qui))));
  end loop;
end $$;
revoke all on function public.relatorios_meta_rotina(text) from public, anon, authenticated;

select cron.schedule('relatorios-meta-alt-1',    '0 8 * * *',  $$select public.relatorios_meta_rotina('Alt Digital')$$);
select cron.schedule('relatorios-meta-effect-1', '5 8 * * *',  $$select public.relatorios_meta_rotina('Effect Digital Marketing')$$);
select cron.schedule('relatorios-meta-andre-1',  '10 8 * * *', $$select public.relatorios_meta_rotina('André Lopes - Portfólio')$$);
select cron.schedule('relatorios-meta-spike-1',  '15 8 * * *', $$select public.relatorios_meta_rotina('Spike & Co')$$);
select cron.schedule('relatorios-meta-alt-2',    '0 9 * * *',  $$select public.relatorios_meta_rotina('Alt Digital')$$);
select cron.schedule('relatorios-meta-effect-2', '5 9 * * *',  $$select public.relatorios_meta_rotina('Effect Digital Marketing')$$);
select cron.schedule('relatorios-meta-andre-2',  '10 9 * * *', $$select public.relatorios_meta_rotina('André Lopes - Portfólio')$$);
select cron.schedule('relatorios-meta-spike-2',  '15 9 * * *', $$select public.relatorios_meta_rotina('Spike & Co')$$);
