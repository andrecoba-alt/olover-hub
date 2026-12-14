-- Las vacaciones no se descuentan de la capacidad (el equipo sale en conjunto en diciembre y si alguien sale se suple)
alter table public.capacidad_personas alter column vacaciones set default 0;
update public.capacidad_personas set vacaciones = 0;
