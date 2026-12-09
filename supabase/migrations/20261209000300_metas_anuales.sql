-- Meta (presupuesto) de costos de todo el año, aparte de las metas mensuales
create table public.metas_anuales (
  anio       integer primary key,
  costos     numeric(14,0) not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.metas_anuales enable row level security;
create policy metas_anuales_admin on public.metas_anuales for all to authenticated using (public.es_admin()) with check (public.es_admin());
