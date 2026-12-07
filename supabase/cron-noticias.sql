-- OLOVER Hub · Noticias del día, de lunes a viernes a las 6:40 a. m. (hora Colombia = 11:40 UTC).
-- Usa la misma contraseña interna (hub_cron_secret) que la revisión del correo.
select cron.schedule(
  'hub-noticias',
  '40 11 * * 1-5',
  $$
  select net.http_post(
    url     := 'https://lsznhteicrfdoulpadyh.supabase.co/functions/v1/noticias-diarias',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'hub_cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);

-- Traer las de hoy ya mismo (tarda 1 o 2 minutos en aparecer en el Inicio):
select net.http_post(
  url     := 'https://lsznhteicrfdoulpadyh.supabase.co/functions/v1/noticias-diarias',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'hub_cron_secret')
  ),
  body    := '{}'::jsonb,
  timeout_milliseconds := 150000
);
