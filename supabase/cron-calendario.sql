-- OLOVER Hub · Sincronizar Google Calendar cada 10 minutos.
-- Usa la misma contraseña interna (hub_cron_secret) que la revisión del correo.
select cron.schedule(
  'hub-calendario',
  '*/10 * * * *',
  $$
  select net.http_post(
    url     := 'https://lsznhteicrfdoulpadyh.supabase.co/functions/v1/calendario-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'hub_cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
