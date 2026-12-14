-- Cada persona elige cómo se mide: días por pieza, piezas por día o piezas por semana (p. ej. quien trabaja medio tiempo algunos días)
alter table public.capacidad_personas add column if not exists unidad text not null default 'dias_pieza' check (unidad in ('dias_pieza', 'por_dia', 'por_semana'));
alter table public.capacidad_tasas    add column if not exists valor numeric(7,2);
update public.capacidad_tasas set valor = dias_pieza where valor is null and dias_pieza is not null;
select count(*) filter (where valor is not null) con_valor, count(*) total from public.capacidad_tasas;
