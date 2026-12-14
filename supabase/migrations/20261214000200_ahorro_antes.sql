-- Comparación de ahorro en el PDF del plan: precio anterior de cada pieza (p. ej. el del fee 2026) y contra qué se compara
alter table public.paquete_items add column if not exists precio_antes numeric(14,0);
alter table public.paquetes add column if not exists ahorro_etiqueta text not null default '';
