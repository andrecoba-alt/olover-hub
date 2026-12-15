-- OLOVER Hub · Fees mensuales (planes por créditos al mes, como la propuesta 2027)
-- · Compañías y personas que piden (cada solicitud es de una compañía y tiene un responsable).
-- · Solicitudes con prioridad (un solo tráfico que el cliente ordena), estados y trazabilidad completa.
-- · Créditos del mes (no acumulables), créditos de regalo que el cliente activa cuando se acaban,
--   horas de rodaje al mes que vencen a los 3 meses y copy incluido sin créditos.
-- · Portal del cliente por enlace: "consulta" (todos ven) y "gestión" (quien coordina: pide, prioriza, activa el regalo).
-- · Aprobación de propuestas desde la página pública.
-- Se puede ejecutar más de una vez.

-- ---------------------------------------------------------------- Plan mensual
alter table public.paquetes
  add column if not exists creditos_mes       numeric(10,1),
  add column if not exists plan_nombre        text not null default '',
  add column if not exists regalo_creditos    numeric(10,1) not null default 0,
  add column if not exists regalo_meses       smallint not null default 12,
  add column if not exists regalo_activo_mes  date,
  add column if not exists rodaje_horas_mes   numeric(6,1) not null default 0,
  add column if not exists rodaje_vence_meses smallint not null default 3,
  add column if not exists copy_incluido      boolean not null default false,
  add column if not exists token_gestion      text unique,
  add column if not exists demo               boolean not null default false;

alter table public.paquete_items add column if not exists tipo text;
alter table public.paquete_items add column if not exists descripcion text;
alter table public.credito_ajustes add column if not exists capacidad_creditos_mes numeric(10,0) not null default 880;

create table if not exists public.fee_empresas (
  id         uuid primary key default gen_random_uuid(),
  paquete_id uuid not null references public.paquetes (id) on delete cascade,
  nombre     text not null,
  color      text not null default '#007cdc',
  orden      smallint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists fee_empresas_idx on public.fee_empresas (paquete_id, orden);

create table if not exists public.fee_personas (
  id         uuid primary key default gen_random_uuid(),
  paquete_id uuid not null references public.paquetes (id) on delete cascade,
  empresa_id uuid references public.fee_empresas (id) on delete set null,
  nombre     text not null,
  area       text not null default '',
  cargo      text not null default '',
  correo     text not null default '',
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists fee_personas_idx on public.fee_personas (paquete_id);

create table if not exists public.fee_solicitudes (
  id                 uuid primary key default gen_random_uuid(),
  paquete_id         uuid not null references public.paquetes (id) on delete cascade,
  numero             integer not null,
  empresa_id         uuid references public.fee_empresas (id) on delete set null,
  persona_id         uuid references public.fee_personas (id) on delete set null,
  area               text not null default '',
  titulo             text not null,
  detalle            text not null default '',
  servicio           text not null default '',
  tipo               text not null default 'diseno' check (tipo in ('diseno', 'animacion', 'video', 'rodaje', 'copy', 'otro')),
  cantidad           numeric(10,2),
  creditos           numeric(10,1) not null default 0,
  creditos_extra     numeric(10,1) not null default 0,   -- reprocesos
  horas              numeric(6,1) not null default 0,    -- rodaje
  bolsa              text not null default 'mes' check (bolsa in ('mes', 'regalo', 'rodaje', 'copy')),
  mes                date not null,                      -- primer día del mes al que se carga
  estado             text not null default 'recibida' check (estado in ('recibida', 'en_cola', 'produccion', 'revision', 'ajustes', 'entregada', 'cancelada')),
  orden              integer not null default 0,         -- prioridad en el tráfico (1 = primero)
  fecha_deseada      date,
  entregada_at       timestamptz,
  entregable_url     text not null default '',
  entregable_previa  text not null default '',
  responsable_olover text not null default '',
  tarea_id           uuid references public.tareas (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (paquete_id, numero)
);
create index if not exists fee_solicitudes_idx on public.fee_solicitudes (paquete_id, mes);
drop trigger if exists fee_solicitudes_tocar on public.fee_solicitudes;
create trigger fee_solicitudes_tocar before update on public.fee_solicitudes for each row execute function public.tocar();

create table if not exists public.fee_movimientos (
  id           uuid primary key default gen_random_uuid(),
  paquete_id   uuid not null references public.paquetes (id) on delete cascade,
  solicitud_id uuid references public.fee_solicitudes (id) on delete cascade,
  quien        text not null default '',
  lado         text not null default 'olover' check (lado in ('olover', 'cliente')),
  accion       text not null,
  detalle      text not null default '',
  creditos     numeric(10,1),
  created_at   timestamptz not null default now()
);
create index if not exists fee_movimientos_idx on public.fee_movimientos (paquete_id, created_at desc);

create table if not exists public.propuesta_aprobaciones (
  id         uuid primary key default gen_random_uuid(),
  propuesta  text not null,
  plan       text not null default '',
  nombre     text not null,
  cargo      text not null default '',
  correo     text not null default '',
  comentario text not null default '',
  created_at timestamptz not null default now()
);

alter table public.fee_empresas           enable row level security;
alter table public.fee_personas           enable row level security;
alter table public.fee_solicitudes        enable row level security;
alter table public.fee_movimientos        enable row level security;
alter table public.propuesta_aprobaciones enable row level security;
drop policy if exists fee_empresas_admin on public.fee_empresas;
drop policy if exists fee_personas_admin on public.fee_personas;
drop policy if exists fee_solicitudes_admin on public.fee_solicitudes;
drop policy if exists fee_movimientos_admin on public.fee_movimientos;
drop policy if exists propuesta_aprobaciones_admin on public.propuesta_aprobaciones;
create policy fee_empresas_admin    on public.fee_empresas    for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy fee_personas_admin    on public.fee_personas    for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy fee_solicitudes_admin on public.fee_solicitudes for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy fee_movimientos_admin on public.fee_movimientos for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy propuesta_aprobaciones_admin on public.propuesta_aprobaciones for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- ---------------------------------------------------------------- Datos del portal (lo mismo para OLOVER y para el cliente)
create or replace function public.fee_mes_actual() returns date
language sql stable as $$ select date_trunc('month', (now() at time zone 'America/Bogota'))::date $$;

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
                  'descripcion', coalesce(i.descripcion, '')) order by i.posicion) from paquete_items i where i.paquete_id = p.id), '[]'::jsonb),
    'solicitudes', coalesce((select jsonb_agg(to_jsonb(s) - 'paquete_id' - 'tarea_id' order by s.numero) from fee_solicitudes s where s.paquete_id = p.id), '[]'::jsonb),
    'movimientos', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'solicitud_id', m.solicitud_id, 'quien', m.quien, 'lado', m.lado, 'accion', m.accion,
                  'detalle', m.detalle, 'creditos', m.creditos, 'created_at', m.created_at) order by m.created_at desc)
                  from (select * from fee_movimientos where paquete_id = p.id order by created_at desc limit 3000) m), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public._fee_datos(uuid, text) from public, anon, authenticated;

-- Cliente: el enlace de consulta (token) o el de gestión (token_gestion)
create or replace function public.fee_portal(p_token text) returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare v_id uuid; v_rol text;
begin
  if coalesce(length(p_token), 0) < 24 then return null; end if;
  select id, case when token_gestion = p_token then 'gestion' else 'consulta' end into v_id, v_rol
    from paquetes where enlace_activo and (token = p_token or token_gestion = p_token) and creditos_mes is not null limit 1;
  if v_id is null then return null; end if;
  return _fee_datos(v_id, v_rol);
end $$;
revoke all on function public.fee_portal(text) from public;
grant execute on function public.fee_portal(text) to anon, authenticated;

-- OLOVER: lo mismo, con sesión de administración
create or replace function public.fee_portal_admin(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public stable as $$
begin
  if not es_admin() then raise exception 'Solo administración'; end if;
  return _fee_datos(p_id, 'admin');
end $$;
revoke all on function public.fee_portal_admin(uuid) from public;
grant execute on function public.fee_portal_admin(uuid) to authenticated;

-- ---------------------------------------------------------------- Acciones (todas quedan en la trazabilidad)
create or replace function public._fee_accion(p_id uuid, p_rol text, p_quien text, p_accion text, d jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  p record; s record; v_lado text := case when p_rol = 'admin' then 'olover' else 'cliente' end;
  v_mes date := fee_mes_actual(); v_num int; v_orden int; v_cr numeric; v_bolsa text; v_tipo text; v_area text;
  v_disp numeric; v_id uuid; v_txt text; i int; v_estado text;
  nombres jsonb := '{"recibida":"Recibida","en_cola":"En cola","produccion":"En producción","revision":"En revisión","ajustes":"En ajustes","entregada":"Entregada","cancelada":"Cancelada"}';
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
            coalesce(nullif(d->>'mes', '')::date, v_mes), case when p_rol = 'admin' then coalesce(nullif(d->>'estado', ''), 'en_cola') else 'recibida' end,
            v_orden, nullif(d->>'fecha_deseada', '')::date)
    returning id into v_id;
    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos)
    values (p.id, v_id, p_quien, v_lado, 'Solicitud creada',
            case v_bolsa when 'rodaje' then coalesce(d->>'horas', '0') || ' h de rodaje' when 'copy' then 'Copy incluido en el plan'
                         when 'regalo' then 'Se carga a los créditos de regalo' else 'Créditos estimados del mes' end, nullif(v_cr, 0));

  elsif p_accion = 'priorizar' then
    i := 0;
    for v_id in select (jsonb_array_elements_text(d->'ids'))::uuid loop
      i := i + 1;
      update fee_solicitudes set orden = i where id = v_id and paquete_id = p.id and estado not in ('entregada', 'cancelada');
    end loop;
    select string_agg('#' || numero, ' · ' order by orden) into v_txt
      from (select numero, orden from fee_solicitudes where paquete_id = p.id and estado not in ('entregada', 'cancelada') order by orden limit 5) t;
    insert into fee_movimientos (paquete_id, quien, lado, accion, detalle) values (p.id, p_quien, v_lado, 'Prioridades actualizadas', 'Primero: ' || coalesce(v_txt, '—'));

  elsif p_accion = 'regalo' then
    select p.creditos_mes - coalesce(sum(creditos + creditos_extra), 0) into v_disp
      from fee_solicitudes where paquete_id = p.id and mes = v_mes and bolsa = 'mes' and estado <> 'cancelada';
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
    if p_rol <> 'admin' and s.estado <> 'recibida' then raise exception 'Esta solicitud ya está en producción: escríbenos para cancelarla'; end if;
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

-- Cliente con enlace de gestión
create or replace function public.fee_accion(p_token text, p_quien text, p_accion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(length(p_token), 0) < 24 then raise exception 'Enlace no válido'; end if;
  select id into v_id from paquetes where enlace_activo and token_gestion = p_token and creditos_mes is not null limit 1;
  if v_id is null then raise exception 'Este enlace no permite hacer cambios'; end if;
  if length(trim(coalesce(p_quien, ''))) < 2 then raise exception 'Escribe tu nombre para dejar registro'; end if;
  if p_accion not in ('nueva', 'priorizar', 'regalo', 'comentar', 'cancelar') then raise exception 'Acción no permitida'; end if;
  perform _fee_accion(v_id, 'gestion', p_quien, p_accion, coalesce(p_datos, '{}'::jsonb));
  return _fee_datos(v_id, 'gestion');
end $$;
revoke all on function public.fee_accion(text, text, text, jsonb) from public;
grant execute on function public.fee_accion(text, text, text, jsonb) to anon, authenticated;

-- OLOVER
create or replace function public.fee_accion_admin(p_id uuid, p_accion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_quien text;
begin
  if not es_admin() then raise exception 'Solo administración'; end if;
  select coalesce(pe.nombre, split_part(e.email, '@', 1)) into v_quien from equipo e left join personas pe on pe.id = e.persona_id
   where e.email = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1;
  perform _fee_accion(p_id, 'admin', 'OLOVER · ' || coalesce(v_quien, 'equipo'), p_accion, coalesce(p_datos, '{}'::jsonb));
  return _fee_datos(p_id, 'admin');
end $$;
revoke all on function public.fee_accion_admin(uuid, text, jsonb) from public;
grant execute on function public.fee_accion_admin(uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------- Aprobar una propuesta desde su página
create or replace function public.aprobar_propuesta(p_propuesta text, p_plan text, p_nombre text, p_cargo text, p_correo text, p_comentario text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(length(trim(p_propuesta)), 0) not between 3 and 60 or coalesce(length(trim(p_nombre)), 0) < 3 then raise exception 'Escribe tu nombre'; end if;
  if (select count(*) from propuesta_aprobaciones where propuesta = p_propuesta) >= 20 then raise exception 'Ya recibimos esta aprobación'; end if;
  insert into propuesta_aprobaciones (propuesta, plan, nombre, cargo, correo, comentario)
  values (trim(p_propuesta), left(coalesce(p_plan, ''), 40), left(trim(p_nombre), 80), left(coalesce(p_cargo, ''), 80), lower(left(coalesce(p_correo, ''), 120)), left(coalesce(p_comentario, ''), 1000));
  return true;
end $$;
revoke all on function public.aprobar_propuesta(text, text, text, text, text, text) from public;
grant execute on function public.aprobar_propuesta(text, text, text, text, text, text) to anon, authenticated;
