-- OLOVER Hub · Créditos: paquetes prepagados que el cliente va descontando
-- · Valor del crédito editable; cada servicio de Tarifas tiene sus créditos y las horas que consume del equipo.
-- · Paquetes por cliente con las piezas a las que tiene derecho.
-- · Capacidad del equipo para saber hasta dónde vender o cuándo contratar.
-- Solo administración. Se puede ejecutar más de una vez.

create table if not exists public.credito_ajustes (
  id                 smallint primary key default 1 check (id = 1),
  valor_credito      numeric(12,0) not null default 10000 check (valor_credito > 0),
  horas_mes_persona  numeric(6,1)  not null default 120 check (horas_mes_persona > 0), -- horas productivas al mes por persona
  alerta_capacidad   numeric(4,2)  not null default 0.85                                -- a partir de aquí, avisar
);
insert into public.credito_ajustes (id) values (1) on conflict (id) do nothing;

-- Servicios: créditos (vacío = se calcula con el valor del crédito), horas del equipo y área que lo produce
alter table public.servicios add column if not exists creditos    numeric(8,1);
alter table public.servicios add column if not exists horas       numeric(6,1);
alter table public.servicios add column if not exists area        text;
alter table public.servicios add column if not exists en_paquetes boolean not null default true;
alter table public.servicios drop constraint if exists servicios_area_check;
alter table public.servicios add constraint servicios_area_check check (area is null or area in ('diseno', 'animacion', 'audiovisual', 'externo'));

-- Primera propuesta de área y horas (estimadas; se ajustan en Créditos › Tarifas en créditos)
update public.servicios set area = case
    when nombre ~* '(locuci|vi[aá]tico|cr[eé]ditos i\.?a|copy|mail [ab]|asistente)' then 'externo'
    when nombre ~* '(grabaci)' then 'audiovisual'
    when nombre ~* '(anima|reel|video|valla|cortinilla|rotoscop|historia)' then 'animacion'
    else 'diseno' end
  where area is null;
update public.servicios set horas = case
    when area = 'externo' then 0
    when nombre ~* 'hora de grabaci' then 1
    when nombre ~* 'medio d[ií]a de grabaci' then 4
    when nombre ~* 'd[ií]a y medio de grabaci' then 12
    when nombre ~* 'd[ií]a de grabaci' then 8
    else greatest(0.5, round(valor / 70000.0 * 2) / 2) end
  where horas is null;
update public.servicios set en_paquetes = false where nombre ~* '(vi[aá]tico)';

-- Paquetes de créditos
create table if not exists public.paquetes (
  id            uuid primary key default gen_random_uuid(),
  nombre        text not null default '',
  cliente_id    uuid references public.clientes (id) on delete set null,
  estado        text not null default 'borrador' check (estado in ('borrador', 'activo', 'terminado')),
  creditos      numeric(10,1) not null default 0,     -- créditos que compra el cliente
  valor_credito numeric(12,0) not null default 10000, -- valor del crédito el día que se armó
  descuento     numeric(5,4) not null default 0,      -- 0.10 = 10 %
  precio        numeric(14,0) not null default 0,     -- sin IVA
  meses         smallint not null default 12 check (meses between 1 and 60),
  inicio        date,
  notas         text not null default '',
  creado_por    text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table if not exists public.paquete_items (
  id               uuid primary key default gen_random_uuid(),
  paquete_id       uuid not null references public.paquetes (id) on delete cascade,
  posicion         smallint not null default 0,
  servicio_id      uuid references public.servicios (id) on delete set null,
  concepto         text not null,
  cantidad         numeric(10,1) not null default 1 check (cantidad > 0),
  creditos_unidad  numeric(8,1) not null default 0,
  horas_unidad     numeric(6,1) not null default 0,
  area             text not null default 'diseno'
);
create index if not exists paquete_items_idx on public.paquete_items (paquete_id, posicion);

drop trigger if exists paquetes_tocar on public.paquetes;
create trigger paquetes_tocar before update on public.paquetes for each row execute function public.tocar();

alter table public.credito_ajustes enable row level security;
alter table public.paquetes        enable row level security;
alter table public.paquete_items   enable row level security;
drop policy if exists credito_ajustes_admin on public.credito_ajustes;
drop policy if exists paquetes_admin on public.paquetes;
drop policy if exists paquete_items_admin on public.paquete_items;
create policy credito_ajustes_admin on public.credito_ajustes for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy paquetes_admin        on public.paquetes        for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy paquete_items_admin   on public.paquete_items   for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- Valor de la propuesta (si se escribe, los créditos salen del presupuesto)
alter table public.paquetes add column if not exists presupuesto numeric(14,0);

-- La cantidad es opcional: 0 = el servicio está en el menú del cliente, sin cantidad fija
alter table public.paquete_items drop constraint if exists paquete_items_cantidad_check;
alter table public.paquete_items add constraint paquete_items_cantidad_check check (cantidad >= 0);

-- Descripción de cada servicio (para explicarlo al cliente); en el paquete se puede ajustar por cliente
alter table public.servicios     add column if not exists descripcion text not null default '';
alter table public.paquete_items add column if not exists descripcion text not null default '';
