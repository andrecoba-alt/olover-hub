-- OLOVER Hub · Cotizaciones (tarifas, cotizaciones y envío al cliente)
-- Solo administración (andrecoba@ y contabilidad@) puede ver y cambiar estas tablas.
-- Facturación queda para después: ver supabase/pendiente/facturacion.sql

-- ============================================================
-- 1. Tarifas (la base de servicios) y ajustes
-- ============================================================
create table public.servicios (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null unique,
  valor     numeric(14,0) not null check (valor >= 0),
  activo    boolean not null default true,
  posicion  integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Una sola fila: IVA y recargo de prioridad (editables, no quedan fijos en el código)
create table public.cotizacion_ajustes (
  id                 smallint primary key default 1 check (id = 1),
  iva                numeric(5,4) not null default 0.19,
  recargo_prioridad  numeric(5,4) not null default 0.20,
  validez_dias       smallint not null default 30,
  -- Datos que salen en el PDF (edítalos en Cotizaciones › Tarifas)
  empresa_nombre     text not null default 'OLOVER STUDIO S.A.S',
  empresa_nit        text not null default '901898198-1',
  empresa_ciudad     text not null default 'Medellín, Colombia',
  empresa_telefono   text not null default '3217792025',
  empresa_correo     text not null default 'contabilidad@oloverstudio.com',
  empresa_web        text not null default 'oloverstudio.com',
  condiciones        text not null default 'Valores en pesos colombianos (COP). El IVA está discriminado. Todo trabajo se inicia con la aprobación de esta cotización.',
  mensaje_correo     text not null default E'Hola {nombre},\n\nGracias por tu solicitud. Te comparto la cotización {consecutivo}{titulo}.\n\nQuedamos atentos a tu aprobación para dar inicio. Si necesitas algún ajuste, respóndeme por este mismo hilo.\n\nUn abrazo,\nOLOVER Studio'
);
insert into public.cotizacion_ajustes (id) values (1);

-- ============================================================
-- 2. Cotizaciones
-- ============================================================
create table public.cotizaciones (
  id            uuid primary key default gen_random_uuid(),
  anio          smallint not null,
  numero        integer not null,
  consecutivo   text generated always as ('COT-' || anio || '-' || lpad(numero::text, 3, '0')) stored,
  titulo        text not null default '',
  cliente_id    uuid references public.clientes (id) on delete set null,
  solicitud_id  uuid references public.solicitudes (id) on delete set null,
  estado        text not null default 'borrador' check (estado in ('borrador', 'enviada', 'aceptada', 'rechazada')),
  prioridad_urgente boolean not null default false,
  recargo       numeric(5,4) not null default 0,       -- porcentaje aplicado (0.20 = 20 %)
  iva           numeric(5,4) not null default 0.19,
  subtotal      numeric(14,0) not null default 0,       -- ítems + recargo
  total         numeric(14,0) not null default 0,       -- con IVA
  notas         text not null default '',
  atencion      text not null default '',               -- persona del cliente a quien va dirigida
  enviada_a     text not null default '',               -- a quién se le envió por el Hub
  creada_por    text default lower(coalesce(auth.jwt() ->> 'email', '')),
  fecha         date not null default (now() at time zone 'America/Bogota')::date,
  enviada_at    timestamptz,
  respondida_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (anio, numero)
);
create index cotizaciones_estado_idx on public.cotizaciones (estado, fecha desc);
create index cotizaciones_solicitud_idx on public.cotizaciones (solicitud_id);

create table public.cotizacion_items (
  id            uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references public.cotizaciones (id) on delete cascade,
  posicion      smallint not null default 0,
  servicio_id   uuid references public.servicios (id) on delete set null,
  concepto      text not null,                          -- copia del nombre: el histórico no cambia si cambias la tarifa
  precio        numeric(14,0) not null default 0,
  cantidad      numeric(10,2) not null default 1 check (cantidad > 0),
  notas         text not null default '',
  link          text not null default ''
);
create index cotizacion_items_idx on public.cotizacion_items (cotizacion_id, posicion);

-- Siguiente consecutivo del año. Tu Excel llegó hasta la COT-2026-070, así que en 2026 seguimos desde la 071.
create or replace function public.siguiente_cotizacion(p_anio smallint) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(coalesce(max(numero), 0), case when p_anio = 2026 then 70 else 0 end) + 1
  from public.cotizaciones where anio = p_anio and public.es_admin();
$$;
revoke all on function public.siguiente_cotizacion(smallint) from anon;
grant execute on function public.siguiente_cotizacion(smallint) to authenticated;

create trigger servicios_tocar     before update on public.servicios     for each row execute function public.tocar();
create trigger cotizaciones_tocar  before update on public.cotizaciones  for each row execute function public.tocar();

-- ============================================================
-- 3. Seguridad: solo administración
-- ============================================================
alter table public.servicios          enable row level security;
alter table public.cotizacion_ajustes enable row level security;
alter table public.cotizaciones       enable row level security;
alter table public.cotizacion_items   enable row level security;

create policy servicios_admin  on public.servicios          for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy ajustes_admin    on public.cotizacion_ajustes for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy cotiz_admin      on public.cotizaciones       for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy cotiz_items_admin on public.cotizacion_items  for all to authenticated using (public.es_admin()) with check (public.es_admin());

alter publication supabase_realtime add table public.cotizaciones;

-- ============================================================
-- 4. Tu base de servicios actual (71, del Excel de diciembre). Los valores son los de hoy: edítalos en Cotizaciones › Tarifas.
-- ============================================================
insert into public.servicios (nombre, valor, posicion) values
  ('Diseño Estático', 140000, 0),
  ('Post complejidad media', 160000, 1),
  ('Carrusel (2 piezas)', 250000, 2),
  ('Carrusel (3 piezas)', 320000, 3),
  ('Carrusel (4 piezas)', 420000, 4),
  ('Carrusel (5 piezas)', 500000, 5),
  ('Carrusel (6 piezas)', 600000, 6),
  ('Historia o reel animado 30 seg', 700000, 7),
  ('Historia o reel animado 30 seg i.a', 900000, 8),
  ('Edición y animación video (2min)', 1600000, 9),
  ('Animación (minuto)', 900000, 10),
  ('Animación 3 minutos', 3200000, 11),
  ('Animación (2 minutos)', 1200000, 12),
  ('Animación i.a (minuto)', 1200000, 13),
  ('Animación i.a (2 minutos)', 2400000, 14),
  ('Animación manifiesto', 2000000, 15),
  ('Edición de video Mínima', 180000, 16),
  ('Edición de video básica', 460000, 17),
  ('Adaptación formato estático', 60000, 18),
  ('adaptación video grabado', 150000, 19),
  ('Adaptación formato animado', 250000, 20),
  ('Adaptación formato animado con IA', 340000, 21),
  ('Hora de grabación', 560000, 22),
  ('Día de grabación', 3400000, 23),
  ('Dia y medio de grabación', 4300000, 24),
  ('Asistente día grabación', 500000, 25),
  ('Medio día de grabación', 1800000, 26),
  ('Portada editorial', 140000, 27),
  ('Página cartilla (más de 20 pag)', 80000, 28),
  ('Página cartilla (10 pag)', 100000, 29),
  ('Diapositiva Editable (mas de 15)', 100000, 30),
  ('Banner fotográfico', 60000, 31),
  ('Banner diseño - texto', 140000, 32),
  ('Diseños impresos gran formato', 180000, 33),
  ('Diseños impresos gran formato B', 400000, 34),
  ('Valla animada', 560000, 35),
  ('Infografía A', 500000, 36),
  ('Adptación de idioma infografía', 200000, 37),
  ('Infografía B', 980000, 38),
  ('Infografía C', 1200000, 39),
  ('Cortinillas', 260000, 40),
  ('Locución reel 30 segundos', 500000, 41),
  ('Locución A 30 - 60 seg', 700000, 42),
  ('Locución B 1 - 2 minutos', 980000, 43),
  ('Locución C (2 min - 3 min)', 1200000, 44),
  ('Locución D (3 min - 5 min)', 1500000, 45),
  ('Locución E (6 min - 8 min)', 1700000, 46),
  ('Locución Documental (10 minutos)', 2000000, 47),
  ('Locución I.A (1 minuto)', 180000, 48),
  ('Locución I.A (2 minuto)', 300000, 49),
  ('Locución I.A (3 minuto)', 480000, 50),
  ('Ronda de ajustes Datos', 50000, 51),
  ('Imágenenes campaña I.A', 100000, 52),
  ('Imágenenes generadas I.A', 70000, 53),
  ('Mockups', 70000, 54),
  ('Copy Pauta Seguros de Vida', 600000, 55),
  ('Mail A', 480000, 56),
  ('Mail B', 650000, 57),
  ('Copy guiones UPME', 250000, 58),
  ('Adaptación de idioma Estática', 25000, 59),
  ('Key visual PCO', 3000000, 60),
  ('Key visual A', 380000, 61),
  ('Copy garantía extendida', 420000, 62),
  ('Video instructivo con locución i.a', 1100000, 63),
  ('Video instructivo 2 minutos', 1700000, 64),
  ('Viaticos', 200000, 65),
  ('Viaticos Támesis', 350000, 66),
  ('Edición videos rotoscopia', 800000, 67),
  ('Diseño Email Maquetados', 400000, 68),
  ('5.000 créditos i.a', 800000, 69),
  ('Viaticos Cali', 1500000, 70);
