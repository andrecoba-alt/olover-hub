-- PENDIENTE (no se ejecuta todavía): Facturación interna. Se retoma después de Cotizaciones.

-- ============================================================
-- 3. Facturación interna (control, no es la factura legal: esa sigue en Siigo)
-- ============================================================
create table public.facturacion (
  id             uuid primary key default gen_random_uuid(),
  cotizacion_id  uuid not null unique references public.cotizaciones (id) on delete cascade,
  estado         text not null default 'por_facturar' check (estado in ('por_facturar', 'facturada', 'pagada')),
  numero_factura text not null default '',              -- el que te da Siigo
  valor_facturado numeric(14,0),                         -- sin IVA
  retencion      numeric(14,0) not null default 0,       -- retención en la fuente que te practican
  fecha_factura  date,
  fecha_pago     date,
  notas          text not null default '',
  siigo_ref      text,                                   -- para la conexión futura con Siigo
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index facturacion_estado_idx on public.facturacion (estado);
create trigger facturacion_tocar before update on public.facturacion for each row execute function public.tocar();

-- Cuando una cotización pasa a "aceptada", aparece sola en "Por facturar".
create or replace function public.cotizacion_aceptada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'aceptada' and (old.estado is distinct from 'aceptada') then
    insert into public.facturacion (cotizacion_id) values (new.id) on conflict (cotizacion_id) do nothing;
  end if;
  return new;
end $$;
create trigger cotizaciones_aceptada after update on public.cotizaciones
  for each row execute function public.cotizacion_aceptada();

