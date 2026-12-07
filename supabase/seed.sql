-- OLOVER Hub · Datos iniciales. Ejecutar una vez en Supabase › SQL Editor, después de la migración.
-- Antes de ejecutarlo: cambia los correos marcados con CAMBIAR por los reales.

insert into public.agendas (id, nombre, posicion) values
  ('animadores', 'Animadores', 0),
  ('disenadores', 'Diseñadores', 1),
  ('proveedores', 'Proveedores', 2);

insert into public.personas (agenda_id, nombre, color, almuerzo, habilidades, posicion) values
  ('animadores',  'Vane',    '#9ADCF2', 13, '{"Motion graphics","Animación 2D"}', 0),
  ('animadores',  'Juli',    '#A9C6F5', 13, '{"Animación 2D","Edición de video"}', 1),
  ('animadores',  'Jota',    '#C9D6F2', 14, '{"Animación 2D","Edición de video"}', 2),
  ('disenadores', 'Jessi',   '#F5DC7A', 12, '{"Diseño gráfico","Ilustración"}', 0),
  ('disenadores', 'Eliza',   '#C5E38A', 13, '{"Diseño gráfico","Editorial"}', 1),
  ('disenadores', 'Andrea',  '#D9C8F5', 13, '{"Dirección de arte"}', 2),
  ('proveedores', 'Mauro',   '#D6D6DB', 14, '{"Producción audiovisual"}', 0),
  ('proveedores', 'Montoya', '#E3DACB', 13, '{"Locución"}', 1),
  ('proveedores', 'Cata',    '#F2D4D7', 13, '{"Fotografía"}', 2);

-- POR CONFIRMAR: qué clientes tienen fee mensual.
insert into public.clientes (nombre, tiene_fee, posicion) values
  ('Redes Seguros SURA', true, 0), ('Fundación Sura', true, 1), ('Turismo médico y proyectos', false, 2),
  ('Longevo', false, 3), ('Vaxthera', false, 4), ('Grupo SURA', true, 5), ('Empresas SURA', true, 6),
  ('ANDA', false, 7), ('Seguros Alfa', false, 8), ('Externos', false, 9), ('Sura - Corbeta', true, 10),
  ('Póliza Sura', true, 11), ('ARL', true, 12), ('EPS SURA', true, 13);

-- Quién puede entrar. André como administración; el resto del equipo se agrega igual.
insert into public.equipo (email, nombre, rol) values
  ('CAMBIAR-andre@oloverstudio.com', 'André', 'admin');

-- Ejemplo para el resto (quita el -- y pon el correo real):
-- insert into public.equipo (email, nombre, rol, persona_id)
--   select 'CAMBIAR-vane@oloverstudio.com', 'Vane', 'equipo', id from public.personas where nombre = 'Vane';
