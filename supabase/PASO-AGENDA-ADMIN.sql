-- OLOVER Hub · Agenda de Administración (André privada, contabilidad visible para administración). Pegar todo en SQL Editor y Run.

-- OLOVER Hub · Agenda de Administración (André y contabilidad)
-- · La agenda de Administración solo la ve administración.
-- · La agenda de André es privada: solo ella ve sus bloques, sus reuniones y sus tareas propias.
-- · André (y contabilidad) siguen viendo todas las demás agendas.
-- Se puede ejecutar más de una vez sin problema.

alter table public.agendas  add column if not exists solo_admin boolean not null default false;
alter table public.personas add column if not exists privada    boolean not null default false;
alter table public.tareas   add column if not exists privada_de text;   -- correo de la única persona que la puede ver

insert into public.agendas (id, nombre, posicion, solo_admin) values ('administracion', 'Administración', 3, true)
on conflict (id) do update set solo_admin = true;

insert into public.personas (agenda_id, nombre, color, almuerzo, email, posicion, privada)
select 'administracion', 'André', '#BADB1C', 13, 'andrecoba@oloverstudio.com', 0, true
where not exists (select 1 from public.personas where lower(email) = 'andrecoba@oloverstudio.com');
insert into public.personas (agenda_id, nombre, color, almuerzo, email, posicion, privada)
select 'administracion', 'Contabilidad', '#D9C8F5', 13, 'contabilidad@oloverstudio.com', 1, false
where not exists (select 1 from public.personas where lower(email) = 'contabilidad@oloverstudio.com');

update public.equipo e set persona_id = p.id
from public.personas p
where lower(p.email) = e.email and e.email in ('andrecoba@oloverstudio.com', 'contabilidad@oloverstudio.com');

-- ¿Puede el usuario con sesión ver a esta persona / esta tarea?
create or replace function public.persona_visible(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.personas p join public.agendas a on a.id = p.agenda_id
    where p.id = pid
      and (not p.privada or lower(p.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
      and (not a.solo_admin or public.es_admin())
  );
$$;

create or replace function public.tarea_visible(agenda text, privada text) returns boolean
language sql stable security definer set search_path = public as $$
  select (privada is null or privada = lower(coalesce(auth.jwt() ->> 'email', '')))
     and (public.es_admin() or not exists (select 1 from public.agendas a where a.id = agenda and a.solo_admin));
$$;
revoke all on function public.persona_visible(uuid) from anon;
revoke all on function public.tarea_visible(text, text) from anon;

-- Agendas
drop policy if exists agendas_ver on public.agendas;
create policy agendas_ver on public.agendas for select to authenticated
  using (public.es_equipo() and (not solo_admin or public.es_admin()));

-- Personas
drop policy if exists personas_ver on public.personas;
create policy personas_ver on public.personas for select to authenticated
  using (public.es_equipo() and public.persona_visible(id));

-- Tareas
drop policy if exists tareas_todo on public.tareas;
create policy tareas_todo on public.tareas for all to authenticated
  using (public.es_equipo() and public.tarea_visible(agenda_id, privada_de))
  with check (public.es_equipo() and public.tarea_visible(agenda_id, privada_de));

-- Bloques en la agenda
drop policy if exists horarios_todo on public.horarios;
create policy horarios_todo on public.horarios for all to authenticated
  using (public.es_equipo() and public.persona_visible(persona_id))
  with check (public.es_equipo() and public.persona_visible(persona_id));

-- Reuniones de Google Calendar (si ya existe la tabla)
do $$
begin
  if to_regclass('public.eventos_calendario') is not null then
    execute 'drop policy if exists eventos_ver on public.eventos_calendario';
    execute 'create policy eventos_ver on public.eventos_calendario for select to authenticated using (public.es_equipo() and public.persona_visible(persona_id))';
  end if;
  if to_regclass('public.ausencias') is not null then
    execute 'drop policy if exists ausencias_ver on public.ausencias';
    execute 'create policy ausencias_ver on public.ausencias for select to authenticated using (public.es_equipo() and public.persona_visible(persona_id))';
  end if;
end $$;
