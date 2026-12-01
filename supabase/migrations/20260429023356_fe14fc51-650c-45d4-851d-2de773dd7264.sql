-- Cron para materializar recorrentes (00:01 BRT = 03:01 UTC)
SELECT cron.schedule(
  'materializar-recorrentes-diario',
  '1 3 * * *',
  $$ SELECT net.http_post(
    url:='https://bnpvzguapunsztsdvmrs.supabase.co/functions/v1/materializar-recorrentes',
    headers:='{"Content-Type": "application/json", "Authorization": "Bearer ' || 'REMOVIDO-CHAVE-DO-PROJETO-ANTIGO' || '"}'::jsonb
  ) $$
);

-- Cron para notificação matinal (08:00 BRT = 11:00 UTC)
SELECT cron.schedule(
  'notificacao-matinal-diaria',
  '0 11 * * *',
  $$ SELECT net.http_post(
    url:='https://bnpvzguapunsztsdvmrs.supabase.co/functions/v1/notificacao-matinal-tarefas',
    headers:='{"Content-Type": "application/json", "Authorization": "Bearer ' || 'REMOVIDO-CHAVE-DO-PROJETO-ANTIGO' || '"}'::jsonb
  ) $$
);
