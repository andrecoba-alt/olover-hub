-- OLOVER Hub · Google Calendar
-- Las reuniones de cada persona se copian aquí (solo lectura en el Hub).
-- Para Mauro (sincronizar_calendario = 'ambos') además se crean en su Google Calendar los bloques del Hub.

alter table public.personas
  add column if not exists sincronizar_calendario text not null default 'leer'
  check (sincronizar_calendario in ('no', 'leer', 'ambos'));

update public.personas set sincronizar_calendario = 'ambos' where nombre = 'Mauro';

alter table public.horarios add column if not exists gcal_event_id text;
alter table public.horarios add column if not exists gcal_sync_at timestamptz;

create table if not exists public.eventos_calendario (
  id          uuid primary key default gen_random_uuid(),
  persona_id  uuid not null references public.personas (id) on delete cascade,
  gcal_id     text not null,                    -- id del evento en Google (una fila por día si dura varios)
  fecha       date not null,
  hora        smallint not null check (hora between 8 and 17),
  horas       smallint not null check (horas between 1 and 10),
  titulo      text not null default 'Reunión',
  enlace      text,                              -- link de Meet o del evento
  actualizado timestamptz not null default now(),
  unique (persona_id, gcal_id, fecha)
);
create index if not exists eventos_fecha_idx on public.eventos_calendario (fecha, persona_id);

alter table public.eventos_calendario enable row level security;
drop policy if exists eventos_ver on public.eventos_calendario;
create policy eventos_ver on public.eventos_calendario for select to authenticated using (public.es_equipo());
-- Si ya existe la agenda privada de André, sus reuniones solo las ve ella.
do $$
begin
  if to_regprocedure('public.persona_visible(uuid)') is not null then
    drop policy if exists eventos_ver on public.eventos_calendario;
    create policy eventos_ver on public.eventos_calendario for select to authenticated using (public.es_equipo() and public.persona_visible(persona_id));
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'eventos_calendario') then
    alter publication supabase_realtime add table public.eventos_calendario;
  end if;
end $$;
