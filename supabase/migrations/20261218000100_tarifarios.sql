-- Tarifarios por cliente. El tarifario estándar es la base de Tarifas (servicios.valor).
-- Cada cliente tiene su lista: escoge los servicios que más usa y puede cambiar el precio o la nota de cada uno
-- (por ejemplo, por los reprocesos que ya se sabe que tiene). Precio vacío = sigue el precio estándar.
create table if not exists public.tarifarios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  cliente_id uuid references public.clientes(id) on delete set null,
  notas text not null default '',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.tarifario_items (
  id uuid primary key default gen_random_uuid(),
  tarifario_id uuid not null references public.tarifarios(id) on delete cascade,
  servicio_id uuid not null references public.servicios(id) on delete cascade,
  precio numeric(14,0),
  nota text not null default '',
  posicion integer not null default 0,
  unique (tarifario_id, servicio_id)
);
create index if not exists tarifarios_cliente on public.tarifarios(cliente_id);
alter table public.tarifarios enable row level security;
alter table public.tarifario_items enable row level security;
drop policy if exists tarifarios_admin on public.tarifarios;
create policy tarifarios_admin on public.tarifarios for all to authenticated using (public.es_admin()) with check (public.es_admin());
drop policy if exists tarifario_items_admin on public.tarifario_items;
create policy tarifario_items_admin on public.tarifario_items for all to authenticated using (public.es_admin()) with check (public.es_admin());
drop trigger if exists tarifarios_tocar on public.tarifarios;
create trigger tarifarios_tocar before update on public.tarifarios for each row execute function public.tocar();
