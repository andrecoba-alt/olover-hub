-- Permisos: solo administración (André y contabilidad) ve Solicitudes y edita clientes.
-- El resto del equipo usa Cronograma y Recursos.

insert into public.equipo (email, nombre, rol) values
  ('contabilidad@oloverstudio.com', 'Contabilidad', 'admin')
on conflict (email) do update set rol = 'admin', activo = true;

drop policy if exists solicitudes_ver on public.solicitudes;
drop policy if exists solicitudes_act on public.solicitudes;
create policy solicitudes_ver on public.solicitudes for select to authenticated using (public.es_admin());
create policy solicitudes_act on public.solicitudes for update to authenticated using (public.es_admin()) with check (public.es_admin());

drop policy if exists clientes_todo on public.clientes;
create policy clientes_ver   on public.clientes for select to authenticated using (public.es_equipo());
create policy clientes_admin on public.clientes for all    to authenticated using (public.es_admin()) with check (public.es_admin());
