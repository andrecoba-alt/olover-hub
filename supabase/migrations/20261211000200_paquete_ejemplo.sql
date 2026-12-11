-- Ejemplo de lo que el cliente puede obtener con sus créditos (sale en el PDF del plan)
-- Cada línea: { cantidad, texto, concepto, unidades, creditos }
alter table public.paquetes add column if not exists ejemplo jsonb not null default '[]'::jsonb;
