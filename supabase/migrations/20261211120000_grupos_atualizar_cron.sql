-- Cache de grupos do WhatsApp (relatorios_envio_grupos) se atualiza sozinho a cada 15 min.
-- Antes só atualizava no botão: grupo recém-conectado ficava fora e a mensagem não achava destino.
create or replace function public.relatorios_grupos_tick() returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-envio',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave),
    timeout_milliseconds := 10000, body := jsonb_build_object('acao', 'atualizar_grupos'));
end $$;
revoke all on function public.relatorios_grupos_tick() from public, anon, authenticated;
select cron.schedule('relatorios-grupos-atualizar', '*/15 * * * *', $$select public.relatorios_grupos_tick()$$);
