-- OLOVER Hub · Propuestas de planes de créditos: varias opciones de paquete para un cliente,
-- que salen en un PDF comparativo (una columna por paquete, con su precio debajo). Solo administración.

create table if not exists public.propuestas_creditos (
  id           uuid primary key default gen_random_uuid(),
  titulo       text not null default '',
  cliente_id   uuid references public.clientes (id) on delete set null,
  atencion     text not null default '',
  fecha        date not null default (now() at time zone 'America/Bogota')::date,
  notas        text not null default '',
  recomendado  uuid,                        -- paquete que se destaca en el PDF
  creado_por   text default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.paquetes add column if not exists propuesta_id uuid references public.propuestas_creditos (id) on delete set null;
alter table public.paquetes add column if not exists orden smallint not null default 0;
create index if not exists paquetes_propuesta_idx on public.paquetes (propuesta_id, orden);

drop trigger if exists propuestas_creditos_tocar on public.propuestas_creditos;
create trigger propuestas_creditos_tocar before update on public.propuestas_creditos for each row execute function public.tocar();

alter table public.propuestas_creditos enable row level security;
drop policy if exists propuestas_creditos_admin on public.propuestas_creditos;
create policy propuestas_creditos_admin on public.propuestas_creditos for all to authenticated using (public.es_admin()) with check (public.es_admin());
