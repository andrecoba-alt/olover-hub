-- Capacidad en días reales: cada persona dice cuántos días le toma una pieza; el mes se calcula con
-- los días hábiles del año (sin fines de semana ni festivos de Colombia) menos sus vacaciones.
alter table public.capacidad_tasas    add column if not exists dias_pieza numeric(6,2);
alter table public.capacidad_personas add column if not exists vacaciones smallint not null default 15;   -- días hábiles al año
alter table public.capacidad_personas add column if not exists horas_dia numeric(4,1) not null default 8;
-- Lo que había (piezas en un mes de 20 días) pasa a días por pieza
update public.capacidad_tasas t set dias_pieza = round((20 * cp.productivo / t.piezas_mes)::numeric, 2)
from public.capacidad_personas cp
where cp.persona_id = t.persona_id and t.dias_pieza is null and t.piezas_mes > 0;
select count(*) filter (where dias_pieza is not null) con_dias, count(*) total from public.capacidad_tasas;
