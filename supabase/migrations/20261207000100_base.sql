-- OLOVER Hub · Base de datos inicial (proyecto de Supabase NUEVO, separado de Crono)
-- Quién entra, equipos, personas, clientes, tareas con subtareas, horarios y solicitudes.

-- ============================================================
-- 1. Quién puede entrar
-- ============================================================
create table public.equipo (
  email       text primary key check (email = lower(email)),
  nombre      text not null,
  rol         text not null default 'equipo' check (rol in ('admin', 'equipo')),
  persona_id  uuid,                         -- su agenda en el cronograma, si tiene
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ¿El usuario con sesión está en el equipo? (se usa en todas las reglas de seguridad)
create or replace function public.es_equipo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.equipo
    where email = lower(coalesce(auth.jwt() ->> 'email', '')) and activo
  );
$$;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.equipo
    where email = lower(coalesce(auth.jwt() ->> 'email', '')) and activo and rol = 'admin'
  );
$$;

-- Lo que la app pregunta al entrar: ¿quién soy y qué rol tengo? (vacío si no tiene acceso)
create or replace function public.mi_perfil()
returns table (email text, nombre text, rol text, persona_id uuid)
language sql stable security definer set search_path = public as $$
  select e.email, e.nombre, e.rol, e.persona_id from public.equipo e
  where e.email = lower(coalesce(auth.jwt() ->> 'email', '')) and e.activo;
$$;

revoke all on function public.mi_perfil() from anon;
grant execute on function public.mi_perfil() to authenticated;

-- ============================================================
-- 2. Agendas, personas y clientes
-- ============================================================
create table public.agendas (
  id        text primary key,               -- animadores, disenadores, proveedores
  nombre    text not null,
  posicion  smallint not null default 0
);

create table public.personas (
  id          uuid primary key default gen_random_uuid(),
  agenda_id   text not null references public.agendas (id),
  nombre      text not null,
  color       text not null default '#C9D6F2',
  almuerzo    smallint not null default 13 check (almuerzo between 11 and 15),  -- hora de almuerzo predeterminada
  habilidades text[] not null default '{}',
  email       text,                          -- para que cada quien edite su almuerzo
  posicion    smallint not null default 0,
  activo      boolean not null default true
);

alter table public.equipo
  add constraint equipo_persona_fk foreign key (persona_id) references public.personas (id) on delete set null;

create table public.clientes (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null unique,
  color      text,                           -- si va vacío, la app asigna el pastel automático
  tiene_fee  boolean not null default false, -- con fee mensual: lo habitual no necesita cotización
  posicion   smallint not null default 0,
  activo     boolean not null default true
);

-- ============================================================
-- 3. Tareas, subtareas y horarios
-- ============================================================
create table public.tareas (
  id            uuid primary key default gen_random_uuid(),
  padre_id      uuid references public.tareas (id) on delete cascade,  -- subtarea de otra tarea
  agenda_id     text not null references public.agendas (id),
  cliente_id    uuid references public.clientes (id) on delete set null,
  titulo        text not null,
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'asignada', 'revision', 'terminada')),
  prioridad     text not null default 'P2' check (prioridad in ('P1', 'P2', 'P3')),
  instrucciones text not null default '',
  links         jsonb not null default '[]',
  entregable    text not null default '',
  recurrencia   jsonb,                       -- {dias:[0-4], hora, horas, personas:[uuid], desde:'AAAA-MM-DD'}
  entrega       date,
  solicitud_id  uuid,                        -- de qué correo salió, si salió de uno
  posicion      smallint not null default 0, -- orden de las subtareas
  creada_por    text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  eliminada_at  timestamptz                  -- papelera: se borra sola a los 30 días
);
create index tareas_padre_idx on public.tareas (padre_id);
create index tareas_agenda_idx on public.tareas (agenda_id, estado) where eliminada_at is null;

-- Cada bloque en la agenda de una persona (una tarea puede tener muchos: varios días, varias personas)
create table public.horarios (
  id          uuid primary key default gen_random_uuid(),
  tarea_id    uuid not null references public.tareas (id) on delete cascade,
  persona_id  uuid not null references public.personas (id) on delete cascade,
  fecha       date not null,
  hora        smallint not null check (hora between 8 and 17),
  horas       smallint not null check (horas between 1 and 10),
  created_at  timestamptz not null default now(),
  check (hora + horas <= 18)
);
create index horarios_fecha_idx on public.horarios (fecha, persona_id);
create index horarios_tarea_idx on public.horarios (tarea_id);

-- ============================================================
-- 4. Solicitudes que llegan por correo
-- ============================================================
create table public.solicitudes (
  id                 uuid primary key default gen_random_uuid(),
  gmail_id           text not null unique,
  thread_id          text not null,
  recibido_at        timestamptz not null,
  remitente_nombre   text,
  remitente_email    text,
  asunto             text,
  cuerpo             text,
  adjuntos           jsonb not null default '[]',
  mensajes_extra     jsonb not null default '[]',
  es_solicitud       boolean not null default true,
  cliente            text,
  titulo             text,
  equipo             text check (equipo in ('anim', 'dis', 'prov')),
  habilidad          text,
  piezas             jsonb not null default '[]',
  entrega            date,
  prioridad_sugerida text check (prioridad_sugerida in ('P1', 'P2', 'P3')),
  razon_prioridad    text,
  cotizacion         text check (cotizacion in ('fee', 'ajuste', 'nueva')),
  horas_estimadas    numeric,
  prioridad          text check (prioridad in ('P1', 'P2', 'P3')),
  asignar_a          text,
  estado             text not null default 'revisar' check (estado in ('revisar', 'cronograma', 'cotizacion', 'descartada')),
  tarea_id           uuid references public.tareas (id) on delete set null,
  revisada_por       text,
  revisada_at        timestamptz,
  actualizada        boolean not null default false,
  error_agente       text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index solicitudes_estado_idx on public.solicitudes (estado, recibido_at desc);
create index solicitudes_thread_idx on public.solicitudes (thread_id);

alter table public.tareas
  add constraint tareas_solicitud_fk foreign key (solicitud_id) references public.solicitudes (id) on delete set null;

-- updated_at automático
create or replace function public.tocar() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger tareas_tocar before update on public.tareas for each row execute function public.tocar();
create trigger solicitudes_tocar before update on public.solicitudes for each row execute function public.tocar();

-- ============================================================
-- 5. Seguridad: solo el equipo ve y cambia datos
--    (la función que lee el correo usa la service role key y no pasa por estas reglas)
-- ============================================================
alter table public.equipo      enable row level security;
alter table public.agendas     enable row level security;
alter table public.personas    enable row level security;
alter table public.clientes    enable row level security;
alter table public.tareas      enable row level security;
alter table public.horarios    enable row level security;
alter table public.solicitudes enable row level security;

-- Equipo: todos ven quién está; solo administración agrega o cambia.
create policy equipo_ver     on public.equipo for select to authenticated using (public.es_equipo());
create policy equipo_admin   on public.equipo for all    to authenticated using (public.es_admin()) with check (public.es_admin());

create policy agendas_ver    on public.agendas for select to authenticated using (public.es_equipo());
create policy agendas_admin  on public.agendas for all    to authenticated using (public.es_admin()) with check (public.es_admin());

create policy personas_ver   on public.personas for select to authenticated using (public.es_equipo());
create policy personas_admin on public.personas for all    to authenticated using (public.es_admin()) with check (public.es_admin());
-- Cada persona puede cambiar su propia fila (por ejemplo, su hora de almuerzo).
create policy personas_propia on public.personas for update to authenticated
  using (public.es_equipo() and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  with check (public.es_equipo() and lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

create policy clientes_todo  on public.clientes    for all to authenticated using (public.es_equipo()) with check (public.es_equipo());
create policy tareas_todo    on public.tareas      for all to authenticated using (public.es_equipo()) with check (public.es_equipo());
create policy horarios_todo  on public.horarios    for all to authenticated using (public.es_equipo()) with check (public.es_equipo());
create policy solicitudes_ver on public.solicitudes for select to authenticated using (public.es_equipo());
create policy solicitudes_act on public.solicitudes for update to authenticated using (public.es_equipo()) with check (public.es_equipo());

-- ============================================================
-- 6. Actualización en vivo
-- ============================================================
alter publication supabase_realtime add table public.tareas, public.horarios, public.solicitudes, public.personas, public.clientes;

-- ============================================================
-- 7. Papelera: borrar definitivo lo que lleva más de 30 días eliminado (todos los días a las 3 a.m.)
-- ============================================================
create extension if not exists pg_cron;
select cron.schedule('hub-vaciar-papelera', '0 8 * * *',
  $$ delete from public.tareas where eliminada_at < now() - interval '30 days' $$);
