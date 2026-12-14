-- Hora de grabación: $550.000 fuera del plan y $480.000 dentro de la bolsa. Los planes pueden incluir horas sueltas.
update public.credito_ajustes set rodaje = coalesce(rodaje, '{}'::jsonb) || jsonb_build_object('hora', 550000, 'hora_plan', 480000) where id = 1;
alter table public.paquetes add column if not exists rodaje_horas numeric not null default 0;
update public.servicios set valor = 550000 where activo and nombre = 'Hora de grabación';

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
    'valor_credito', p.valor_credito, 'rodaje_medias', p.rodaje_medias, 'rodaje_completas', p.rodaje_completas, 'rodaje_horas', p.rodaje_horas, 'rodaje_tope_meses', p.rodaje_tope_meses,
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
select (select rodaje from public.credito_ajustes where id = 1) tarifas, (select valor from public.servicios where nombre = 'Hora de grabación' and activo limit 1) hora_grabacion;
