-- Bolsa de producción audiovisual: va aparte de los créditos del fee, en medias jornadas y jornadas completas.
-- Se cobra mes a mes y el saldo no usado pasa al mes siguiente (con tope), hasta el fin del plan.
alter table public.credito_ajustes add column if not exists rodaje jsonb not null default
  '{"hora": 550000, "media_normal": 1800000, "media_plan": 1600000, "completa_normal": 3400000, "completa_plan": 3000000}'::jsonb;

alter table public.paquetes
  add column if not exists rodaje_medias    integer not null default 0,
  add column if not exists rodaje_completas integer not null default 0,
  add column if not exists rodaje_tope_meses integer not null default 3;

alter table public.fee_consumos add column if not exists bolsa text not null default 'creditos' check (bolsa in ('creditos', 'rodaje'));

-- La vista del cliente también muestra la bolsa de rodaje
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
    'valor_credito', p.valor_credito, 'rodaje_medias', p.rodaje_medias, 'rodaje_completas', p.rodaje_completas, 'rodaje_tope_meses', p.rodaje_tope_meses,
    'rodaje_tarifas', (select rodaje from credito_ajustes where id = 1),
    'servicios', coalesce((select jsonb_agg(jsonb_build_object('concepto', i.concepto, 'descripcion', i.descripcion, 'creditos', i.creditos_unidad) order by i.posicion)
                            from paquete_items i where i.paquete_id = p.id), '[]'::jsonb),
    'consumos', coalesce((select jsonb_agg(jsonb_build_object('fecha', f.fecha, 'descripcion', f.descripcion, 'servicio', f.servicio, 'cantidad', f.cantidad, 'bolsa', f.bolsa,
                            'creditos', f.creditos, 'estado', f.estado, 'entregable', case when f.estado = 'descontado' then f.entregable else '' end) order by f.fecha desc, f.created_at desc)
                          from fee_consumos f where f.paquete_id = p.id), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.fee_publico(text) from public;
grant execute on function public.fee_publico(text) to anon, authenticated;
select (select rodaje from public.credito_ajustes where id = 1) tarifas;
