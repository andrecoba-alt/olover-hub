-- Datos de facturación que se piden al entregar (cliente de Siigo, contacto, centro de costos…)
alter table public.cotizaciones
  add column fact_cliente_ident   text not null default '',
  add column fact_contacto_nombre text not null default '',
  add column fact_contacto_email  text not null default '',
  add column fact_centro_costos   text not null default '',
  add column fact_compania        text not null default '',
  add column fact_orden_compra    text not null default '',
  add column fact_sin_iva         boolean not null default false;

-- Contactos de cada cliente, aprendidos de las observaciones de las facturas ya emitidas
create table public.siigo_contactos (
  cliente_ident text not null,
  email         text not null,
  nombre        text not null default '',
  centro_costos text not null default '',
  compania      text not null default '',
  ultima_vez    date,
  primary key (cliente_ident, email)
);
alter table public.siigo_contactos enable row level security;
create policy siigo_contactos_admin on public.siigo_contactos for all to authenticated using (public.es_admin()) with check (public.es_admin());

create or replace function public.refrescar_contactos() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.es_admin() then raise exception 'Solo administración'; end if;
  with base as (
    select cliente_ident, fecha,
           replace(replace(replace(observaciones, '&#x2F;', '/'), '&amp;', '&'), '&#x27;', '''') o
    from siigo_facturas
  ), x as (
    select cliente_ident, fecha,
           regexp_match(o, '(?:Contacto|Persona responsable)\s*:\s*(.+?)\s+(?:/|–|-)\s+([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})', 'i') m,
           (regexp_match(o, 'Centro de costos\s*:?\s*([0-9A-Za-z]+)', 'i'))[1] cc,
           (regexp_match(o, 'Compañía\s*:\s*(.+?)\s+-\s', 'i'))[1] comp
    from base
  ), r as (
    select distinct on (cliente_ident, lower(m[2]))
           cliente_ident, lower(m[2]) email, trim(m[1]) nombre, coalesce(cc, '') cc, coalesce(trim(comp), '') comp, fecha
    from x where m is not null and cliente_ident <> ''
    order by cliente_ident, lower(m[2]), fecha desc
  ), ins as (
    insert into siigo_contactos (cliente_ident, email, nombre, centro_costos, compania, ultima_vez)
    select cliente_ident, email, nombre, cc, comp, fecha from r
    on conflict (cliente_ident, email) do update
      set nombre = excluded.nombre, centro_costos = excluded.centro_costos, compania = excluded.compania, ultima_vez = excluded.ultima_vez
    returning 1
  ) select count(*) into n from ins;
  return n;
end $$;
revoke all on function public.refrescar_contactos() from anon;
grant execute on function public.refrescar_contactos() to authenticated;
