-- OLOVER Hub · Cuando una solicitud queda como "Necesita cotización", se crea sola su cotización en borrador
-- (consecutivo, título de la solicitud, cliente y a quién va dirigida). Los ítems los llena administración.
-- Funciona aunque la envíe una líder (que no puede ver Cotizaciones). Se puede ejecutar más de una vez.

create or replace function public.crear_cotizacion_de_solicitud(p_solicitud uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s      public.solicitudes%rowtype;
  v_id   uuid;
  v_anio smallint := extract(year from (now() at time zone 'America/Bogota'))::smallint;
  v_num  integer;
begin
  select * into s from public.solicitudes where id = p_solicitud;
  if not found then return null; end if;
  select id into v_id from public.cotizaciones where solicitud_id = p_solicitud limit 1;
  if v_id is not null then return v_id; end if;

  for intento in 1..5 loop
    select greatest(coalesce(max(numero), 0), case when v_anio = 2026 then 70 else 0 end) + 1
      into v_num from public.cotizaciones where anio = v_anio;
    begin
      insert into public.cotizaciones (anio, numero, titulo, cliente_id, solicitud_id, atencion, creada_por)
      values (
        v_anio, v_num,
        coalesce(nullif(trim(s.titulo), ''), nullif(trim(s.asunto), ''), 'Cotización'),
        (select c.id from public.clientes c where lower(c.nombre) = lower(trim(coalesce(s.cliente, ''))) limit 1),
        s.id,
        coalesce(s.remitente_nombre, ''),
        coalesce(s.revisada_por, 'automatico')
      )
      returning id into v_id;
      return v_id;
    exception when unique_violation then
      -- otro consecutivo se tomó al mismo tiempo: intenta con el siguiente
    end;
  end loop;
  raise exception 'No se pudo asignar el consecutivo de la cotización';
end $$;
revoke all on function public.crear_cotizacion_de_solicitud(uuid) from anon, authenticated;

create or replace function public.solicitud_a_cotizacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'cotizacion' and (tg_op = 'INSERT' or old.estado is distinct from 'cotizacion') then
    perform public.crear_cotizacion_de_solicitud(new.id);
  end if;
  return new;
end $$;

drop trigger if exists solicitudes_cotizacion_auto on public.solicitudes;
create trigger solicitudes_cotizacion_auto after insert or update of estado on public.solicitudes
  for each row execute function public.solicitud_a_cotizacion();

-- Las que ya estaban esperando cotización y aún no tienen una
select public.crear_cotizacion_de_solicitud(s.id)
from public.solicitudes s
where s.estado = 'cotizacion' and not exists (select 1 from public.cotizaciones c where c.solicitud_id = s.id);
