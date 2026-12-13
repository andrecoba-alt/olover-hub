-- Capacidad real del equipo: cuántas piezas saca cada persona al mes por tipo de pieza.
-- Cada servicio equivale a N piezas de un tipo (familia); de ahí salen las horas reales de cada servicio.

create table if not exists public.capacidad_familias (
  clave  text primary key,
  area   text not null check (area in ('diseno', 'animacion', 'audiovisual')),
  nombre text not null,
  orden  integer not null default 0
);
insert into public.capacidad_familias (clave, area, nombre, orden) values
  ('reel30',     'animacion',   'Reel o historia animada de 30 seg', 1),
  ('anim1',      'animacion',   'Animación de 1 minuto', 2),
  ('animia1',    'animacion',   'Animación con IA de 1 minuto', 3),
  ('edicion1',   'animacion',   'Minuto de video editado', 4),
  ('estatico',   'diseno',      'Diseño estático (post)', 11),
  ('carrusel5',  'diseno',      'Carrusel de 5 piezas', 12),
  ('infografia', 'diseno',      'Infografía', 13),
  ('keyvisual',  'diseno',      'Key visual', 14),
  ('grabacion',  'audiovisual', 'Día de grabación', 21)
on conflict (clave) do nothing;

create table if not exists public.capacidad_personas (
  persona_id uuid primary key references public.personas (id) on delete cascade,
  area       text not null check (area in ('diseno', 'animacion', 'audiovisual')),
  incluir    boolean not null default true,
  horas_mes  numeric(6,1) not null default 160,   -- horas de trabajo al mes
  productivo numeric(4,3) not null default 0.8,   -- parte de su tiempo que va a producción (líderes menos)
  notas      text not null default ''
);
create table if not exists public.capacidad_tasas (
  persona_id uuid not null references public.personas (id) on delete cascade,
  familia    text not null references public.capacidad_familias (clave) on delete cascade,
  piezas_mes numeric(7,1) not null default 0,     -- piezas al mes si todo su tiempo de producción fuera para ese tipo
  estimado   boolean not null default true,       -- true = valor de arranque, aún no confirmado
  primary key (persona_id, familia)
);
alter table public.servicios add column if not exists familia text references public.capacidad_familias (clave) on delete set null;
alter table public.servicios add column if not exists equivalencia numeric(7,3);  -- cuántas piezas de su familia equivale
alter table public.credito_ajustes add column if not exists dedicacion numeric(4,3) not null default 0.5; -- % del equipo para planes/fees

alter table public.capacidad_familias enable row level security;
alter table public.capacidad_personas enable row level security;
alter table public.capacidad_tasas    enable row level security;
drop policy if exists capacidad_familias_admin on public.capacidad_familias;
drop policy if exists capacidad_personas_admin on public.capacidad_personas;
drop policy if exists capacidad_tasas_admin on public.capacidad_tasas;
create policy capacidad_familias_admin on public.capacidad_familias for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy capacidad_personas_admin on public.capacidad_personas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy capacidad_tasas_admin    on public.capacidad_tasas    for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- Personas del equipo (las líderes con menos tiempo de producción; Andrea y proveedores externos fuera por defecto)
insert into public.capacidad_personas (persona_id, area, incluir, productivo, notas)
select p.id,
       case p.agenda_id when 'animadores' then 'animacion' when 'disenadores' then 'diseno' else 'audiovisual' end,
       case when p.nombre in ('Andrea', 'Cata', 'Montoya') then false else true end,
       case when p.nombre in ('Vane') then 0.5 when p.nombre in ('Jessi') then 0.6 else 0.8 end,
       case when p.nombre in ('Vane', 'Jessi') then 'Líder: parte de su tiempo es revisión y coordinación' else '' end
from public.personas p
where p.activo and p.agenda_id in ('animadores', 'disenadores', 'proveedores')
on conflict (persona_id) do nothing;

-- Valores de arranque (estimados con las horas de Tarifas: 128 h productivas ÷ horas de la pieza), proporcionales a su tiempo de producción
insert into public.capacidad_tasas (persona_id, familia, piezas_mes, estimado)
select cp.persona_id, f.clave,
       round((case f.clave when 'reel30' then 13 when 'anim1' then 10 when 'animia1' then 7.5 when 'edicion1' then 60
                           when 'estatico' then 60 when 'carrusel5' then 18 when 'infografia' then 18 when 'keyvisual' then 23
                           when 'grabacion' then 12 end) * cp.productivo / 0.8, 1),
       true
from public.capacidad_personas cp join public.capacidad_familias f on f.area = cp.area
on conflict (persona_id, familia) do nothing;

-- Cada servicio a su familia; la equivalencia sale de la proporción de precio con la pieza de referencia
with ref(clave, valor) as (values ('reel30', 700000), ('anim1', 900000), ('animia1', 1200000), ('edicion1', 200000),
                                  ('estatico', 140000), ('carrusel5', 500000), ('infografia', 500000), ('keyvisual', 380000), ('grabacion', 3400000)),
m as (
  select s.id, s.valor,
    case
      when s.area = 'audiovisual' then 'grabacion'
      when s.area = 'animacion' and s.nombre ilike '%reel%' then 'reel30'
      when s.area = 'animacion' and (s.nombre ilike '%adaptaci%formato animado%' or s.nombre ilike '%valla%' or s.nombre ilike '%cortinilla%') then 'reel30'
      when s.area = 'animacion' and s.nombre ilike '%i.a%' then 'animia1'
      when s.area = 'animacion' and (s.nombre ilike '%edici%' or s.nombre ilike '%adaptaci%video%') and s.nombre not ilike '%animaci%' then 'edicion1'
      when s.area = 'animacion' then 'anim1'
      when s.area = 'diseno' and s.nombre ilike '%carrusel%' then 'carrusel5'
      when s.area = 'diseno' and s.nombre ilike '%infograf%' then 'infografia'
      when s.area = 'diseno' and (s.nombre ilike '%key visual%' or s.nombre ilike '%email%') then 'keyvisual'
      when s.area = 'diseno' then 'estatico'
    end as familia
  from public.servicios s where s.area in ('diseno', 'animacion', 'audiovisual')
)
update public.servicios s set familia = m.familia,
  equivalencia = round(coalesce(nullif(m.valor, 0), ref.valor)::numeric / ref.valor, 3)
from m join ref on ref.clave = m.familia
where s.id = m.id and s.familia is null;

select (select count(*) from public.capacidad_personas) personas, (select count(*) from public.capacidad_tasas) tasas,
       (select count(*) from public.servicios where familia is not null) servicios_con_familia;
