-- Tarifas 2027: +8 % sobre el valor 2026 (redondeo a $5.000 desde $100.000 y a $1.000 en piezas pequeñas). Se guarda el valor 2026.
alter table public.servicios add column if not exists valor_2026 numeric(14,0);
update public.servicios set valor_2026 = valor where valor_2026 is null;
update public.servicios set valor = case when valor_2026 * 1.08 >= 100000 then round(valor_2026 * 1.08 / 5000) * 5000 else round(valor_2026 * 1.08 / 1000) * 1000 end where valor_2026 is not null and valor = valor_2026 and valor_2026 > 0;
