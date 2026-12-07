-- OLOVER Hub · Revisar solicitudes@ cada 2 minutos.
-- Ejecutar UNA vez en Supabase › SQL Editor, después de desplegar la función.
-- Reemplaza TU-PROYECTO por el identificador de tu proyecto de Supabase
-- y EL-MISMO-CRON_SECRET por el valor que pusiste en los secretos de la función.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Guarda el secreto en Vault para no dejarlo escrito en el cron.
select vault.create_secret('EL-MISMO-CRON_SECRET', 'hub_cron_secret');

select cron.schedule(
  'hub-leer-solicitudes',
  '*/2 * * * *',
  $$
  select net.http_post(
    url     := 'https://TU-PROYECTO.supabase.co/functions/v1/gmail-solicitudes',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'hub_cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);

-- Para pausarlo:   select cron.unschedule('hub-leer-solicitudes');
-- Para ver si corre: select * from cron.job_run_details order by start_time desc limit 10;
