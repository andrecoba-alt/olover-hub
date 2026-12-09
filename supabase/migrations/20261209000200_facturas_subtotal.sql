-- Valor de la factura sin IVA (para las métricas de ventas del mes)
alter table public.siigo_facturas add column subtotal numeric(14,0);
