-- Tareas que salieron de una subtarea: guardan la tarea de la que vienen, para agruparlas con ella en el panel.
alter table public.tareas add column if not exists origen_id uuid references public.tareas(id) on delete set null;
update public.tareas t set origen_id = m.id
from public.tareas m
where t.padre_id is null and m.padre_id is null and t.id <> m.id and t.origen_id is null
  and t.titulo like '% · ' || m.titulo;
