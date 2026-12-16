-- Las tareas que salen de una subtarea conservan la solicitud de su tarea de origen, para que al asignarlas
-- el Hub le envíe al encargado el correo de la solicitud (con los adjuntos). Heredan a quién ya se le envió,
-- para no repetirle el correo a quien ya lo recibió por la tarea de origen.
create or replace function public.tarea_pedido_por() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; m record;
begin
  if new.origen_id is not null then
    select solicitud_id, correo_enviado_a, pedido_por, pedido_email, pedido_asunto into m from public.tareas where id = new.origen_id;
    if new.solicitud_id is null and m.solicitud_id is not null then new.solicitud_id := m.solicitud_id; end if;
    if new.solicitud_id is not null and coalesce(array_length(new.correo_enviado_a, 1), 0) = 0 then
      new.correo_enviado_a := coalesce(m.correo_enviado_a, '{}');
    end if;
  end if;
  if new.solicitud_id is not null and new.pedido_email is null then
    select * into r from public.pedido_de_solicitud(new.solicitud_id);
    new.pedido_por := r.nombre; new.pedido_email := r.email; new.pedido_asunto := r.asunto;
  elsif new.origen_id is not null and new.pedido_email is null then
    new.pedido_por := m.pedido_por; new.pedido_email := m.pedido_email; new.pedido_asunto := m.pedido_asunto;
  end if;
  return new;
end $$;

-- Tareas ya separadas
update public.tareas t set solicitud_id = m.solicitud_id
from public.tareas m where t.origen_id = m.id and t.solicitud_id is null and m.solicitud_id is not null;
