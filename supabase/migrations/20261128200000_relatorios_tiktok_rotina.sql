-- Sincronização automática do TikTok (28/11/2026), igual à da Meta: 05:20 e 06:20 de Brasília (08:20 e 09:20 UTC).
-- Uma chamada relê as contas TikTok ativas e ligadas a cliente, dos últimos 21 dias até ontem (cobre a semana do relatório e a anterior).
create or replace function public.relatorios_tiktok_rotina() returns void language plpgsql security definer set search_path = public as $$
declare chave text := (select valor from public.segredos_internos where nome = 'cron_key');
begin
  perform net.http_post(url := 'https://uajusldnvzgakffofkhl.supabase.co/functions/v1/relatorios-tiktok',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', chave), timeout_milliseconds := 150000,
    body := jsonb_build_object('acao', 'sincronizar', 'dias', 21));
end $$;
revoke all on function public.relatorios_tiktok_rotina() from public, anon, authenticated;
select cron.schedule('relatorios-tiktok-1', '20 8 * * *', $$select public.relatorios_tiktok_rotina()$$);
select cron.schedule('relatorios-tiktok-2', '20 9 * * *', $$select public.relatorios_tiktok_rotina()$$);
