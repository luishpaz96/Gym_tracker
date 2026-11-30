-- Programa el envío de recordatorios cada 10 minutos (pg_cron + pg_net). Re-ejecutable: reemplaza la tarea anterior.
-- Ejecútalo UNA vez en Supabase → SQL Editor, después de desplegar la función send-reminders.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.unschedule(jobid) from cron.job where jobname = 'send-reminders';

select cron.schedule(
  'send-reminders',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://vvdntrpiulhlplzfzfpv.supabase.co/functions/v1/send-reminders',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);
