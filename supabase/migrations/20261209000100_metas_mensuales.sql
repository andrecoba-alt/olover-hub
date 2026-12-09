-- Meta mensual de ventas para cubrir costos de operación (nómina, impuestos, etc.)
create table public.metas_mensuales (
  mes        date primary key,                 -- primer día del mes
  costos     numeric(14,0) not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.metas_mensuales enable row level security;
create policy metas_admin on public.metas_mensuales for all to authenticated using (public.es_admin()) with check (public.es_admin());
