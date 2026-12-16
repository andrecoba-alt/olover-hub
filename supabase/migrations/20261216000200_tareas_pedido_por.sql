-- Quién pidió cada tarea (para mostrarlo en el cronograma y poder responderle con el link al terminar).
-- Si la solicitud la reenvió alguien de OLOVER, se toma el remitente original del correo reenviado.
alter table public.tareas
  add column if not exists pedido_por text,
  add column if not exists pedido_email text,
  add column if not exists pedido_asunto text;

create or replace function public.pedido_de_solicitud(p_id uuid, out nombre text, out email text, out asunto text)
language sql stable security definer set search_path = public as $$
  select
    case when s.remitente_email ilike '%@oloverstudio.com' and f is not null then trim(f[1]) else s.remitente_nombre end,
    case when s.remitente_email ilike '%@oloverstudio.com' and f is not null then lower(f[2]) else s.remitente_email end,
    regexp_replace(coalesce(s.asunto, ''), '^((fwd?|rv|re)\s*:\s*)+', '', 'i')
  from public.solicitudes s,
       lateral (select regexp_match(s.cuerpo, '(?:De|From):\s*\*?([^<\n*]+?)\*?\s*<([^>\s]+@[^>\s]+)>') as f) x
  where s.id = p_id;
$$;

create or replace function public.tarea_pedido_por() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.solicitud_id is not null and new.pedido_email is null then
    select * into r from public.pedido_de_solicitud(new.solicitud_id);
    new.pedido_por := r.nombre; new.pedido_email := r.email; new.pedido_asunto := r.asunto;
  elsif new.origen_id is not null and new.pedido_email is null then
    select pedido_por, pedido_email, pedido_asunto into new.pedido_por, new.pedido_email, new.pedido_asunto
    from public.tareas where id = new.origen_id;
  end if;
  return new;
end $$;

drop trigger if exists tareas_pedido_por on public.tareas;
create trigger tareas_pedido_por before insert or update of solicitud_id, origen_id on public.tareas
for each row execute function public.tarea_pedido_por();

-- Tareas que ya existían
update public.tareas t set pedido_por = r.nombre, pedido_email = r.email, pedido_asunto = r.asunto
from public.solicitudes s, lateral public.pedido_de_solicitud(s.id) r
where t.solicitud_id = s.id and t.pedido_email is null;
update public.tareas t set pedido_por = m.pedido_por, pedido_email = m.pedido_email, pedido_asunto = m.pedido_asunto
from public.tareas m where t.origen_id = m.id and t.pedido_email is null and m.pedido_email is not null;
