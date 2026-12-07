-- OLOVER Hub · Correo de la solicitud a quien se le agenda la tarea
-- 1) Cuando una tarea que salió de un correo se le agenda a alguien, el Hub le envía ese correo
--    (en el mismo hilo del cliente, con los adjuntos). Al responderlo, le llega al cliente con copia a solicitudes@.
-- 2) Si la respuesta lleva el link del entregable, la tarea (o su subtarea) pasa a Revisión.
-- Se puede ejecutar más de una vez sin problema.

-- Correos del equipo (para saber a quién enviarle y reconocer sus respuestas)
update public.personas p set email = v.email
from (values
  ('Jota',  'jota@oloverstudio.com'),
  ('Juli',  'juli.fer@oloverstudio.com'),
  ('Vane',  'vanern@oloverstudio.com'),
  ('Jessi', 'jessat@oloverstudio.com'),
  ('Eliza', 'elizagv@oloverstudio.com'),
  ('Mauro', 'maurov@oloverstudio.com')
) as v(nombre, email)
where p.nombre = v.nombre and (p.email is null or p.email = '');

insert into public.equipo (email, nombre, rol, persona_id)
select p.email, p.nombre, 'equipo', p.id from public.personas p
where p.email is not null and p.email <> ''
on conflict (email) do update set persona_id = coalesce(public.equipo.persona_id, excluded.persona_id);

-- A quién ya se le envió el correo de cada tarea (ids de personas)
alter table public.tareas add column if not exists correo_enviado_a uuid[] not null default '{}';
alter table public.tareas add column if not exists entregada_por_correo_at timestamptz;

-- Las tareas que ya estaban agendadas antes de este cambio no disparan correos viejos.
update public.tareas t set correo_enviado_a = coalesce((
  select array_agg(distinct h.persona_id) from public.horarios h
  join public.tareas x on x.id = h.tarea_id
  where x.id = t.id or x.padre_id = t.id
), '{}')
where t.solicitud_id is not null and t.padre_id is null and t.correo_enviado_a = '{}';
