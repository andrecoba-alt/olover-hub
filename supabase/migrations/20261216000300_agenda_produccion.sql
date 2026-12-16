-- La agenda de Proveedores pasa a llamarse Producción y queda solo con Mauro.
update public.agendas set nombre = 'Producción' where id = 'proveedores';
update public.personas set activo = false where agenda_id = 'proveedores' and nombre in ('Cata', 'Montoya');
