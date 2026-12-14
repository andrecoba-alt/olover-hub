-- Clientes que no se cobran con IVA (entidades públicas o exentas): sus cotizaciones salen sin IVA
alter table public.clientes add column if not exists sin_iva boolean not null default false;
