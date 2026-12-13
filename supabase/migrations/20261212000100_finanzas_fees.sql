-- ============ FINANZAS: presupuesto anual, bolsillos de la cuenta ============
create table if not exists public.presupuesto_anual (
  anio       integer primary key,
  renta_pct  numeric(5,4) not null default 0.35,
  supuestos  jsonb not null default '{}'::jsonb,   -- base completa del simulador (no todo se muestra)
  notas      text not null default '',
  updated_at timestamptz not null default now()
);
create table if not exists public.presupuesto_lineas (
  id         uuid primary key default gen_random_uuid(),
  anio       integer not null references public.presupuesto_anual (anio) on delete cascade,
  grupo      text not null check (grupo in ('ventas', 'otros_ingresos', 'produccion', 'equipo_admin', 'administracion', 'financieros')),
  nombre     text not null default '',
  valor      numeric(14,0) not null default 0,     -- valor del año
  detalle    jsonb not null default '{}'::jsonb,
  orden      integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists presupuesto_lineas_anio_idx on public.presupuesto_lineas (anio, orden);

create table if not exists public.cuenta_saldos (
  id         uuid primary key default gen_random_uuid(),
  fecha      date not null default (now() at time zone 'America/Bogota')::date,
  saldo      numeric(14,0) not null,
  nota       text not null default '',
  creado_por text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at timestamptz not null default now()
);
-- Bolsillos: los automáticos tienen clave; valor null = se calcula solo
create table if not exists public.cuenta_bolsillos (
  id          uuid primary key default gen_random_uuid(),
  clave       text unique,          -- iva, renta, nomina, gastos, prepagados; null = bolsillo propio
  nombre      text not null,
  valor       numeric(14,0),
  pagado_mes  date,                 -- primer día del mes en que ya se pagó (nómina/gastos)
  desde       date,                 -- IVA: desde cuándo se cuenta (inicio del periodo)
  nota        text not null default '',
  orden       integer not null default 0,
  created_at  timestamptz not null default now()
);

alter table public.presupuesto_anual  enable row level security;
alter table public.presupuesto_lineas enable row level security;
alter table public.cuenta_saldos      enable row level security;
alter table public.cuenta_bolsillos   enable row level security;
drop policy if exists presupuesto_anual_admin on public.presupuesto_anual;
drop policy if exists presupuesto_lineas_admin on public.presupuesto_lineas;
drop policy if exists cuenta_saldos_admin on public.cuenta_saldos;
drop policy if exists cuenta_bolsillos_admin on public.cuenta_bolsillos;
create policy presupuesto_anual_admin  on public.presupuesto_anual  for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy presupuesto_lineas_admin on public.presupuesto_lineas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy cuenta_saldos_admin      on public.cuenta_saldos      for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy cuenta_bolsillos_admin   on public.cuenta_bolsillos   for all to authenticated using (public.es_admin()) with check (public.es_admin());

insert into public.presupuesto_anual (anio, renta_pct, supuestos, notas) values (2027, 0.35,
  '{"fuente":"Simulador presupuesto Olover (Manu), conciliado el 12-dic-2026, columna contadora","aumento_precios":0.08,"crecimiento_ventas":0.02,"aumento_salarial":0.084,"ipc_gastos":0.071,"renta":0.35,"ventas_2026_proyectadas":723252000,"ventas_2026_facturadas_nov":633252000,"utilidad_antes_impuestos":469588260,"provision_renta":164355891,"utilidad_neta":305232369,"prestaciones":{"prima":0.0833,"cesantias":0.0833,"intereses_cesantias":0.01,"vacaciones":0.0417,"pension":0.12,"caja":0.04,"arl":0.00522},"smmlv_2026":1750905,"auxilio_transporte_2026":249095}'::jsonb,
  'Base: simulador con la contadora. Salud, SENA e ICBF exonerados (art. 114-1 E.T.).')
on conflict (anio) do nothing;

insert into public.presupuesto_lineas (anio, grupo, nombre, valor, detalle, orden)
select * from (values
(2027,'ventas','Meta de ventas (servicios, sin IVA)',1100000000,'{"nota":"Simulador con Manu: ventas 2026 proyectadas + 8% precios + 2% volumen, ajustado a 1.100 millones"}'::jsonb,0),
(2027,'produccion','Julian · animador (contratista)',58536000,'{"mensual_2027":4878000,"vinculacion":"Contratista","aumento":0.084}'::jsonb,1),
(2027,'produccion','Jota · animador (contratista)',58536000,'{"mensual_2027":4878000,"vinculacion":"Contratista","aumento":0.084}'::jsonb,2),
(2027,'produccion','Eliza · diseño gráfico (contratista)',45528000,'{"mensual_2027":3794000,"vinculacion":"Contratista","aumento":0.084}'::jsonb,3),
(2027,'produccion','Jessi · diseño gráfico (contratista)',45528000,'{"mensual_2027":3794000,"vinculacion":"Contratista","aumento":0.084}'::jsonb,4),
(2027,'equipo_admin','Vane · administrativo (empleado, con prestaciones)',86384775,'{"costo_mensual_total":7198731,"incluye":"salario, auxilio de transporte si aplica, prima, cesantías, intereses, vacaciones, pensión, caja y ARL"}'::jsonb,5),
(2027,'equipo_admin','Andrea · administrativo (empleado, con prestaciones)',138575577,'{"costo_mensual_total":11547965,"incluye":"salario, auxilio de transporte si aplica, prima, cesantías, intereses, vacaciones, pensión, caja y ARL"}'::jsonb,6),
(2027,'equipo_admin','Cami · administrativo (empleado, con prestaciones)',138575577,'{"costo_mensual_total":11547965,"incluye":"salario, auxilio de transporte si aplica, prima, cesantías, intereses, vacaciones, pensión, caja y ARL"}'::jsonb,7),
(2027,'administracion','Honorarios (contabilidad y otros)',16656000,'{"ejecucion_2026":15000000}'::jsonb,8),
(2027,'administracion','Industria y comercio (Bello)',11000000,'{"ejecucion_2026":1173203}'::jsonb,9),
(2027,'administracion','Sobretasa bomberil',440000,'{"ejecucion_2026":46919}'::jsonb,10),
(2027,'administracion','Gravamen 4x1000',7351811,'{"ejecucion_2026":4028191}'::jsonb,11),
(2027,'administracion','Suscripciones y software',23300000,'{"ejecucion_2026":7123215}'::jsonb,12)
) as v(anio, grupo, nombre, valor, detalle, orden)
where not exists (select 1 from public.presupuesto_lineas where anio = 2027);

insert into public.cuenta_bolsillos (clave, nombre, orden, desde, nota) values
  ('iva', 'IVA por pagar', 1, date_trunc('month', now() at time zone 'America/Bogota')::date - interval '3 months', 'IVA de lo facturado desde el inicio del periodo que aún no se ha declarado'),
  ('renta', 'Provisión de renta', 2, null, 'Renta sobre la utilidad que va del año'),
  ('nomina', 'Nómina y equipo del mes', 3, null, 'Lo que se paga al equipo este mes'),
  ('gastos', 'Gastos fijos del mes', 4, null, 'Administración: contabilidad, software, impuestos locales'),
  ('prepagados', 'Prepagados sin ejecutar', 5, null, 'Fees que el cliente pagó y aún no se han entregado'),
  (null, 'Fondos de terceros (bolsas UGC)', 6, null, 'Plata que es para pagarle a otros, por ejemplo la bolsa de SURA para UGC')
on conflict (clave) do nothing;

-- ============ FEES: planes de créditos activos y su consumo ============
alter table public.paquetes
  add column if not exists token text unique,
  add column if not exists enlace_activo boolean not null default false,
  add column if not exists prepagado boolean not null default true;

create table if not exists public.fee_consumos (
  id          uuid primary key default gen_random_uuid(),
  paquete_id  uuid not null references public.paquetes (id) on delete cascade,
  tarea_id    uuid unique references public.tareas (id) on delete set null,
  fecha       date not null default (now() at time zone 'America/Bogota')::date,
  descripcion text not null default '',
  servicio    text not null default '',
  cantidad    numeric(10,2),
  creditos    numeric(10,1) not null default 0,
  estado      text not null default 'reservado' check (estado in ('reservado', 'descontado')),
  entregable  text not null default '',
  creado_por  text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists fee_consumos_paquete_idx on public.fee_consumos (paquete_id, fecha);
alter table public.fee_consumos enable row level security;
drop policy if exists fee_consumos_admin on public.fee_consumos;
create policy fee_consumos_admin on public.fee_consumos for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- Desde el cronograma: la tarea dice de qué fee es y cuántos créditos consume
alter table public.tareas
  add column if not exists fee_paquete_id uuid references public.paquetes (id) on delete set null,
  add column if not exists fee_servicio text,
  add column if not exists fee_cantidad numeric(10,2),
  add column if not exists fee_creditos numeric(10,1);

create or replace function public.tarea_a_fee() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_estado text;
begin
  if new.fee_paquete_id is null or new.eliminada_at is not null or coalesce(new.fee_creditos, 0) <= 0 then
    delete from fee_consumos where tarea_id = new.id;
    return new;
  end if;
  v_estado := case when new.estado = 'terminada' then 'descontado' else 'reservado' end;
  insert into fee_consumos (paquete_id, tarea_id, fecha, descripcion, servicio, cantidad, creditos, estado, entregable, creado_por)
  values (new.fee_paquete_id, new.id,
          case when v_estado = 'descontado' then (now() at time zone 'America/Bogota')::date else coalesce(new.entrega, (now() at time zone 'America/Bogota')::date) end,
          new.titulo, coalesce(new.fee_servicio, ''), new.fee_cantidad, new.fee_creditos, v_estado, coalesce(new.entregable, ''), 'cronograma')
  on conflict (tarea_id) do update set
    paquete_id = excluded.paquete_id, descripcion = excluded.descripcion, servicio = excluded.servicio,
    cantidad = excluded.cantidad, creditos = excluded.creditos, entregable = excluded.entregable,
    -- la fecha de descuento queda fija la primera vez que se entrega
    fecha = case when excluded.estado = 'descontado' and fee_consumos.estado = 'descontado' then fee_consumos.fecha else excluded.fecha end,
    estado = excluded.estado, updated_at = now();
  return new;
end $$;
drop trigger if exists tareas_fee on public.tareas;
create trigger tareas_fee after insert or update of fee_paquete_id, fee_servicio, fee_cantidad, fee_creditos, estado, titulo, entregable, entrega, eliminada_at
  on public.tareas for each row execute function public.tarea_a_fee();

-- Vista del cliente por enlace privado (sin cuenta): solo su plan, si el enlace está activo
create or replace function public.fee_publico(p_token text) returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare p record; r jsonb;
begin
  if coalesce(length(p_token), 0) < 24 then return null; end if;
  select pq.*, c.nombre as cliente_nombre into p from paquetes pq left join clientes c on c.id = pq.cliente_id
   where pq.token = p_token and pq.enlace_activo;
  if not found then return null; end if;
  select jsonb_build_object(
    'nombre', p.nombre, 'cliente', coalesce(p.cliente_nombre, ''), 'creditos', p.creditos, 'meses', p.meses, 'inicio', p.inicio,
    'servicios', coalesce((select jsonb_agg(jsonb_build_object('concepto', i.concepto, 'descripcion', i.descripcion, 'creditos', i.creditos_unidad) order by i.posicion)
                            from paquete_items i where i.paquete_id = p.id), '[]'::jsonb),
    'consumos', coalesce((select jsonb_agg(jsonb_build_object('fecha', f.fecha, 'descripcion', f.descripcion, 'servicio', f.servicio, 'cantidad', f.cantidad,
                            'creditos', f.creditos, 'estado', f.estado, 'entregable', case when f.estado = 'descontado' then f.entregable else '' end) order by f.fecha desc, f.created_at desc)
                          from fee_consumos f where f.paquete_id = p.id), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.fee_publico(text) from public;
grant execute on function public.fee_publico(text) to anon, authenticated;
