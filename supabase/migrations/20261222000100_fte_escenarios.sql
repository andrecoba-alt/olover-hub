-- Calculadora FTE: escenarios de equipo dedicado (piezas al mes → personas equivalentes → costo y precio).
create table if not exists public.fte_escenarios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  cliente_id uuid references public.clientes(id) on delete set null,
  datos jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.fte_escenarios enable row level security;
drop policy if exists fte_escenarios_admin on public.fte_escenarios;
create policy fte_escenarios_admin on public.fte_escenarios for all to authenticated using (public.es_admin()) with check (public.es_admin());
drop trigger if exists fte_escenarios_tocar on public.fte_escenarios;
create trigger fte_escenarios_tocar before update on public.fte_escenarios for each row execute function public.tocar();
