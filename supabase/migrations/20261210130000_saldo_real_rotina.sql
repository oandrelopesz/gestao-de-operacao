-- Saldo real: lê as contas de uma BM a cada 10 min (spec 2026-12-10). Mesmo padrão de relatorios_meta_rotina.
create or replace function public.saldo_real_rotina(p_bm text) returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/saldo-real',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
    timeout_milliseconds := 120000, body := jsonb_build_object('bm', p_bm));
end $$;
revoke all on function public.saldo_real_rotina(text) from public, anon, authenticated;

-- uma BM por minuto diferente, para não juntar as chamadas
select cron.schedule('saldo-real-alt',    '1-59/10 * * * *', $$select public.saldo_real_rotina('Alt Digital')$$);
select cron.schedule('saldo-real-effect', '3-59/10 * * * *', $$select public.saldo_real_rotina('Effect Digital Marketing')$$);
select cron.schedule('saldo-real-andre',  '5-59/10 * * * *', $$select public.saldo_real_rotina('André Lopes - Portfólio')$$);
select cron.schedule('saldo-real-spike',  '7-59/10 * * * *', $$select public.saldo_real_rotina('Spike & Co')$$);

