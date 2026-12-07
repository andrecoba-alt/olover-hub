-- OLOVER Hub · Activar el nuevo Inicio (tablas + noticias diarias). Pegar todo en SQL Editor y Run.

-- OLOVER Hub · Inicio para todo el equipo
-- Recordatorios personales, avisos del estudio, quién no está (ausencias y cumpleaños) y noticias del día.
-- Se puede ejecutar más de una vez sin problema.

-- Recordatorios: cada quien ve y edita solo los suyos.
create table if not exists public.recordatorios (
  id         uuid primary key default gen_random_uuid(),
  email      text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  texto      text not null check (length(texto) between 1 and 300),
  hecho_at   timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists recordatorios_email_idx on public.recordatorios (email, created_at);
alter table public.recordatorios enable row level security;
drop policy if exists recordatorios_propios on public.recordatorios;
create policy recordatorios_propios on public.recordatorios for all to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email', '')) and public.es_equipo())
  with check (email = lower(coalesce(auth.jwt() ->> 'email', '')) and public.es_equipo());

-- Avisos del estudio: todos los ven, administración los publica.
create table if not exists public.avisos (
  id         uuid primary key default gen_random_uuid(),
  texto      text not null check (length(texto) between 1 and 500),
  hasta      date,                       -- se oculta solo después de esta fecha
  creado_por text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at timestamptz not null default now()
);
alter table public.avisos enable row level security;
drop policy if exists avisos_ver on public.avisos;
drop policy if exists avisos_admin on public.avisos;
create policy avisos_ver   on public.avisos for select to authenticated using (public.es_equipo());
create policy avisos_admin on public.avisos for all    to authenticated using (public.es_admin()) with check (public.es_admin());

-- Quién no está: vacaciones, permisos o fuera de la oficina.
create table if not exists public.ausencias (
  id         uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas (id) on delete cascade,
  desde      date not null,
  hasta      date not null,
  motivo     text not null default 'Vacaciones' check (motivo in ('Vacaciones', 'Permiso', 'Fuera de la oficina')),
  created_at timestamptz not null default now(),
  check (hasta >= desde)
);
alter table public.ausencias enable row level security;
drop policy if exists ausencias_ver on public.ausencias;
drop policy if exists ausencias_admin on public.ausencias;
create policy ausencias_ver   on public.ausencias for select to authenticated using (public.es_equipo());
create policy ausencias_admin on public.ausencias for all    to authenticated using (public.es_admin()) with check (public.es_admin());

-- Cumpleaños (solo importan día y mes)
alter table public.personas add column if not exists cumpleanos date;

-- Noticias del día (las escribe la función noticias-diarias)
create table if not exists public.noticias (
  id         uuid primary key default gen_random_uuid(),
  fecha      date not null,
  posicion   smallint not null default 0,
  categoria  text not null default '',
  titulo     text not null,
  resumen    text not null default '',
  fuente     text not null default '',
  url        text not null,
  created_at timestamptz not null default now(),
  unique (fecha, posicion)
);
alter table public.noticias enable row level security;
drop policy if exists noticias_ver on public.noticias;
create policy noticias_ver on public.noticias for select to authenticated using (public.es_equipo());

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'avisos') then
    alter publication supabase_realtime add table public.avisos;
  end if;
end $$;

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
