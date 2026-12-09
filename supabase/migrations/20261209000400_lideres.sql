-- OLOVER Hub · Rol "líder": ve y gestiona Solicitudes (Vanesa y Jessica, líderes de diseño y animación).
-- No ve Cotizaciones, Facturación ni Clientes/Administración. Se puede ejecutar más de una vez.

alter table public.equipo drop constraint if exists equipo_rol_check;
alter table public.equipo add constraint equipo_rol_check check (rol in ('admin', 'lider', 'equipo'));

update public.equipo set rol = 'lider' where email in ('vanern@oloverstudio.com', 'jessat@oloverstudio.com') and rol = 'equipo';

create or replace function public.gestiona_solicitudes() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.equipo e
                 where e.email = lower(coalesce(auth.jwt() ->> 'email', '')) and e.activo and e.rol in ('admin', 'lider'));
$$;
revoke all on function public.gestiona_solicitudes() from anon;

drop policy if exists solicitudes_ver on public.solicitudes;
drop policy if exists solicitudes_act on public.solicitudes;
create policy solicitudes_ver on public.solicitudes for select to authenticated using (public.gestiona_solicitudes());
create policy solicitudes_act on public.solicitudes for update to authenticated using (public.gestiona_solicitudes()) with check (public.gestiona_solicitudes());
