-- OLOVER Hub · Cotización interna en los fees mensuales
-- · Cuando llega una solicitud, OLOVER arma la cotización en créditos (ítems del tarifario o manuales) desde el Hub.
-- · El cliente la aprueba o pide cambios desde su enlace de gestión.
-- · Los créditos se descuentan al aprobar (no al entregar) y la solicitud entra al tráfico.
-- · Tarifario del cliente: solo servicios digitales de "Tarifas en créditos" (sin impresos, viáticos ni grabación por jornada).
-- Se puede ejecutar más de una vez.

alter table public.fee_solicitudes
  add column if not exists cotizacion      jsonb not null default '[]'::jsonb,
  add column if not exists cotizacion_nota text not null default '',
  add column if not exists cotizada_at     timestamptz,
  add column if not exists aprobada_at     timestamptz,
  add column if not exists aprobada_por    text not null default '';
alter table public.fee_solicitudes drop constraint if exists fee_solicitudes_estado_check;
alter table public.fee_solicitudes add constraint fee_solicitudes_estado_check
  check (estado in ('recibida', 'por_aprobar', 'en_cola', 'produccion', 'revision', 'ajustes', 'entregada', 'cancelada'));
alter table public.paquete_items add column if not exists categoria text;

create or replace function public.nombreMes_es(m date) returns text language sql immutable as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from m)::int] || ' ' || extract(year from m)::int
$$;

-- Tarifario del fee desde las tarifas en créditos: solo lo digital
create or replace function public.fee_tarifario_desde_tarifas(p_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare v_vc numeric; v_copy boolean; v_rodaje numeric; n integer;
begin
  select coalesce(nullif(valor_credito, 0), 100000), copy_incluido, rodaje_horas_mes into v_vc, v_copy, v_rodaje from paquetes where id = p_id;
  delete from paquete_items where paquete_id = p_id;
  insert into paquete_items (paquete_id, posicion, servicio_id, concepto, cantidad, creditos_unidad, horas_unidad, area, tipo, categoria, descripcion)
  select p_id, row_number() over (order by array_position(array['diseno','animacion','edicion','locucion'], categoria), posicion, nombre),
         s.id, s.nombre, 1, coalesce(s.creditos, greatest(0.1, round(s.valor / v_vc, 1))), coalesce(s.horas, 0), coalesce(s.area, 'diseno'),
         case categoria when 'animacion' then 'animacion' when 'edicion' then 'video' when 'diseno' then 'diseno' else 'otro' end,
         categoria, coalesce(s.descripcion, '')
    from servicios s
   where s.activo and s.en_paquetes and s.valor > 0
     and s.categoria in ('diseno', 'animacion', 'edicion', 'locucion')
     and s.nombre !~* '(impres|cartilla|portada editorial|afiche|gran formato|vallas? impres)';
  get diagnostics n = row_count;
  if coalesce(v_rodaje, 0) > 0 then
    insert into paquete_items (paquete_id, posicion, concepto, cantidad, creditos_unidad, horas_unidad, area, tipo, categoria, descripcion)
    values (p_id, 900, 'Hora de rodaje', 1, 0, 1, 'audiovisual', 'rodaje', 'rodaje', 'Sale de las horas de rodaje del plan');
  end if;
  if v_copy then
    insert into paquete_items (paquete_id, posicion, concepto, cantidad, creditos_unidad, horas_unidad, area, tipo, categoria, descripcion)
    values (p_id, 901, 'Copy y guiones', 1, 0, 0, 'externo', 'copy', 'copy', 'Incluido en el plan, sin créditos');
  end if;
  return n;
end $$;
revoke all on function public.fee_tarifario_desde_tarifas(uuid) from public, anon, authenticated;

create or replace function public._fee_datos(p_id uuid, p_rol text) returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare p record; r jsonb;
begin
  select pq.*, c.nombre as cliente_nombre into p from paquetes pq left join clientes c on c.id = pq.cliente_id where pq.id = p_id;
  if not found then return null; end if;
  select jsonb_build_object(
    'id', p.id, 'rol', p_rol, 'hoy', (now() at time zone 'America/Bogota')::date, 'mes_actual', fee_mes_actual(),
    'cliente', coalesce(p.cliente_nombre, ''), 'nombre', p.nombre, 'plan', p.plan_nombre, 'estado', p.estado, 'demo', p.demo,
    'inicio', p.inicio, 'meses', p.meses, 'creditos_mes', p.creditos_mes, 'valor_credito', p.valor_credito,
    'regalo_creditos', p.regalo_creditos, 'regalo_meses', p.regalo_meses, 'regalo_activo_mes', p.regalo_activo_mes,
    'rodaje_horas_mes', p.rodaje_horas_mes, 'rodaje_vence_meses', p.rodaje_vence_meses, 'copy_incluido', p.copy_incluido,
    'empresas', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'color', e.color) order by e.orden, e.nombre) from fee_empresas e where e.paquete_id = p.id), '[]'::jsonb),
    'personas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'empresa_id', x.empresa_id, 'nombre', x.nombre, 'area', x.area, 'cargo', x.cargo,
                  'correo', case when p_rol = 'consulta' then '' else x.correo end, 'activo', x.activo) order by x.nombre) from fee_personas x where x.paquete_id = p.id), '[]'::jsonb),
    'servicios', coalesce((select jsonb_agg(jsonb_build_object('concepto', i.concepto, 'creditos', i.creditos_unidad, 'tipo', coalesce(i.tipo, case i.area when 'animacion' then 'animacion' when 'audiovisual' then 'video' else 'diseno' end),
                  'descripcion', coalesce(i.descripcion, ''), 'categoria', coalesce(i.categoria, '')) order by i.posicion) from paquete_items i where i.paquete_id = p.id), '[]'::jsonb),
    'solicitudes', coalesce((select jsonb_agg(to_jsonb(s) - 'paquete_id' - 'tarea_id' order by s.numero) from fee_solicitudes s where s.paquete_id = p.id), '[]'::jsonb),
    'movimientos', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'solicitud_id', m.solicitud_id, 'quien', m.quien, 'lado', m.lado, 'accion', m.accion,
                  'detalle', m.detalle, 'creditos', m.creditos, 'created_at', m.created_at) order by m.created_at desc)
                  from (select * from fee_movimientos where paquete_id = p.id order by created_at desc limit 3000) m), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public._fee_datos(uuid, text) from public, anon, authenticated;

create or replace function public._fee_accion(p_id uuid, p_rol text, p_quien text, p_accion text, d jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  p record; s record; v_lado text := case when p_rol = 'admin' then 'olover' else 'cliente' end;
  v_mes date := fee_mes_actual(); v_num int; v_orden int; v_cr numeric; v_bolsa text; v_tipo text; v_area text;
  v_disp numeric; v_id uuid; v_txt text; i int; v_estado text; v_items jsonb; v_h numeric;
  nombres jsonb := '{"recibida":"Por cotizar","por_aprobar":"Por aprobar","en_cola":"En cola","produccion":"En producción","revision":"En revisión","ajustes":"En ajustes","entregada":"Entregada","cancelada":"Cancelada"}';
begin
  select * into p from paquetes where id = p_id for update;
  if not found then raise exception 'Fee no encontrado'; end if;
  p_quien := left(trim(coalesce(p_quien, '')), 80);

  if p_accion = 'nueva' then
    v_tipo := coalesce(nullif(d->>'tipo', ''), 'diseno');
    if trim(coalesce(d->>'titulo', '')) = '' then raise exception 'Escribe qué se necesita'; end if;
    if v_tipo = 'rodaje' then v_cr := 0; v_bolsa := 'rodaje';
    elsif v_tipo = 'copy' and p.copy_incluido then v_cr := 0; v_bolsa := 'copy';
    else
      if p_rol = 'admin' and (d->>'creditos') is not null then v_cr := round((d->>'creditos')::numeric, 1);
      else
        select round(i2.creditos_unidad * coalesce(nullif(d->>'cantidad', '')::numeric, 1), 1) into v_cr
          from paquete_items i2 where i2.paquete_id = p.id and i2.concepto = d->>'servicio' limit 1;
        v_cr := coalesce(v_cr, 0);
      end if;
      v_bolsa := case when p.regalo_activo_mes = v_mes then 'regalo' else 'mes' end;
    end if;
    if p_rol = 'admin' and nullif(d->>'bolsa', '') is not null then v_bolsa := d->>'bolsa'; end if;
    select coalesce(max(numero), 0) + 1 into v_num from fee_solicitudes where paquete_id = p.id;
    select coalesce(max(orden), 0) + 1 into v_orden from fee_solicitudes where paquete_id = p.id and estado not in ('entregada', 'cancelada');
    select area into v_area from fee_personas where id = nullif(d->>'persona_id', '')::uuid;
    insert into fee_solicitudes (paquete_id, numero, empresa_id, persona_id, area, titulo, detalle, servicio, tipo, cantidad, creditos, horas, bolsa, mes, estado, orden, fecha_deseada)
    values (p.id, v_num, nullif(d->>'empresa_id', '')::uuid, nullif(d->>'persona_id', '')::uuid, coalesce(nullif(d->>'area', ''), v_area, ''),
            left(trim(d->>'titulo'), 160), left(coalesce(d->>'detalle', ''), 4000), coalesce(d->>'servicio', ''), v_tipo,
            nullif(d->>'cantidad', '')::numeric, v_cr, coalesce(nullif(d->>'horas', '')::numeric, 0), v_bolsa,
            coalesce(nullif(d->>'mes', '')::date, v_mes), case when p_rol = 'admin' then coalesce(nullif(d->>'estado', ''), 'recibida') else 'recibida' end,
            0, nullif(d->>'fecha_deseada', '')::date)
    returning id into v_id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos)
    values (p.id, v_id, p_quien, v_lado, 'Solicitud creada',
            case v_bolsa when 'rodaje' then coalesce(d->>'horas', '0') || ' h de rodaje' when 'copy' then 'Copy incluido en el plan'
                         when 'regalo' then 'Se carga a los créditos de regalo' else 'Por cotizar: OLOVER envía los créditos para aprobar' end, nullif(v_cr, 0));

  elsif p_accion = 'priorizar' then
    i := 0;
    for v_id in select (jsonb_array_elements_text(d->'ids'))::uuid loop
      i := i + 1;
      update fee_solicitudes set orden = i where id = v_id and paquete_id = p.id and estado in ('en_cola', 'produccion', 'revision', 'ajustes');
    end loop;
    select string_agg('#' || numero, ' · ' order by orden) into v_txt
      from (select numero, orden from fee_solicitudes where paquete_id = p.id and estado in ('en_cola', 'produccion', 'revision', 'ajustes') order by orden limit 5) t;
    insert into fee_movimientos (paquete_id, quien, lado, accion, detalle) values (p.id, p_quien, v_lado, 'Prioridades actualizadas', 'Primero: ' || coalesce(v_txt, '—'));

  elsif p_accion = 'regalo' then
    select p.creditos_mes - coalesce(sum(creditos + creditos_extra), 0) into v_disp
      from fee_solicitudes where paquete_id = p.id and mes = v_mes and bolsa = 'mes' and estado not in ('cancelada', 'recibida', 'por_aprobar');
    if p_rol <> 'admin' and v_disp > p.creditos_mes * 0.1 then
      raise exception 'Todavía quedan % créditos del mes. Los de regalo se activan cuando se acaben.', round(v_disp, 1);
    end if;
    update paquetes set regalo_activo_mes = v_mes where id = p.id;
    insert into fee_movimientos (paquete_id, quien, lado, accion, detalle)
    values (p.id, p_quien, v_lado, 'Créditos de regalo activados', 'Las solicitudes nuevas de este mes se cargan a los créditos de regalo');

  elsif p_accion = 'comentar' then
    if trim(coalesce(d->>'texto', '')) = '' then raise exception 'Escribe la nota'; end if;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle)
    values (p.id, nullif(d->>'solicitud_id', '')::uuid, p_quien, v_lado, 'Nota', left(trim(d->>'texto'), 2000));

  elsif p_accion = 'cancelar' then
    select * into s from fee_solicitudes where id = (d->>'solicitud_id')::uuid and paquete_id = p.id;
    if not found then raise exception 'Solicitud no encontrada'; end if;
    if p_rol <> 'admin' and s.estado not in ('recibida', 'por_aprobar') then raise exception 'Esta solicitud ya está en producción: escríbenos para cancelarla'; end if;
    update fee_solicitudes set estado = 'cancelada' where id = s.id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle)
    values (p.id, s.id, p_quien, v_lado, 'Solicitud cancelada', coalesce(d->>'motivo', ''));

  elsif p_accion = 'editar' and p_rol = 'admin' then
    select * into s from fee_solicitudes where id = (d->>'solicitud_id')::uuid and paquete_id = p.id;
    if not found then raise exception 'Solicitud no encontrada'; end if;
    v_estado := coalesce(nullif(d->>'estado', ''), s.estado);
    update fee_solicitudes set
      estado = v_estado,
      entregada_at = case when v_estado = 'entregada' and s.estado <> 'entregada' then now() when v_estado <> 'entregada' then null else s.entregada_at end,
      titulo = coalesce(nullif(d->>'titulo', ''), s.titulo),
      detalle = coalesce(d->>'detalle', s.detalle),
      servicio = coalesce(d->>'servicio', s.servicio),
      tipo = coalesce(nullif(d->>'tipo', ''), s.tipo),
      cantidad = case when d ? 'cantidad' then nullif(d->>'cantidad', '')::numeric else s.cantidad end,
      creditos = coalesce(round(nullif(d->>'creditos', '')::numeric, 1), s.creditos),
      horas = coalesce(nullif(d->>'horas', '')::numeric, s.horas),
      bolsa = coalesce(nullif(d->>'bolsa', ''), s.bolsa),
      mes = coalesce(nullif(d->>'mes', '')::date, s.mes),
      empresa_id = case when d ? 'empresa_id' then nullif(d->>'empresa_id', '')::uuid else s.empresa_id end,
      persona_id = case when d ? 'persona_id' then nullif(d->>'persona_id', '')::uuid else s.persona_id end,
      area = coalesce(d->>'area', s.area),
      fecha_deseada = case when d ? 'fecha_deseada' then nullif(d->>'fecha_deseada', '')::date else s.fecha_deseada end,
      entregable_url = coalesce(d->>'entregable_url', s.entregable_url),
      entregable_previa = coalesce(d->>'entregable_previa', s.entregable_previa),
      responsable_olover = coalesce(d->>'responsable_olover', s.responsable_olover)
    where id = s.id;
    if v_estado in ('en_cola', 'produccion', 'revision', 'ajustes') and s.estado in ('recibida', 'por_aprobar') then
      update fee_solicitudes set orden = (select coalesce(max(orden), 0) + 1 from fee_solicitudes where paquete_id = p.id and estado in ('en_cola', 'produccion', 'revision', 'ajustes') and id <> s.id),
        aprobada_at = coalesce(aprobada_at, now()), aprobada_por = case when aprobada_por = '' then p_quien else aprobada_por end where id = s.id;
    end if;
    if v_estado <> s.estado then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle)
      values (p.id, s.id, p_quien, v_lado, 'Estado: ' || (nombres->>v_estado), (nombres->>s.estado) || ' → ' || (nombres->>v_estado));
    end if;
    if nullif(d->>'creditos', '') is not null and round((d->>'creditos')::numeric, 1) <> s.creditos then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos)
      values (p.id, s.id, p_quien, v_lado, 'Créditos ajustados', s.creditos || ' → ' || round((d->>'creditos')::numeric, 1) || coalesce(' · ' || nullif(d->>'motivo', ''), ''), round((d->>'creditos')::numeric, 1) - s.creditos);
    end if;
    if coalesce(d->>'bolsa', s.bolsa) <> s.bolsa then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle)
      values (p.id, s.id, p_quien, v_lado, 'Cambio de bolsa', s.bolsa || ' → ' || (d->>'bolsa'));
    end if;
    if coalesce(d->>'entregable_url', '') <> '' and d->>'entregable_url' <> s.entregable_url then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle)
      values (p.id, s.id, p_quien, v_lado, 'Link de entrega', d->>'entregable_url');
    end if;

  elsif p_accion = 'reproceso' and p_rol = 'admin' then
    select * into s from fee_solicitudes where id = (d->>'solicitud_id')::uuid and paquete_id = p.id;
    if not found then raise exception 'Solicitud no encontrada'; end if;
    v_cr := round(coalesce(nullif(d->>'creditos', '')::numeric, 0), 1);
    if v_cr <= 0 or trim(coalesce(d->>'motivo', '')) = '' then raise exception 'Escribe los créditos extra y el motivo del reproceso'; end if;
    update fee_solicitudes set creditos_extra = creditos_extra + v_cr, estado = case when estado = 'entregada' then 'ajustes' else estado end, entregada_at = case when estado = 'entregada' then null else entregada_at end where id = s.id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos)
    values (p.id, s.id, p_quien, v_lado, 'Reproceso', left(trim(d->>'motivo'), 1000), v_cr);


  elsif p_accion = 'cotizar' and p_rol = 'admin' then
    select * into s from fee_solicitudes where id = (d->>'solicitud_id')::uuid and paquete_id = p.id;
    if not found then raise exception 'Solicitud no encontrada'; end if;
    if s.estado not in ('recibida', 'por_aprobar') then raise exception 'Esta solicitud ya fue aprobada'; end if;
    select coalesce(jsonb_agg(jsonb_build_object(
             'concepto', left(trim(x->>'concepto'), 120),
             'cantidad', greatest(coalesce(nullif(x->>'cantidad', '')::numeric, 1), 0),
             'creditos', round(greatest(coalesce(nullif(x->>'creditos', '')::numeric, 0), 0), 2),
             'categoria', coalesce(x->>'categoria', ''), 'manual', coalesce((x->>'manual')::boolean, false))), '[]'::jsonb)
      into v_items
      from jsonb_array_elements(coalesce(d->'items', '[]'::jsonb)) x where trim(coalesce(x->>'concepto', '')) <> '';
    select round(coalesce(sum((x->>'cantidad')::numeric * (x->>'creditos')::numeric), 0), 1) into v_cr from jsonb_array_elements(v_items) x;
    v_h := round(coalesce(nullif(d->>'horas', '')::numeric, 0), 1);
    if v_cr <= 0 and v_h <= 0 and s.bolsa <> 'copy' then raise exception 'Agrega al menos un ítem con créditos u horas de rodaje'; end if;
    update fee_solicitudes set cotizacion = v_items, cotizacion_nota = left(coalesce(d->>'nota', ''), 2000), creditos = v_cr, horas = v_h,
      bolsa = case when s.bolsa in ('mes', 'regalo') and v_cr = 0 and v_h > 0 then 'rodaje' when s.bolsa = 'rodaje' and v_cr > 0 then 'mes' else s.bolsa end,
      estado = 'por_aprobar', cotizada_at = now() where id = s.id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos)
    values (p.id, s.id, p_quien, v_lado, case when s.estado = 'por_aprobar' then 'Cotización actualizada' else 'Cotización enviada' end,
            jsonb_array_length(v_items) || ' ítems' || case when v_h > 0 then ' · ' || v_h || ' h de rodaje' else '' end || ' · espera aprobación', nullif(v_cr, 0));

  elsif p_accion = 'aprobar' then
    select * into s from fee_solicitudes where id = (d->>'solicitud_id')::uuid and paquete_id = p.id;
    if not found then raise exception 'Solicitud no encontrada'; end if;
    if s.estado <> 'por_aprobar' then raise exception 'Esta solicitud no tiene una cotización por aprobar'; end if;
    update fee_solicitudes set estado = 'en_cola', mes = v_mes, aprobada_at = now(), aprobada_por = p_quien,
      bolsa = case when bolsa = 'mes' and p.regalo_activo_mes = v_mes then 'regalo' else bolsa end,
      orden = (select coalesce(max(orden), 0) + 1 from fee_solicitudes where paquete_id = p.id and estado in ('en_cola', 'produccion', 'revision', 'ajustes'))
    where id = s.id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos)
    values (p.id, s.id, p_quien, v_lado, 'Cotización aprobada',
            case when s.horas > 0 then s.horas || ' h de rodaje · ' else '' end || 'Entra al tráfico y se descuenta de ' || nombreMes_es(v_mes), nullif(s.creditos, 0));

  elsif p_accion = 'rechazar' then
    select * into s from fee_solicitudes where id = (d->>'solicitud_id')::uuid and paquete_id = p.id;
    if not found then raise exception 'Solicitud no encontrada'; end if;
    if s.estado <> 'por_aprobar' then raise exception 'Esta solicitud no tiene una cotización por aprobar'; end if;
    if trim(coalesce(d->>'motivo', '')) = '' then raise exception 'Cuéntanos qué cambiar en la cotización'; end if;
    update fee_solicitudes set estado = 'recibida' where id = s.id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle)
    values (p.id, s.id, p_quien, v_lado, 'Pidió cambios a la cotización', left(trim(d->>'motivo'), 1000));

  elsif p_accion = 'tarifario' and p_rol = 'admin' then
    perform fee_tarifario_desde_tarifas(p.id);
    insert into fee_movimientos (paquete_id, quien, lado, accion, detalle) values (p.id, p_quien, v_lado, 'Tarifario actualizado', 'Desde las tarifas en créditos del Hub');

  elsif p_accion = 'empresa' and p_rol = 'admin' then
    if nullif(d->>'id', '') is null then
      insert into fee_empresas (paquete_id, nombre, color, orden) values (p.id, left(trim(d->>'nombre'), 80), coalesce(nullif(d->>'color', ''), '#007cdc'),
        (select coalesce(max(orden), 0) + 1 from fee_empresas where paquete_id = p.id));
    else
      update fee_empresas set nombre = coalesce(nullif(trim(d->>'nombre'), ''), nombre), color = coalesce(nullif(d->>'color', ''), color) where id = (d->>'id')::uuid and paquete_id = p.id;
    end if;

  elsif p_accion = 'empresa_borrar' and p_rol = 'admin' then
    delete from fee_empresas where id = (d->>'id')::uuid and paquete_id = p.id;

  elsif p_accion = 'persona' and p_rol = 'admin' then
    if nullif(d->>'id', '') is null then
      insert into fee_personas (paquete_id, empresa_id, nombre, area, cargo, correo)
      values (p.id, nullif(d->>'empresa_id', '')::uuid, left(trim(d->>'nombre'), 80), left(coalesce(d->>'area', ''), 80), left(coalesce(d->>'cargo', ''), 80), lower(left(coalesce(d->>'correo', ''), 120)));
    else
      update fee_personas set empresa_id = case when d ? 'empresa_id' then nullif(d->>'empresa_id', '')::uuid else empresa_id end,
        nombre = coalesce(nullif(trim(d->>'nombre'), ''), nombre), area = coalesce(d->>'area', area), cargo = coalesce(d->>'cargo', cargo),
        correo = lower(coalesce(d->>'correo', correo)), activo = coalesce((d->>'activo')::boolean, activo)
      where id = (d->>'id')::uuid and paquete_id = p.id;
    end if;

  else
    raise exception 'Acción no permitida';
  end if;
end $$;
revoke all on function public._fee_accion(uuid, text, text, text, jsonb) from public, anon, authenticated;

create or replace function public.fee_accion(p_token text, p_quien text, p_accion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(length(p_token), 0) < 24 then raise exception 'Enlace no válido'; end if;
  select id into v_id from paquetes where enlace_activo and token_gestion = p_token and creditos_mes is not null limit 1;
  if v_id is null then raise exception 'Este enlace no permite hacer cambios'; end if;
  if length(trim(coalesce(p_quien, ''))) < 2 then raise exception 'Escribe tu nombre para dejar registro'; end if;
  if p_accion not in ('nueva', 'priorizar', 'regalo', 'comentar', 'cancelar', 'aprobar', 'rechazar') then raise exception 'Acción no permitida'; end if;
  perform _fee_accion(v_id, 'gestion', p_quien, p_accion, coalesce(p_datos, '{}'::jsonb));
  return _fee_datos(v_id, 'gestion');
end $$;
revoke all on function public.fee_accion(text, text, text, jsonb) from public;
grant execute on function public.fee_accion(text, text, text, jsonb) to anon, authenticated;

-- Demo de SURA: tarifario digital y ejemplos de cotización
do $$
declare v_p uuid; v_id uuid; v_per uuid; v_emp uuid; v_num int;
begin
  select id into v_p from paquetes where demo and plan_nombre = 'Crecimiento' limit 1;
  if v_p is null then return; end if;
  perform fee_tarifario_desde_tarifas(v_p);
  -- Las que ya estaban "por confirmar" pasan a por cotizar y una queda cotizada esperando aprobación
  update fee_solicitudes set orden = 0 where paquete_id = v_p and estado = 'recibida';
  update fee_solicitudes set estado = 'por_aprobar', cotizada_at = now() - interval '3 hours',
         cotizacion = '[{"concepto":"Adaptación formato animado","cantidad":6,"creditos":2.7,"categoria":"animacion","manual":false}]', creditos = 16.2,
         cotizacion_nota = 'Seis adaptaciones de la animación de Navidad: 9:16, 1:1 y 16:9 en dos duraciones.'
   where paquete_id = v_p and titulo = 'Adaptaciones animadas campaña Navidad' and estado = 'recibida';
  if not exists (select 1 from fee_solicitudes where paquete_id = v_p and titulo = 'Video institucional con locución IA') then
    select id, empresa_id into v_per, v_emp from fee_personas where paquete_id = v_p and nombre = 'Natalia Vélez';
    select coalesce(max(numero), 0) + 1 into v_num from fee_solicitudes where paquete_id = v_p;
    insert into fee_solicitudes (paquete_id, numero, empresa_id, persona_id, area, titulo, detalle, servicio, tipo, creditos, bolsa, mes, estado, orden, fecha_deseada,
                                 cotizacion, cotizacion_nota, cotizada_at, created_at)
    values (v_p, v_num, v_emp, v_per, 'Experiencia del cliente', 'Video institucional con locución IA', 'Video de 1 minuto para las pantallas de sedes, con locución con IA y dos versiones.',
            'Edición de video básica', 'video', 10, 'mes', fee_mes_actual(), 'por_aprobar', 0, current_date + 12,
            '[{"concepto":"Edición de video básica","cantidad":1,"creditos":5,"categoria":"edicion","manual":false},{"concepto":"Locución I.A (1 minuto)","cantidad":1,"creditos":1.8,"categoria":"locucion","manual":false},{"concepto":"Adaptación video grabado","cantidad":2,"creditos":1.6,"categoria":"edicion","manual":false}]',
            'Incluye una ronda de ajustes en la locución.', now() - interval '1 hour', now() - interval '20 hours')
    returning id into v_id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, created_at) values
      (v_p, v_id, 'Natalia Vélez', 'cliente', 'Solicitud creada', 'Por cotizar: OLOVER envía los créditos para aprobar', now() - interval '20 hours'),
      (v_p, v_id, 'OLOVER · Andrea', 'olover', 'Cotización enviada', '3 ítems · espera aprobación', now() - interval '1 hour');
    update fee_movimientos set creditos = 10 where solicitud_id = v_id and accion = 'Cotización enviada';
  end if;
end $$;
