-- Categorías para organizar las tarifas
alter table public.servicios add column if not exists categoria text;
update public.servicios set categoria = case
  when nombre ilike 'locuci%' then 'locucion'
  when nombre ilike 'copy%' or nombre in ('Mail A', 'Mail B') then 'copy'
  when nombre ilike 'viatico%' or nombre ilike 'viático%' or nombre ilike '%créditos i.a%' then 'otros'
  when area = 'audiovisual' or nombre ilike 'asistente%grabaci%' then 'audiovisual'
  when area = 'animacion' and (nombre ilike 'edición%' or nombre ilike 'edicion%' or nombre ilike 'adaptación video grabado') and nombre not ilike '%animación%' then 'edicion'
  when area = 'animacion' or nombre ilike 'video instructivo%' then 'animacion'
  when area = 'diseno' then 'diseno'
  else 'otros' end
where categoria is null;
select categoria, count(*) from public.servicios group by 1 order by 1;
