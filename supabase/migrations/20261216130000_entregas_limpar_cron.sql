-- Faxina das entregas vencidas, de hora em hora (a função atendimento apaga arquivos no R2 e a linha).
create or replace function public.entregas_limpar_tick() returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  if exists (select 1 from public.entregas where expira_em < now()) then
    perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/atendimento',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
      timeout_milliseconds := 10000, body := jsonb_build_object('acao', 'limpar_entregas'));
  end if;
end $$;
revoke all on function public.entregas_limpar_tick() from public, anon, authenticated;
select cron.schedule('entregas-limpar', '7 * * * *', $$select public.entregas_limpar_tick()$$);
