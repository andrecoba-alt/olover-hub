-- ============================================================
-- Siigo: copia de facturas/clientes (solo lectura) y vínculo con cotizaciones
-- ============================================================
create table public.siigo_clientes (
  identificacion text primary key,
  nombre         text not null default ''
);

create table public.siigo_facturas (
  id              text primary key,                 -- id de Siigo (GUID)
  nombre          text not null default '',         -- ej. FV-1-338
  fecha           date,
  cliente_ident   text not null default '',
  cliente_nombre  text not null default '',
  total           numeric(14,0) not null default 0,
  saldo           numeric(14,0) not null default 0, -- lo que falta por pagar
  vence           date,
  estado_dian     text not null default '',
  observaciones   text not null default '',
  url_publica     text not null default '',
  sincronizada_at timestamptz not null default now()
);
create index siigo_facturas_fecha_idx on public.siigo_facturas (fecha desc);

-- Una cotización puede tener varias facturas (por ejemplo, anticipo y saldo)
create table public.cotizacion_facturas (
  cotizacion_id uuid not null references public.cotizaciones (id) on delete cascade,
  factura_id    text not null references public.siigo_facturas (id) on delete cascade,
  creado_por    text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at    timestamptz not null default now(),
  primary key (cotizacion_id, factura_id)
);
create index cotizacion_facturas_factura_idx on public.cotizacion_facturas (factura_id);

-- Marcar una cotización aceptada que no necesita factura (queda registrado el motivo)
alter table public.cotizaciones
  add column sin_factura boolean not null default false,
  add column sin_factura_motivo text not null default '';

-- Con qué cliente de Siigo (NIT/cédula) se corresponde cada cliente del Hub
alter table public.clientes add column siigo_identificacion text;

alter table public.siigo_clientes      enable row level security;
alter table public.siigo_facturas      enable row level security;
alter table public.cotizacion_facturas enable row level security;
create policy siigo_clientes_admin on public.siigo_clientes      for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy siigo_facturas_admin on public.siigo_facturas      for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy cot_facturas_admin   on public.cotizacion_facturas for all to authenticated using (public.es_admin()) with check (public.es_admin());
